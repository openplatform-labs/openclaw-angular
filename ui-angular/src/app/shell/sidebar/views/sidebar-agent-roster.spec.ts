import type { GatewaySessionRow } from "@ui/api/types.ts";
import { rosterActivityStore } from "@ui/lib/agents/roster-activity-store.ts";
import { page } from "../session-data/testing/sidebar-fixture";
import { SidebarAgentRoster } from "./sidebar-agent-roster";
import { openMenu, startView } from "./testing/view-fixture";

const AGENTS = [
  { id: "main", name: "Harbor", identity: { emoji: "⚓" } },
  { id: "recent", name: "Scout" },
  { id: "working", name: "Forge" },
  { id: "system", name: "System helper", kind: "system" },
];

function session(
  agentId: string,
  updatedAt: number,
  extra: Partial<GatewaySessionRow> = {},
): GatewaySessionRow {
  return {
    key: `agent:${agentId}:main`,
    agentId,
    isMain: true,
    kind: "direct",
    sessionId: `${agentId}-main`,
    updatedAt,
    ...extra,
  };
}

const project = (extra: Partial<GatewaySessionRow> = {}) =>
  session("working", 11, {
    key: "agent:working:project",
    sessionId: "project",
    label: "Project",
    isMain: false,
    ...extra,
  });

async function start(
  initial: GatewaySessionRow[],
  options: Parameters<typeof startView>[1] & { agents?: object[] } = {},
) {
  let rows = initial;
  const view = await startView(SidebarAgentRoster, {
    rows: () => rows,
    ...options,
    handlers: {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: options.agents ?? AGENTS,
      }),
      "agents.delete": () => ({ ok: true }),
      ...options.handlers,
    },
    inputs: { sidebarAgentsMode: "roster", ...options.inputs },
  });
  const store = rosterActivityStore(view.context);
  await view.until(() =>
    expect(store.snapshot.membershipReady && !store.snapshot.loading).toBe(true),
  );
  return {
    ...view,
    ids: () => view.all(".sidebar-agent-roster__row").map((row) => row.dataset["agentId"]),
    sessions: () => view.all(".sidebar-recent-session").map((row) => row.dataset["sessionKey"]),
    group: (id: string) => view.find(`[data-agent-group="${id}"]`),
    update: async (next: GatewaySessionRow[]) => {
      rows = next;
      await store.refresh();
      await view.settle();
    },
  };
}

it("shows the agents, those with other sessions first, and what they last said", async () => {
  const main = session("main", 10, {
    lastAssistantMessage: { text: "Ready to review.", timestamp: 10 },
  });
  const { group, ids, sessions, until, update } = await start([
    main,
    project({ hasActiveRun: true, status: "running" }),
  ]);
  await until(() => expect(ids()).toEqual(["working", "main", "recent"]));
  expect(sessions()).toEqual(["agent:working:project"]);
  expect(group("main").querySelector(".sidebar-agent-roster__preview")?.textContent).toBe(
    "Ready to review.",
  );
  const ring = () =>
    group("working").querySelectorAll(".sidebar-agent-roster__avatar .session-glyph__ring");
  expect(ring()).toHaveLength(1);
  expect(group("working").querySelector(".sidebar-agent-roster__row")?.textContent).toContain(
    "Working",
  );
  await update([main, project({ status: "done" })]);
  await until(() => expect(ring()).toHaveLength(0));
  expect(sessions()).toEqual(["agent:working:project"]);
});

it("replaces and removes the line with the last reply without a new row", async () => {
  const { group, until, update } = await start([
    session("working", 10, {
      lastMessagePreview: "A new user question",
      lastAssistantMessage: { text: "I have set up the template.", timestamp: 9 },
    }),
  ]);
  const preview = () => group("working").querySelector(".sidebar-agent-roster__preview");
  await until(() => expect(preview()?.textContent).toBe("I have set up the template."));
  const element = group("working");
  expect(element.textContent).not.toContain("A new user question");
  await update([session("working", 30, { sessionId: "replacement" })]);
  await until(() => expect(preview()).toBeNull());
  expect(group("working")).toBe(element);
  expect(element.querySelector(".sidebar-agent-roster__name")?.textContent).toBe("Forge");
});

it("opens the main session of an agent and marks it while it is open", async () => {
  const { group, inputs, settle, sidebar } = await start([session("main", 1)]);
  const link = () => group("working").querySelector<HTMLAnchorElement>("a")!;
  const open = vi.spyOn(sidebar.owner, "openMainSession").mockReturnValue(undefined);
  link().click();
  expect(open).toHaveBeenCalledWith("working");
  expect(link().hasAttribute("aria-current")).toBe(false);
  inputs.update((value) => ({
    ...value,
    activeRouteId: "chat",
    sessionKey: "agent:working:main",
  }));
  await settle();
  expect(link().getAttribute("aria-current")).toBe("page");
});

