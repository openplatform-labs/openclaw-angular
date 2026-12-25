import type { ToolsCatalogResult, ToolsEffectiveResult } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/lib/translate.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import type { AgentsPageView } from "../state/agents-page-state";
import { AgentTools } from "./agent-tools";
import { eventually, openPanel, settle } from "./testing/panel-fixture";
import { catalogTool, sessionTool, sessionTools, toolsCatalog } from "./testing/tool-results";

prepareJsdomForCarbon();

type Tools = Partial<AgentsPageView["tools"]>;
type SwitchHost = HTMLElementTagNameMap["cds-toggle"];

const agentConfig = (tools: Record<string, unknown>, rest: Record<string, unknown> = {}) => ({
  agents: { entries: { main: { tools } } },
  ...rest,
});
const withTools = (tools: Tools) => (page: AgentsPageView) => ({
  ...page,
  tools: { ...page.tools, ...tools },
});

async function openTools(
  options: Omit<Partial<Parameters<typeof openPanel>[1]>, "adjust"> & {
    catalog?: () => ToolsCatalogResult | Promise<ToolsCatalogResult>;
    session?: () => ToolsEffectiveResult | Promise<ToolsEffectiveResult>;
    tools?: Tools;
  } = {},
) {
  const { catalog, session, tools, handlers, ...rest } = options;
  const view = await openPanel(AgentTools, {
    panel: "tools",
    config: agentConfig({ profile: "full" }),
    ...rest,
    handlers: {
      "tools.catalog": catalog ?? (() => toolsCatalog({ files: ["read", "write"] })),
      "tools.effective": session ?? (() => sessionTools([sessionTool("read")])),
      ...handlers,
    },
    ...(tools ? { adjust: withTools(tools) } : {}),
  });
  const facts = (root: ParentNode) =>
    Object.fromEntries(
      [...root.querySelectorAll("dt")].map((term) => [
        view.text(term),
        view.text(term.nextElementSibling),
      ]),
    );
  const group = (index = 0) => view.all<HTMLDetailsElement>(".agent-tools-group")[index]!;
  const toggle = async (details: HTMLDetailsElement, open = true) => {
    details.open = open;
    details.dispatchEvent(new Event("toggle"));
    await settle();
  };
  return {
    ...view,
    facts,
    group,
    toggle,
    openGroups: async () => {
      for (const details of view.all<HTMLDetailsElement>(".agent-tools-group")) {
        await toggle(details);
      }
    },
    card: (id: string) => view.get<HTMLDetailsElement>(`#agent-tool-${id}`),
    toolSwitch: (id: string) => view.query<SwitchHost>(`#agent-tool-${id} cds-toggle`),
    use: async (control: SwitchHost | null) => {
      control?.shadowRoot?.querySelector("button")?.click();
      await settle();
    },
    chips: () => view.texts(".agent-tools-runtime-chip"),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("what the config says", () => {
  it("shows the profile, its origin and the counts", async () => {
    const view = await openTools();
    expect(view.facts(view.get(".agent-tool-access-facts"))).toEqual({
      "Tool profile": "full",
      Source: "Agent override",
      Enabled: "2/2",
      "Listed in preview": "1",
    });
    expect(view.text(view.get(".settings-section__desc"))).toMatch(/permissions\. 2\/2 enabled$/u);
  });

  it("invents nothing without a readable config, but keeps the session preview", async () => {
    const view = await openTools({ scopes: ["operator.sessions.read"] });
    expect(view.query(".settings-kv")).toBeNull();
    expect(view.query(".agent-tools-group")).toBeNull();
    expect(view.query(".agent-tools-buttons")).toBeNull();
    expect(view.chips()).toEqual(["read Built-in"]);
    expect(view.query("a.agent-tools-runtime-chip")).toBeNull();
  });

  it("waits for a config that is still loading", async () => {
    const config = createDeferred<unknown>();
    const view = await openTools({ handlers: { "config.get": () => config.promise } });
    expect(view.query("app-settings-skeleton")).not.toBeNull();
    expect(view.query(".settings-kv")).toBeNull();
    config.resolve({ config: {}, hash: "h", valid: true });
    await eventually(() =>
      expect(view.facts(view.get(".agent-tool-access-facts"))["Source"]).toBe("Default"),
    );
  });

  it("offers no controls to a reader who may not write", async () => {
    const view = await openTools({ config: {}, scopes: ["operator.read"] });
    await view.openGroups();
    expect(view.text(view.get(".agent-tool-access-facts"))).toContain("full");
    expect(view.query(".agent-tools-buttons")).toBeNull();
    expect(view.query("cds-toggle")).toBeNull();
    expect(view.findButton("Enable all")).toBeNull();
    expect(view.facts(view.card("read"))["Agent setting"]).toBe("Enabled by the current profile.");
  });

  it("puts each control in the heading itself, so that a phone draws them below the text", async () => {
    const view = await openTools();
    const section = view.get(".agent-tool-access-facts").closest(".settings-section")!;
    const actions = section.querySelectorAll(".settings-section__actions > cds-button");
    expect([...actions].map((control) => view.text(control))).toEqual([
      "Enable all",
      "Disable all",
    ]);
  });

  it.each(["main", "Main"])("names the allowlist of %s as code", async (id) => {
    const view = await openTools({
      config: {
        agents: { entries: { [id]: { tools: { profile: "full", allow: ["read"] } } } },
        tools: { allow: ["read"] },
      },
    });
    expect(view.texts("app-inline-alert code")).toEqual([
      `agents.entries.${id}.tools.allow`,
      "tools.allow",
    ]);
    expect(view.text()).toContain("This agent uses a tool allowlist. Manage it in Config:");
    expect(view.query(".agent-tools-buttons")).toBeNull();
  });

  it("follows the language", async () => {
    try {
      await i18n.setLocale("en");
      const catalog = toolsCatalog({}, [{ id: "coding", label: "Coding" }]);
      catalog.groups = [{ id: "media", label: "Media", source: "core", tools: [] }];
      const view = await openTools({ catalog: () => catalog });
      const labels = () => [
        view.texts(".agent-tools-buttons button")[0],
        view.texts(".agent-tools-group__title")[0],
      ];
      expect(labels()).toEqual(["Coding", "Media"]);
      await i18n.setLocale("de");
      await eventually(() => expect(labels()).toEqual(["Programmierung", "Medien"]));
    } finally {
      await i18n.setLocale("en");
    }
  });
});

describe("changing tools", () => {
  it("marks what the whole installation decides and writes one override", async () => {
    const onOverridesChange = vi.fn();
    const alsoAllow = ["group:fs", "web_*"];
    const view = await openTools({
      config: { tools: { profile: "minimal", deny: ["session_status"], alsoAllow } },
      catalog: () => toolsCatalog({ policy: ["session_status", "read", "tts"] }),
      tools: { onOverridesChange },
    });
    await view.openGroups();
    expect(view.text(view.card("session_status"))).toContain("Blocked by global settings");
    expect(view.toolSwitch("session_status")).toBeNull();
    expect(view.text(view.card("read"))).toContain("Allowed by global settings");
    await view.use(view.toolSwitch("read"));
    expect(onOverridesChange).toHaveBeenLastCalledWith("main", undefined, ["read"]);
    await view.use(view.toolSwitch("tts"));
    expect(onOverridesChange).toHaveBeenLastCalledWith("main", [...alsoAllow, "tts"], []);
    view.button("Enable all").click();
    expect(onOverridesChange).toHaveBeenLastCalledWith("main", [...alsoAllow, "tts"], []);
    view.button("Disable all").click();
    expect(onOverridesChange).toHaveBeenLastCalledWith("main", undefined, [
      "session_status",
      "read",
      "tts",
    ]);
    expect(view.card("read").open).toBe(false);
  });

  it("switches a tool in the draft and keeps the order of the names", async () => {
    const view = await openTools({
      catalog: () => toolsCatalog({ policy: ["zeta", "alpha", "mid"] }),
    });
    await view.openGroups();
    const names = () => view.texts(".agent-tool-title");
    const alpha = view.toolSwitch("alpha")!;
    expect(names()).toEqual(["alpha", "mid", "zeta"]);
    expect(alpha.toggled).toBe(true);
    expect(alpha.labelText).toBe("Disable alpha");
    await view.use(alpha);
    await eventually(() => expect(alpha.toggled).toBe(false));
    expect(view.toolSwitch("alpha")).toBe(alpha);
    expect(alpha.labelText).toBe("Enable alpha");
    expect(names()).toEqual(["alpha", "mid", "zeta"]);
    expect(view.facts(view.get(".agent-tool-access-facts"))["Enabled"]).toBe("2/3");
  });

  it("switches a tool by a click on what is drawn, and leaves the tool closed", async () => {
    const view = await openTools({ catalog: () => toolsCatalog({ policy: ["alpha"] }) });
    await view.openGroups();
    const control = view.toolSwitch("alpha")!;
    control.shadowRoot!.querySelector<HTMLElement>(".cds--toggle__switch")!.click();
    await eventually(() => expect(control.toggled).toBe(false));
    expect(view.card("alpha").open).toBe(false);
  });

  it("shows a tool as it stays when a wildcard still denies it", async () => {
    const view = await openTools({
      config: agentConfig({ profile: "minimal", deny: ["web_*"] }),
      catalog: () => toolsCatalog({ web: ["web_fetch"] }),
    });
    await view.openGroups();
    const control = view.toolSwitch("web_fetch")!;
    await view.use(control);
    expect(control.toggled).toBe(false);
  });

  it("applies a preset, applies it again, and returns to the defaults", async () => {
    const onProfileChange = vi.fn();
    const view = await openTools({ tools: { onProfileChange } });
    view.button("Minimal").click();
    expect(onProfileChange).toHaveBeenLastCalledWith("main", "minimal", true);
    view.button("Minimal").click();
    expect(onProfileChange).toHaveBeenLastCalledWith("main", "minimal", true);
    expect(onProfileChange).toHaveBeenCalledTimes(2);
    view.button("Inherit").click();
    expect(onProfileChange).toHaveBeenLastCalledWith("main", null, false);
  });

  it("leaves the switches out while the raw editor holds a draft", async () => {
    const view = await openTools({ tools: { rawDraftPending: true } });
    await view.openGroups();
    expect(view.query(".agent-tool-toggle")).toBeNull();
    expect(view.text()).toContain("Save or discard edits in the Raw editor");
  });

  it("chooses the machines one by one", async () => {
    const view = await openTools({
      config: agentConfig({}, { gateway: { nodes: { ssh: { build: {}, web: {} } } } }),
    });
    expect(view.query("app-settings-toggle-row")).toBeNull();
    view.button("Selected only").click();
    await eventually(() =>
      expect(view.texts("app-settings-toggle-row .settings-row__title")).toEqual(["build", "web"]),
    );
    expect(view.text(view.row("Machine access"))).toContain("No machines allowed");
    const row = view.get('[id="agent.tools.ssh.build"]');
    row.click();
    await eventually(() => expect(row.querySelector<SwitchHost>("cds-toggle")?.toggled).toBe(true));
    view.button("All saved machines").click();
    await eventually(() => expect(view.query("app-settings-toggle-row")).toBeNull());
  });
});

describe("the catalog", () => {
  it("keeps the built-in tools editable after a failure and tries again", async () => {
    const answers = [
      createDeferred<ToolsCatalogResult>(),
      createDeferred<ToolsCatalogResult>(),
    ] as const;
    let reads = 0;
    const view = await openTools({ catalog: () => answers[reads++ as 0 | 1].promise });
    const preset = () => view.get<HTMLButtonElement>(".agent-tools-buttons button");
    const identity = view.get("openclaw-github-identity");
    expect(view.query(".agent-tools-group")).toBeNull();
    expect(view.text(view.get("app-agent-tool-catalog"))).toContain("Loading tools…");
    expect(preset().disabled).toBe(true);

    answers[0].reject(new Error("gateway unavailable"));
    await eventually(() => expect(view.text()).toContain("Showing built-in tools instead."));
    expect(preset().disabled).toBe(false);
    expect(view.query(".agent-tools-group")).not.toBeNull();

    view.button("Retry").click();
    await eventually(() => expect(reads).toBe(2));
    await settle();
    expect(view.text()).not.toContain("Showing built-in tools instead.");
    expect(preset().disabled).toBe(true);
    answers[1].resolve(toolsCatalog({ files: ["read"] }));
    await eventually(() =>
      expect(view.texts(".agent-tools-group__preview .mono")).toEqual(["read"]),
    );
    expect(view.get("openclaw-github-identity")).toBe(identity);
  });

  it("previews a group, names its plugin and draws its tools on demand", async () => {
    const catalog = toolsCatalog({ files: ["a", "b", "c", "d", "e"] });
    catalog.groups.push({
      id: "notes",
      label: "Notes",
      source: "plugin",
      pluginId: "notes",
      tools: [
        catalogTool("notes_add", {
          source: "plugin",
          pluginId: "notes",
          optional: true,
          defaultProfiles: ["coding", "full"],
        }),
      ],
    });
    const view = await openTools({ catalog: () => catalog });
    expect(view.text(view.group(0))).toContain("a b c d +1 more");
    expect(view.text(view.group(0).querySelector(".agent-tools-group__counts"))).toBe("5/5");
    expect(view.query(".agent-tool-card")).toBeNull();
    await view.toggle(view.group(1));
    expect(view.text(view.group(1).querySelector(".agent-tools-group__title"))).toMatch(
      /^Notes .*notes/u,
    );
    expect(view.facts(view.card("notes_add"))["Source"]).toContain("Optional");
    expect(view.texts(".agent-tool-badges > *")).toEqual(["coding", "full"]);
    expect(view.get(".agent-tool-jump").getAttribute("href")).toBe("#agent-tool-notes_add");
    expect(view.query('[id="agent.tools.access.notes_add"]')?.tagName).toBe("SUMMARY");
  });

  it("opens the tool in the address once its group is there, and only that group", async () => {
    const catalog = createDeferred<ToolsCatalogResult>();
    const view = await openTools({ catalog: () => catalog.promise, hash: "#agent-tool-read" });
    expect(view.query(".agent-tools-group")).toBeNull();
    catalog.resolve(toolsCatalog({ files: ["read"], other: ["exec"] }));
    await eventually(() => {
      expect(view.all(".agent-tools-group[open]")).toHaveLength(1);
      expect(view.card("read").open).toBe(true);
      expect(document.activeElement).toBe(view.get("#agent-tool-read > summary"));
    });
    await view.toggle(view.card("read"), false);
    view.gateway.publish({ phase: "reconnecting" });
    view.gateway.publish({ phase: "connected" });
    await settle();
    expect(view.query(".agent-tool-card[open]")).toBeNull();
    await view.go("tools", "#agent-tool-missing");
    await settle();
    expect(view.query(".agent-tool-card[open]")).toBeNull();
    expect(view.gateway.calls("tools.catalog")).toHaveLength(1);
    expect(view.gateway.calls("config.set")).toHaveLength(0);
  });

  it("has the row of a settings link ready while its group is closed", async () => {
    const view = await openTools({ hash: "#agent.tools.access.read" });
    expect(view.query('[id="agent.tools.access.read"]')).not.toBeNull();
    expect(view.group().open).toBe(false);
  });

  it.each([
    { reduced: true, behavior: "auto" },
    { reduced: false, behavior: "smooth" },
  ])("opens a tool of the preview with $behavior scrolling", async ({ reduced, behavior }) => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: reduced }));
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    const replaceState = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    const view = await openTools();
    const chip = view.get<HTMLAnchorElement>('a[href="#agent-tool-read"]');
    chip.click();
    await settle();
    expect(view.group().open).toBe(true);
    expect(view.card("read").open).toBe(true);
    expect(document.activeElement).toBe(view.get("#agent-tool-read > summary"));
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "center", behavior });
    expect(scroll.mock.contexts[0]).toBe(view.card("read"));
    expect((replaceState.mock.calls[0]?.[2] as URL).hash).toBe("#agent-tool-read");

    await view.toggle(view.group(), false);
    expect(view.query(".agent-tool-card")).toBeNull();
    await view.toggle(view.group());
    expect(view.card("read").open).toBe(false);
  });
});

