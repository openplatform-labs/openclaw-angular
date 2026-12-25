import { signal } from "@angular/core";
import { describe, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { SESSION_KEY, sessionRow } from "../live-events/testing/live-chat-fixture";
import { createPluginToolIcons } from "./plugin-tool-icons";
import { createProcessesPanel, createSubagentsPanel } from "./session-panels";
import { createPanelsFixture } from "./testing/pane-panels-fixture";

const PROCESS = {
  processId: "p1",
  instanceId: "process-1",
  command: "pnpm test",
  status: "running",
  startedAt: 1,
};

describe("the processes of a session", () => {
  async function processes(handler: (params: Record<string, unknown>) => unknown) {
    const pane = await createPanelsFixture({
      methods: ["sessions.processes.list"],
      handlers: { "sessions.processes.list": handler },
    });
    const input = signal<ReturnType<Parameters<typeof createProcessesPanel>[1]>>({
      sessionKey: SESSION_KEY,
      agentId: "main",
      presented: false,
    });
    const injector = createPageInjector();
    const panel = injector.runInContext(() => createProcessesPanel(pane.context, input));
    await pane.settle();
    return { ...pane, input, panel };
  }

  it("reads them only while the panel is shown", async () => {
    const list = vi.fn(() => ({ processes: [PROCESS] }));
    const { input, settle, panel } = await processes(list);
    expect(list).not.toHaveBeenCalled();
    input.update((value) => ({ ...value, presented: true }));
    await settle();
    expect(list).toHaveBeenCalledTimes(1);
    expect(panel.data().snapshot.rows).toHaveLength(1);
  });

  it("takes a request once and returns to the list with another session", async () => {
    const { input, settle, panel } = await processes(() => ({ processes: [PROCESS] }));
    let asked = 0;
    input.update((value) => ({
      ...value,
      presented: true,
      showRequest: () =>
        (asked += 1) === 1 ? { instanceId: "process-1", fromDetails: true } : undefined,
    }));
    await settle();
    expect(panel.selection()).toEqual({ instanceId: "process-1", fromDetails: true });
    panel.showList();
    await settle();
    expect(panel.selection().instanceId).toBeNull();

    panel.open("process-1");
    input.update((value) => ({ ...value, sessionKey: "agent:main:other" }));
    await settle();
    expect(panel.selection().instanceId).toBeNull();
  });
});

describe("the subagents of a session", () => {
  it("opens the subagent that was asked for, and the list for another session", async () => {
    const child = sessionRow({
      key: "agent:helper:subagent:child",
      sessionId: "child",
      spawnedBy: SESSION_KEY,
    });
    const pane = await createPanelsFixture({ rows: [sessionRow(), child] });
    const input = signal({
      sessionKey: SESSION_KEY,
      agentId: "main",
      presented: true,
      mobile: false,
      showRequest: (() => child.key) as (() => string | null | undefined) | undefined,
    });
    const injector = createPageInjector();
    const panel = injector.runInContext(() => createSubagentsPanel(pane.context, input));
    await pane.settle();
    expect(panel.data().selection.target?.key).toBe(child.key);
    panel.select(null);
    expect(panel.data().selection.target).toBeNull();
    panel.select(child.key);
    input.update((value) => ({
      ...value,
      sessionKey: "agent:main:other",
      showRequest: undefined,
    }));
    await pane.settle();
    expect(panel.data().selection.target).toBeNull();
    injector.destroy();
  });
});

describe("the pictures of plugin tools", () => {
  it("asks once for all tools of a moment, and not without permission", async () => {
    const pane = await createPanelsFixture({
      methods: ["plugins.list", "tools.effective"],
      handlers: {
        "plugins.list": () => ({ plugins: [] }),
        "tools.effective": () => ({ groups: [] }),
      },
    });
    const injector = createPageInjector();
    const icons = injector.runInContext(() => createPluginToolIcons(pane.core));
    expect(icons.get("search")).toBeUndefined();
    expect(icons.get("browse")).toBeUndefined();
    await pane.settle();
    expect(pane.chat.calls("tools.effective")).toHaveLength(1);
    icons.get("search");
    await pane.settle();
    expect(pane.chat.calls("tools.effective")).toHaveLength(1);

    injector.destroy();
    icons.get("other");
    await pane.settle();
    expect(pane.chat.calls("tools.effective")).toHaveLength(1);
  });

  it("does not ask a gateway that has no plugins", async () => {
    const pane = await createPanelsFixture();
    const icons = createPageInjector().runInContext(() => createPluginToolIcons(pane.core));
    icons.get("search");
    await pane.settle();
    expect(pane.chat.calls("plugins.list", "tools.effective")).toHaveLength(0);
  });
});