it("offers the pin, the sessions and the settings of an agent in one menu for all", async () => {
  const { context, group, ids, onNavigate, until } = await start([]);
  await until(() => expect(ids()).toHaveLength(3));
  group("working").querySelector<HTMLButtonElement>("[data-agent-menu]")?.click();
  await until(() =>
    expect([...openMenu().keys()].filter((id) => id !== "create-template")).toEqual([
      "pin",
      "sessions",
      "settings",
      "delete",
    ]),
  );
  openMenu().get("sessions")?.click();
  expect(context.agentSelection.state.scopeId).toBe("working");
  expect(onNavigate).toHaveBeenCalledWith("sessions");

  await until(() => expect(openMenu().size).toBe(0));
  group("main").querySelector<HTMLButtonElement>("[data-agent-menu]")?.click();
  await until(() => expect(openMenu().size).toBeGreaterThan(0));
  const menu = openMenu().get("delete")?.closest('[role="menu"]');
  expect(menu?.getAttribute("aria-label")).toContain("Harbor");
});

it.each([
  ["operator.admin", false],
  ["operator.write", true],
] as const)("deletes an agent only as an administrator (%s)", async (scope, disabled) => {
  const { group, ids, until } = await start([], {
    auth: { role: "operator", scopes: ["operator.read", scope] },
  });
  await until(() => expect(ids()).toHaveLength(3));
  group("working").querySelector<HTMLButtonElement>("[data-agent-menu]")?.click();
  await until(() => expect(openMenu().get("delete")).toBeDefined());
  expect(openMenu().get("delete")?.matches(":disabled, [aria-disabled='true']")).toBe(disabled);
});

it("moves a pinned agent to the top and takes the focus along", async () => {
  const { all, context, find, group, ids, until } = await start([session("working", 1)]);
  await until(() => expect(ids()).toHaveLength(3));
  group("working")
    .querySelector(".sidebar-agent-roster__header")
    ?.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 9, clientY: 9 }),
    );
  await until(() => expect(openMenu().get("pin")?.textContent).toContain("Pin"));
  openMenu().get("pin")?.click();
  await until(() => expect(all("[data-pinned-agent]")).toHaveLength(1));
  expect(context.navigation.snapshot.pinnedAgentIds).toEqual(["working"]);
  expect(ids()).toEqual(["main", "recent"]);
  await until(() => expect(document.activeElement).toBe(find('[data-pinned-agent="working"] a')));

  find('[data-pinned-agent="working"]').dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 9, clientY: 9 }),
  );
  await until(() => expect(openMenu().get("pin")?.textContent).toContain("Unpin"));
  openMenu().get("pin")?.click();
  await until(() => expect(all("[data-pinned-agent]")).toHaveLength(0));
  await until(() => expect(document.activeElement).toBe(group("working").querySelector("a")));
});

it("keeps what it shows while the sidebar shows something else", async () => {
  const reply = (text: string) =>
    session("main", 10, { lastAssistantMessage: { text, timestamp: 10 } });
  const { group, inputs, settle, until, update } = await start([reply("First")]);
  const preview = () => group("main").querySelector(".sidebar-agent-roster__preview")?.textContent;
  await until(() => expect(preview()).toBe("First"));
  inputs.update((value) => ({ ...value, navigationVisible: false }));
  await settle();
  await update([reply("Second")]);
  expect(preview()).toBe("First");
  inputs.update((value) => ({ ...value, navigationVisible: true }));
  await until(() => expect(preview()).toBe("Second"));
});

it("closes the sessions of an agent and opens them again", async () => {
  const { group, sessions, settle, until } = await start([project()]);
  await until(() => expect(sessions()).toEqual(["agent:working:project"]));
  const toggle = () =>
    group("working").querySelector<HTMLButtonElement>(
      ".sidebar-agent-roster__action[aria-expanded]:not([aria-haspopup])",
    );
  expect(toggle()?.ariaExpanded).toBe("true");
  toggle()?.click();
  await settle();
  expect(toggle()?.ariaExpanded).toBe("false");
  expect(sessions()).toEqual([]);
});

it("draws only the agents near the screen, with those next to the focus", async () => {
  const agents = Array.from({ length: 400 }, (_, i) => ({ id: `a${i}`, name: `Agent ${i}` }));
  const { find, ids, settle, until } = await start([], { agents });
  await until(() => expect(ids().length).toBeGreaterThan(0));
  expect(ids().length).toBeLessThan(150);
  const height = find(".sidebar-agent-roster__window").style.height;
  expect(height).toBe(`${400 * 46}px`);
  const last = ids().at(-1)!;
  find(`[data-agent-id="${last}"]`).focus();
  await settle();
  expect(ids()).toContain(`a${Number(last.slice(1)) + 1}`);
});
