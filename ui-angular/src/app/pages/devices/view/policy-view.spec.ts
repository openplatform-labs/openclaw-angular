import { describe, expect, it } from "vitest";
import type { ExecApprovalsFile, ExecApprovalsSnapshot } from "@ui/lib/nodes/page-operations.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import {
  button,
  buttons,
  choice,
  clean,
  mountDevicesView,
  section,
  settingsRow,
  texts,
  type DevicesViewProps,
} from "./testing/devices-view-fixture";

prepareJsdomForCarbon();

const APPROVALS = "Command approvals";
const BINDING = "Device binding";

function approvalSnapshot(
  exists = true,
  agents: ExecApprovalsFile["agents"] = {},
): ExecApprovalsSnapshot {
  return {
    path: "/tmp/exec-approvals.json",
    exists,
    hash: exists ? "sha256:current" : "missing:empty",
    file: { version: 1, agents },
    resolvedDefaults: { security: "full", ask: "off", askFallback: "deny", autoAllowSkills: false },
  };
}

const saved = (exists = true, agents: ExecApprovalsFile["agents"] = {}) => ({
  execApprovalsSnapshot: approvalSnapshot(exists, agents),
});
const approvalNode = (nodeId: string) => ({
  nodeId,
  commands: ["system.execApprovals.get", "system.execApprovals.set"],
});
const agentsConfig = (entries: Record<string, unknown>, agentId = "main") => ({
  agents: { defaults: { systemAgent: { agentId } }, entries },
});
const summary = (row: ParentNode) => texts(row, "summary .device-entry__part");