describe("the preview of the session", () => {
  const denied = {
    checked: "live-session" as const,
    profiles: [],
    tools: [
      {
        id: "exec",
        status: "excluded" as const,
        reasons: [{ kind: "profile" as const, label: "Old profile exclusion" }],
      },
    ],
  };

  it.each([
    { name: "missing", result: null, matches: true, status: "Not loaded" },
    {
      name: "foreign",
      result: sessionTools([], { toolAccess: denied }),
      matches: false,
      status: "Other agent",
    },
  ])("claims nothing about tools from a $name preview", async ({ result, matches, status }) => {
    const view = await openTools({
      catalog: () => toolsCatalog({ core: ["exec"] }),
      tools: {
        effectiveTools: { result, pending: false, failed: false },
        runtimeSessionMatchesSelectedAgent: matches,
      },
    });
    await view.openGroups();
    expect(view.facts(view.get(".agent-tool-access-facts"))["Listed in preview"]).toBe(status);
    expect(view.chips()).toEqual([]);
    expect(view.facts(view.card("exec"))["Tool preview"]).toBe(status);
    expect(view.text(view.card("exec"))).not.toContain("Old profile exclusion");
    expect(view.query(".agent-tool-policy")).toBeNull();
    expect(view.query(".agent-tools-preview-session") === null).toBe(!matches);
  });

  it("tells a tool that is not listed from one that is off", async () => {
    const view = await openTools({
      session: () =>
        sessionTools([sessionTool("read")], {
          notices: [{ id: "n", severity: "info", message: "Discovery is incomplete." }],
        }),
    });
    await view.openGroups();
    expect(view.text(view.get(".agent-tools-notices"))).toBe("Discovery is incomplete.");
    expect(view.facts(view.card("read"))["Tool preview"]).toBe("Listed in preview via Built-in.");
    expect(view.facts(view.card("write"))["Tool preview"]).toBe("Not listed");
    expect(view.toolSwitch("write")?.toggled).toBe(true);
  });

  it("leaves out what the session refuses", async () => {
    const view = await openTools({
      catalog: () => toolsCatalog({ terminal: ["terminal__run"] }),
      session: () =>
        sessionTools([sessionTool("terminal__run", { source: "mcp", deniedBySession: true })]),
    });
    await view.openGroups();
    expect(view.text(view.card("terminal__run"))).toContain(
      "Denied by this session’s tool restrictions.",
    );
    expect(view.chips()).toEqual([]);
    expect(view.text()).toContain("No tools in this preview.");
  });

  it("lists twelve tools and counts the rest", async () => {
    const tools = Array.from({ length: 15 }, (_, index) => sessionTool(`tool_${index}`));
    const view = await openTools({ session: () => sessionTools(tools) });
    expect(view.chips()).toHaveLength(13);
    expect(view.chips().at(-1)).toBe("+3 more listed tools");
  });

  it("names the session by its title or by its key", async () => {
    const view = await openTools({ tools: { runtimeSessionTitle: "Workshop planning" } });
    const session = view.get(".agent-tools-preview-session");
    expect(view.text(session)).toBe("Session: Workshop planning");
    view.adjust(withTools({ runtimeSessionTitle: undefined, runtimeSessionKey: "agent:main:x" }));
    await settle();
    expect(view.text(session)).toBe("Session key: agent:main:x");
    expect(session.title).toBe("agent:main:x");
    view.adjust(withTools({ runtimeSessionTitle: "Old", runtimeSessionKey: "" }));
    await settle();
    expect(view.text(session)).toBe("No session");
  });

  it("keeps open tools, the list and the focus through a refresh, a failure and a recovery", async () => {
    const answers = [
      Promise.resolve(
        sessionTools([sessionTool("read", { label: "Accepted" })], {
          notices: [{ id: "n", severity: "info", message: "Accepted notice" }],
        }),
      ),
      createDeferred<ToolsEffectiveResult>(),
      createDeferred<ToolsEffectiveResult>(),
    ] as const;
    let reads = 0;
    const view = await openTools({
      session: () => {
        const answer = answers[reads++ as 0 | 1 | 2];
        return "promise" in answer ? answer.promise : answer;
      },
    });
    await view.openGroups();
    const card = view.card("read");
    await view.toggle(card);
    const chip = view.get(".agent-tools-runtime-chip");
    const identity = view.get("openclaw-github-identity");
    const preset = view.get<HTMLButtonElement>(".agent-tools-buttons button");
    const status = view.get('app-agent-tool-preview [role="status"]');
    expect(status.textContent).toBe("");
    chip.focus();

    view.gateway.publishEvent("sessions.changed", {
      sessionKey: "agent:main:main",
      agentId: "main",
      reason: "patch",
    });
    await eventually(() => expect(reads).toBe(2));
    await settle();
    expect(view.text(status)).toBe("Loading preview…");
    expect(view.query("app-agent-tool-preview app-settings-skeleton")).toBeNull();
    expect(view.get(".agent-tools-runtime-chip")).toBe(chip);
    expect(document.activeElement).toBe(chip);
    expect(view.text()).not.toContain("Accepted notice");
    expect(view.text(card)).not.toContain("Listed in preview via");
    expect(preset.disabled).toBe(false);

    answers[1].reject(new Error("permission denied"));
    await eventually(() => expect(view.text()).toContain("Unavailable"));
    expect(view.chips()).toEqual([]);
    expect(view.text()).not.toContain("No tools in this preview.");
    expect(view.card("read")).toBe(card);
    expect(card.open).toBe(true);
    expect(view.get("openclaw-github-identity")).toBe(identity);
    expect(view.get(".agent-tools-buttons button")).toBe(preset);

    view.gateway.select("main");
    await eventually(() => expect(reads).toBe(3));
    answers[2].resolve(sessionTools([sessionTool("read", { label: "Recovered" })]));
    await eventually(() => expect(view.chips()).toEqual(["Recovered Built-in"]));
    expect(view.card("read")).toBe(card);
    expect(card.open).toBe(true);
  });

  it.each([false, true])("explains only a saved policy (unsaved: %s)", async (unsaved) => {
    const source = "agents.entries.main.tools.profile";
    const view = await openTools({
      config: agentConfig({ profile: "messaging" }, { tools: { profile: "full" } }),
      catalog: () => toolsCatalog({ core: ["exec"] }),
      session: () =>
        sessionTools([], {
          toolAccess: {
            checked: "live-session",
            profiles: [
              { profile: "full", source: "tools.profile", active: false },
              { profile: "messaging", source, active: true },
            ],
            tools: [
              {
                id: "exec",
                status: "excluded",
                reasons: [{ kind: "profile", label: "Messaging profile", source }],
              },
            ],
          },
        }),
    });
    await view.openGroups();
    if (unsaved) {
      view.adjust((page) => ({ ...page, config: { ...page.config, configFormDirty: true } }));
      await settle();
      expect(view.text(view.card("exec"))).toContain("Save your changes to refresh the preview.");
      expect(view.query(".agent-tool-policy")).toBeNull();
      return;
    }
    expect(view.text(view.get("#agent-tool-exec > summary"))).not.toContain("Messaging profile");
    const policy = view.text(view.get(".agent-tool-policy"));
    for (const text of [
      "Session preview",
      "Messaging profile",
      source,
      "tools.profile",
      "Active",
    ]) {
      expect(policy).toContain(text);
    }
    expect(view.query(".agent-profile-tree__branch > ul > li")).not.toBeNull();
  });
});

it("opens the page of the GitHub connections", async () => {
  const onOpenGitHubConnections = vi.fn();
  const view = await openTools({ tools: { onOpenGitHubConnections } });
  view.button("Manage accounts in Profile").click();
  expect(onOpenGitHubConnections).toHaveBeenCalledOnce();
});
