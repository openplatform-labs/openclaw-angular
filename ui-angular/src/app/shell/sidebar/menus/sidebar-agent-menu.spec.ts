import { describe, expect, it, vi } from "vitest";
import { loadSettings } from "@ui/app/settings.ts";
import { SESSION_FACE_PREFERENCE_PARAM } from "@ui/lib/sessions/route-navigation.ts";
import { focused, press } from "../../../shared/floating/testing/fixture";
import { startMenus, TWO_AGENTS } from "./testing/menus-fixture";

const agentsList = (agents: object[], defaultId = "main") => ({
  "agents.list": () => ({ defaultId, mainKey: "main", scope: "per-sender", agents }),
});

async function openAgentMenu(options: Parameters<typeof startMenus>[0] = {}) {
  const onNavigate = vi.fn();
  const harness = await startMenus({
    handlers: TWO_AGENTS,
    ...options,
    inputs: { onNavigate, ...options.inputs },
  });
  const open = async () => {
    harness.menus.toggleAgentMenu(harness.trigger);
    await harness.settle();
  };
  await open();
  return { ...harness, onNavigate, open };
}

describe("the agent menu", () => {
  it("lists the agents after the way to a new one and to all of them", async () => {
    const { values, get, all, find, context, onNavigate, click } = await openAgentMenu();
    expect(values(".sidebar-agent-menu")).toEqual([
      "command:new-agent",
      "scope:all",
      "agent:main",
      "agent:research",
    ]);
    expect(find('.sidebar-agent-menu [aria-checked="true"]')).toBeNull();
    expect(all('.sidebar-agent-menu [role="separator"]')).toHaveLength(0);
    expect(find(".sidebar-agent-menu__create-icon svg")).not.toBeNull();
    const active = get(".sidebar-agent-menu__agent-switch--active");
    expect(active.getAttribute("data-value")).toBe("agent:main");
    expect(document.activeElement).toBe(active);

    await click('[data-value="agent:research"]');
    expect(context.agentSelection.state).toEqual({ selectedId: "research", scopeId: "research" });
    expect(onNavigate).toHaveBeenCalledWith("chat", {
      pathname: "/chat/research",
      search: `?${SESSION_FACE_PREFERENCE_PARAM}=1`,
    });
    expect(find(".sidebar-agent-menu")).toBeNull();
  });

  it.each([0, 1])("has no row for all agents with %i of them", async (count) => {
    const { find, all } = await openAgentMenu({
      handlers: agentsList(count === 0 ? [] : [{ id: "main", identity: { name: "Molty" } }]),
    });
    expect(find('[data-value="scope:all"]')).toBeNull();
    expect(all('.sidebar-agent-menu [data-value^="agent:"]')).toHaveLength(count);
    expect(find('[data-value="command:new-agent"]')).not.toBeNull();
  });

  it("keeps the order of the Gateway and hides the ids behind equal names", async () => {
    const agents = Array.from({ length: 12 }, (_, index) => ({
      id: `bot-${index}`,
      name: index < 2 ? "New Bot" : `Bot ${index}`,
    }));
    const { all, find } = await openAgentMenu({ handlers: agentsList(agents, "bot-0") });
    expect(
      all('.sidebar-agent-menu [data-value^="agent:"] .agent-select__option-label').map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual(agents.map(({ name }) => name));
    expect(find(".sidebar-agent-menu input")).toBeNull();
  });

  it.each(["chip", "roster"] as const)(
    "shows the sessions of all agents from %s mode without going to another page",
    async (mode) => {
      const { context, menus, get, click, find, onNavigate } = await openAgentMenu({
        inputs: { sidebarAgentsMode: mode },
      });
      const focusRoster = vi.fn();
      menus.focusAgentRoster = focusRoster;
      expect(get(".sidebar-agent-menu__agent-switch--active").getAttribute("data-value")).toBe(
        mode === "roster" ? "scope:all" : "agent:main",
      );
      await click('.sidebar-agent-menu [data-value="scope:all"]');
      expect(onNavigate).not.toHaveBeenCalled();
      expect(context.agentSelection.state.scopeId).toBeNull();
      expect(loadSettings().sidebarAgentsMode).toBe("roster");
      expect(find(".sidebar-agent-menu")).toBeNull();
      expect(focusRoster).toHaveBeenCalledOnce();
    },
  );

  it.each(["main", "research"])("chooses %s and leaves the mode with all agents", async (id) => {
    const { context, click, find } = await openAgentMenu({
      inputs: { sidebarAgentsMode: "roster" },
    });
    context.agentSelection.setScope(null);
    await click(`[data-value="agent:${id}"]`);
    expect(loadSettings().sidebarAgentsMode).toBe("chip");
    expect(context.agentSelection.state).toEqual({ selectedId: id, scopeId: id });
    expect(find(".sidebar-agent-menu")).toBeNull();
  });

  it("takes in agents that come while it is open, with the names of their workspaces", async () => {
    let agents: object[] = [{ id: "main" }];
    const { all, context, get, settle } = await openAgentMenu({
      handlers: {
        "agents.list": () => ({ defaultId: "main", mainKey: "main", scope: "per-sender", agents }),
        "agent.identity.get": (params) => {
          const { agentId } = params as { agentId: string };
          return agentId === "rust-claw"
            ? { agentId, name: "Assistant", avatar: "🦀" }
            : { agentId, name: `Workspace ${agentId}` };
        },
      },
    });
    const labels = () =>
      all('.sidebar-agent-menu [data-value^="agent:"] .agent-select__option-label').map((label) =>
        label.textContent?.trim(),
      );
    await vi.waitFor(() => expect(labels()).toEqual(["Workspace main"]));
    const menu = get(".sidebar-agent-menu");
    agents = [{ id: "main" }, { id: "research" }, { id: "rust-claw", name: "rust-claw" }];
    await context.agents.refreshList();
    await vi.waitFor(async () => {
      await settle();
      expect(labels()).toEqual(["Workspace main", "Workspace research", "rust-claw"]);
    });
    expect(get(".sidebar-agent-menu")).toBe(menu);
  });

  it("opens the settings of an agent without choosing it", async () => {
    const { context, get, click, find, onNavigate, open } = await openAgentMenu();
    const before = context.agentSelection.state;
    const first = get(".sidebar-agent-menu");
    const gear = get('[data-value="agent:research"] .sidebar-agent-menu__settings');
    expect(gear.getAttribute("aria-label")).toBe("research settings");
    await click(gear);
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith("agents", {
      pathname: "/settings/agents/research",
    });
    expect(context.agentSelection.state).toEqual(before);
    expect(find(".sidebar-agent-menu")).toBeNull();
    await open();
    expect(get(".sidebar-agent-menu")).not.toBe(first);
  });

  it("reaches the buttons of a row with Tab and closes with Escape", async () => {
    const { get, trigger, settle, find } = await openAgentMenu();
    const row = get('[data-value="agent:main"]');
    expect(focused()).toBe(row);
    press("Tab");
    await settle();
    expect(focused()).toBe(row.querySelector(".sidebar-agent-menu__settings"));
    press("ArrowDown");
    await settle();
    expect(focused()).toBe(get('[data-value="agent:research"]'));
    press("Escape");
    await settle();
    expect(find(".sidebar-agent-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("says why no agent can be created", async () => {
    const { get, click, menus } = await openAgentMenu({
      handlers: { ...TWO_AGENTS, "agents.create": () => ({}) },
      auth: { role: "operator", scopes: ["operator.read"] },
    });
    const row = get('[data-value="command:new-agent"]');
    expect(row.getAttribute("aria-disabled")).toBe("true");
    expect(row.getAttribute("aria-description")).toMatch(/admin/iu);
    expect(row.title).toBe(row.getAttribute("aria-description"));
    await click(row);
    expect(menus.agentCreateDialogOpen).toBe(false);
  });
});