describe("command approvals", () => {
  it("start with the defaults that the host reports", async () => {
    const { element } = await mountDevicesView({ approvals: saved(false) });
    const list = section(element, APPROVALS);
    expect(choice(list, "Security").value()).toBe("full");
    expect(choice(list, "Ask").value()).toBe("off");
  });

  it("list every scope with what it changes", async () => {
    const { element } = await mountDevicesView({
      configForm: agentsConfig({ main: { name: "Main" }, research: { name: "Research" } }),
      approvals: saved(false, {
        "*": { security: "allowlist", ask: "always" },
        main: { ask: "on-miss" },
        retired: { security: "full" },
      }),
    });
    const list = section(element, APPROVALS);
    expect(texts(list, ".device-entry > summary .settings-row__title")).toEqual([
      "Host defaults",
      "Main",
      "*",
      "Research",
      "retired",
    ]);
    const main = settingsRow(list, "Main");
    expect(choice(main, "Security").label()).toBe("Use default (Allowlist)");
    expect(choice(main, "Ask fallback").label()).toBe("Use default (Deny)");
    expect(choice(main, "Ask").value()).toBe("on-miss");
    expect(clean(settingsRow(main, "Ask").querySelector(".settings-row__desc"))).toBe("");
    expect(summary(settingsRow(list, "Host defaults"))).toEqual(["Security: Full", "Ask: Off"]);
    expect(summary(main)).toEqual(["Default agent", "Ask: On miss"]);
    expect(summary(settingsRow(list, "Research"))).toEqual(["Uses defaults"]);
    expect(summary(settingsRow(list, "retired"))).toEqual(["Security: Full"]);
  });

  it("show an id only when it differs from the name, as the bindings do", async () => {
    const { element } = await mountDevicesView({
      nodes: [{ nodeId: "worker-node", commands: ["system.run"] }],
      configForm: agentsConfig({ OPS: { name: "ops" }, triage: { name: "Night triage" } }, "OPS"),
      approvals: saved(),
    });
    for (const title of ["ops", "Night triage (triage)"]) {
      expect(settingsRow(section(element, APPROVALS), title)).toBeInstanceOf(Element);
      expect(settingsRow(section(element, BINDING), title)).toBeInstanceOf(Element);
    }
  });

  it("write a chosen value, and remove it for the default", async () => {
    const { element, actions, fixture } = await mountDevicesView({
      configForm: agentsConfig({ main: {} }),
      approvals: saved(true, { main: { ask: "always", autoAllowSkills: true } }),
    });
    const main = settingsRow(section(element, APPROVALS), "main");
    await choice(main, "Security").choose("allowlist", fixture);
    expect(actions.patchExecApprovals).toHaveBeenCalledExactlyOnceWith(
      ["agents", "main", "security"],
      "allowlist",
    );
    await choice(main, "Ask").choose("__default__", fixture);
    expect(actions.removeExecApprovalsValue).toHaveBeenCalledExactlyOnceWith([
      "agents",
      "main",
      "ask",
    ]);
    const skills = settingsRow(main, "Auto-allow skill CLIs");
    expect(skills.id).toBe("devices.execApprovals.agents.main.autoAllowSkills");
    button(skills, "Use default (Off)").click();
    expect(actions.removeExecApprovalsValue).toHaveBeenLastCalledWith([
      "agents",
      "main",
      "autoAllowSkills",
    ]);
    skills.click();
    await fixture.whenStable();
    expect(actions.patchExecApprovals).toHaveBeenLastCalledWith(
      ["agents", "main", "autoAllowSkills"],
      false,
    );
  });

  it.each([
    ["deny", true],
    ["allowlist", false],
    ["full", false],
  ] as const)("dim the patterns under %s only when nothing may run", async (security, dim) => {
    const { element } = await mountDevicesView({
      configForm: agentsConfig({ main: {} }),
      approvals: saved(true, { main: { security, allowlist: [{ pattern: "/usr/bin/git*" }] } }),
    });
    expect(element.querySelector(".device-allowlist--inactive") !== null).toBe(dim);
  });

  it("offer to save a draft only, and say beside it why that failed", async () => {
    const { element, actions, update } = await mountDevicesView({ approvals: saved() });
    const row = () => element.querySelector(".device-policy__save");
    expect(row()).toBeNull();
    await update({
      approvals: {
        ...saved(),
        execApprovalsDirty: true,
        execApprovalsError: "Policy changed; reload before saving.",
      },
    });
    expect(row()?.textContent).toContain("You have unsaved changes");
    expect(clean(row()?.querySelector('[role="alert"]'))).toBe(
      "Policy changed; reload before saving.",
    );
    button(row()!, "Save").click();
    expect(actions.saveExecApprovals).toHaveBeenCalledOnce();
    await update({
      approvals: { ...saved(), execApprovalsDirty: true, execApprovalsSaving: true },
    });
    expect(button(row()!, "Saving…").disabled).toBe(true);
    await update({ approvals: { ...saved(), execApprovalsSavedNotice: true } });
    expect(row()?.querySelector('.settings-status[data-kind="ok"]')).not.toBeNull();
  });

  it("say in their place that the rules could not be read", async () => {
    const { element, actions, update } = await mountDevicesView({
      approvals: { execApprovalsError: "Gateway unavailable" },
    });
    const list = section(element, APPROVALS);
    expect(clean(list.querySelector('[role="alert"]'))).toBe("Couldn’t load approvals. Try again.");
    expect(list.textContent).toContain("Gateway unavailable");
    expect(element.querySelector("app-inline-alert")).toBeNull();
    button(list, "Retry").click();
    expect(actions.reloadExecApprovals).toHaveBeenCalledOnce();

    // The last good rules stay when reading them again fails.
    await update({ approvals: { ...saved(), execApprovalsError: "Gateway unavailable" } });
    expect(settingsRow(list, "Host defaults")).toBeInstanceOf(Element);
    expect(list.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("are loaded on request when nothing was read", async () => {
    const { element, actions, update } = await mountDevicesView();
    const list = section(element, APPROVALS);
    button(list, "Load approvals").click();
    expect(actions.reloadExecApprovals).toHaveBeenCalledOnce();
    await update({ approvals: { execApprovalsLoading: true } });
    expect(list.querySelector("app-settings-skeleton")).not.toBeNull();
  });

  it("are edited where the patterns stand", async () => {
    const { element, actions, fixture, update } = await mountDevicesView({
      configForm: agentsConfig({ main: {} }),
      approvals: saved(true, {
        main: {
          allowlist: [
            { pattern: "/usr/bin/git*", lastUsedAt: Date.now(), lastUsedCommand: "git status" },
            { pattern: "/opt/tool" },
          ],
        },
      }),
    });
    const main = settingsRow(section(element, APPROVALS), "main");
    expect(summary(main)).toEqual(["Default agent", "2 patterns"]);
    const list = main.querySelector<HTMLElement>(".device-allowlist")!;
    expect(list.id).toBe("devices.execApprovals.allowlist.main");
    const inputs = () => [...main.querySelectorAll("textarea")];
    expect(inputs().map((input) => input.value)).toEqual(["/usr/bin/git*", "/opt/tool"]);
    expect(list.textContent).toContain("git status");

    inputs()[1]!.value = "/opt/tools/*\n";
    inputs()[1]!.dispatchEvent(new Event("input", { bubbles: true }));
    expect(inputs()[1]!.value).toBe("/opt/tools/*");
    expect(actions.patchExecApprovals).toHaveBeenCalledExactlyOnceWith(
      ["agents", "main", "allowlist", 1, "pattern"],
      "/opt/tools/*",
    );
    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true, bubbles: true });
    inputs()[0]!.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    main.querySelector<HTMLButtonElement>('button[aria-label="Remove"]')!.click();
    expect(actions.removeExecApprovalsValue).toHaveBeenCalledExactlyOnceWith([
      "agents",
      "main",
      "allowlist",
      0,
    ]);

    // The new pattern gets the focus.
    actions.patchExecApprovals.mockImplementationOnce(() => {
      void update({
        approvals: { execApprovalsForm: { agents: { main: { allowlist: [{ pattern: "" }] } } } },
      });
    });
    button(list, "Add pattern").click();
    await fixture.whenStable();
    expect(actions.patchExecApprovals).toHaveBeenLastCalledWith(
      ["agents", "main", "allowlist"],
      [expect.anything(), expect.anything(), { pattern: "" }],
    );
    expect(document.activeElement).toBe(inputs().at(-1));
  });

  it("stay on a host until the page has left it", async () => {
    const node = (nodeId: string): Partial<DevicesViewProps> => ({
      nodes: ["first", "second"].map(approvalNode),
      target: { kind: "node", nodeId },
      approvals: { execApprovalsDirty: true },
    });
    const { element, actions, fixture, update } = await mountDevicesView(node("first"));
    const host = () => choice(section(element, APPROVALS), "Device");
    expect(host().items()[0]?.dataset["value"]).toBe("__gateway__");
    expect(clean(host().items()[0])).toBe("Computer running OpenClaw");
    await host().choose("second", fixture);
    expect(actions.selectExecApprovalsTarget).toHaveBeenCalledExactlyOnceWith("node", "second");
    expect(host().value()).toBe("first");
    await update(node("second"));
    expect(host().value()).toBe("second");
    await host().choose("__gateway__", fixture);
    expect(actions.selectExecApprovalsTarget).toHaveBeenLastCalledWith("gateway");
  });

  it("only show the rules that a device manages itself", async () => {
    const { element } = await mountDevicesView({
      nodes: [{ ...approvalNode("windows-node"), displayName: "Windows node" }],
      target: { kind: "node", nodeId: "windows-node" },
      approvals: {
        execApprovalsDirty: true,
        execApprovalsSnapshot: {
          enabled: true,
          hash: "sha256:current",
          defaultAction: "deny",
          rules: [{ pattern: "hostname", action: "allow" }],
        },
      },
    });
    const list = section(element, APPROVALS);
    for (const text of ["Device-managed policy", "Read-only here", "hostname", "deny"]) {
      expect(list.textContent).toContain(text);
    }
    expect(buttons(list)).toEqual([]);
    expect(list.textContent).not.toContain("Gateway command defaults");
  });

  it("change for one agent only", async () => {
    const policy = (security: "allowlist" | "full"): Partial<DevicesViewProps> => ({
      approvals: {
        ...saved(),
        execApprovalsForm: { agents: { alpha: { security }, beta: { security: "deny" } } },
      },
    });
    const { element, update } = await mountDevicesView(policy("allowlist"));
    const values = () =>
      ["alpha", "beta"].map((agent) => choice(settingsRow(element, agent), "Security").value());
    expect(values()).toEqual(["allowlist", "deny"]);
    await update(policy("full"));
    expect(values()).toEqual(["full", "deny"]);
  });

  it.each([
    ["devices.execApprovals.defaults.ask", "Host defaults"],
    ["devices.execApprovals.agents.main.ask", "main"],
    ["devices.execApprovals.allowlist.main", "main"],
  ])("draw what a link leads to: %s", async (id, title) => {
    const { element } = await mountDevicesView(
      {
        hash: `#${encodeURIComponent(id)}`,
        configForm: agentsConfig({ main: {}, other: {} }),
        approvals: saved(),
      },
      { open: false },
    );
    const target = element.ownerDocument.getElementById(id);
    expect(target?.closest("details")).toBe(settingsRow(element, title));
    expect(element.querySelectorAll(".device-entry__body")).toHaveLength(1);
  });
});

describe("device bindings", () => {
  it("are one line when no device can run commands", async () => {
    const { element, update } = await mountDevicesView({
      nodesLoading: true,
      configForm: agentsConfig({ main: {}, research: {} }),
      approvals: saved(),
    });
    const list = section(element, BINDING);
    const none = "No paired devices can run commands yet.";
    expect(list.textContent).not.toContain(none);
    expect(section(element, APPROVALS).textContent).not.toContain(
      "No paired devices support command approvals yet.",
    );
    await update({ nodesLoading: false });
    expect(list.querySelector("cds-select")).toBeNull();
    expect(list.textContent).toContain(none);
  });

  it("name what an agent inherits, and need no Save", async () => {
    const { element } = await mountDevicesView({
      nodes: [{ nodeId: "worker-node", displayName: "Worker", commands: ["system.run"] }],
      configForm: { ...agentsConfig({ main: {} }), tools: { exec: { node: "worker-node" } } },
    });
    const list = section(element, BINDING);
    expect(buttons(list)).toEqual([]);
    expect(choice(list, "main").label()).toBe("Use default (worker-node)");
  });

  it("offer the SSH machines of an agent and keep one that it lost", async () => {
    const { element } = await mountDevicesView({
      nodes: ["Lab", "Office"].map((name) => ({
        nodeId: `ssh:${name}`,
        displayName: name,
        commands: ["system.run"],
      })),
      configForm: {
        tools: { exec: { node: "ssh:Office" } },
        ...agentsConfig({
          main: { tools: { exec: { allowMachines: ["Lab"] } } },
          research: { tools: { exec: { allowMachines: [], node: "ssh:Office" } } },
        }),
      },
    });
    const list = section(element, BINDING);
    const values = (title: string) =>
      choice(list, title)
        .items()
        .map((item) => item.dataset["value"]);
    expect(values("main")).toEqual(["__default__", "ssh:Lab"]);
    expect(choice(list, "main").label()).toContain("Use default (Unavailable)");
    expect(values("research")).toEqual(["__default__", "ssh:Office"]);
    expect(choice(list, "research").value()).toBe("ssh:Office");
    expect(choice(list, "research").selected()?.disabled).toBe(true);
  });

  it("bind and release the default and an agent", async () => {
    const { element, actions, fixture } = await mountDevicesView({
      nodes: [{ nodeId: "worker-node", displayName: "Worker node", commands: ["system.run"] }],
      configForm: agentsConfig({ MAIN: {}, research: {} }, "MAIN"),
    });
    const list = section(element, BINDING);
    for (const [title, unbound] of [
      ["Default binding", ""],
      ["MAIN", "__default__"],
    ] as const) {
      await choice(list, title).choose("worker-node", fixture);
      await choice(list, title).choose(unbound, fixture);
    }
    expect(actions.bindNode.mock.calls).toEqual([
      ["worker-node", undefined],
      [null, undefined],
      ["worker-node", "MAIN"],
      [null, "MAIN"],
    ]);
  });

  it("explain a failed read, a missing one and the raw editor", async () => {
    const { element, actions, update } = await mountDevicesView({ configError: "Read failed" });
    const list = section(element, BINDING);
    expect(clean(list.querySelector('[role="alert"]'))).toBe("Couldn’t load bindings. Try again.");
    button(list, "Retry").click();
    await update({ configError: null });
    button(list, "Load config").click();
    expect(actions.reloadConfig).toHaveBeenCalledTimes(2);
    await update({
      nodes: [{ nodeId: "worker-node", commands: ["system.run"] }],
      configForm: agentsConfig({ main: {} }),
      configFormMode: "raw",
    });
    expect(list.textContent).toContain("Switch Settings to Form mode to edit bindings here.");
    expect(choice(list, "main").list.disabled).toBe(true);
  });
});
