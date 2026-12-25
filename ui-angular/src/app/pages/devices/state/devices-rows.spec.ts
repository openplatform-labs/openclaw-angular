import { TestBed } from "@angular/core/testing";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { ConfirmDialogRef } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import type { InventoryRow } from "./inventory-rows";
import {
  ALL_SCOPES,
  callCount,
  devicesHello,
  devicesRequest,
  GATEWAY_PRESENCE,
  mountDevices,
  PAIRED,
} from "./testing/devices-fixture";

const SSH = { host: "build.example", user: "ops", port: 22 };
const sshNode = (name: string) => ({
  nodeId: `ssh:${name}`,
  displayName: name,
  commands: ["system.run"],
});

/** A page with the real config store and the given gateway answers. */
async function mountPage(options: {
  config?: Record<string, unknown>;
  nodes?: Record<string, unknown>[];
  paired?: Record<string, unknown>[];
  pending?: Record<string, unknown>[];
  scopes?: readonly string[];
  overrides?: Record<string, (params: unknown) => unknown>;
}) {
  const request = devicesRequest({
    "node.list": () => ({ nodes: options.nodes ?? [] }),
    "device.pair.list": () => ({ paired: options.paired ?? [], pending: options.pending ?? [] }),
    "config.get": () => ({
      valid: true,
      hash: "h1",
      config: options.config ?? {},
      raw: JSON.stringify(options.config ?? {}),
    }),
    "config.patch": () => ({ hash: "h2", config: options.config ?? {} }),
    ...options.overrides,
  });
  const page = mountDevices({
    request,
    scopes: options.scopes ?? ALL_SCOPES,
    methods: ["config.patch"],
    runtimeConfig: (gateway) => {
      const capability = createRuntimeConfigCapability(gateway);
      onTestFinished(() => capability.dispose());
      return capability;
    },
  });
  await page.load();
  await vi.waitFor(() => expect(page.store.configForm()).not.toBeNull());
  return page;
}

function deviceRow(rows: readonly InventoryRow[], id: string) {
  const row = rows.find((candidate) => candidate.id === id);
  if (row?.kind !== "device") {
    throw new Error(`Expected the device ${id}`);
  }
  return row;
}

function confirmDialog(): ConfirmDialogRef {
  const dialog = TestBed.inject(DialogService).active();
  if (!(dialog instanceof ConfirmDialogRef)) {
    throw new Error("Expected a confirmation");
  }
  return dialog;
}

describe("device inventory rows", () => {
  it("warns about a node that differs from the gateway or cannot do its work", async () => {
    const page = await mountPage({
      nodes: [
        {
          nodeId: "old",
          displayName: "Old",
          paired: true,
          connected: true,
          coreVersion: "1.0.0",
          clientId: "node-host",
          workerBundle: { status: "missing" },
          workerHost: { requesterProcessStop: false },
        },
        { nodeId: "app", displayName: "App", paired: true, uiVersion: "9", version: "9" },
        {
          nodeId: "asleep",
          displayName: "Asleep",
          paired: true,
          connected: false,
          platform: "win32",
        },
      ],
    });
    page.publish({
      hello: { ...devicesHello(ALL_SCOPES), server: { version: "2.0.0", connId: "c1" } },
    });
    const { rows } = page.store.inventory();
    expect(deviceRow(rows, "old").warnings.map(({ kind }) => kind)).toEqual([
      "version",
      "worker",
      "background-stop",
    ]);
    expect(deviceRow(rows, "old").warnings[2]?.recovery?.docsUrl).toContain(
      "update-a-node-by-hand",
    );
    expect(deviceRow(rows, "app").warnings).toEqual([]);
    expect(deviceRow(rows, "asleep").warnings.map(({ kind }) => kind)).toEqual(["wake"]);
  });

  it("offers no removal or revocation for a device managed by OpenClaw ID", async () => {
    const tokens = [
      { role: "operator", scopes: ["operator.read"] },
      { role: "node", scopes: [], revokedAtMs: 5 },
    ];
    const page = await mountPage({
      paired: [
        { ...PAIRED, tokens },
        { ...PAIRED, deviceId: "managed", displayName: "Phone", managedBy: "openclaw-id", tokens },
      ],
    });
    const { rows } = page.store.inventory();
    const own = deviceRow(rows, "device-1");
    expect(own.removal).toMatchObject({ id: "device-1", name: "MacBook Pro" });
    expect(own.tokens.map(({ revocable }) => revocable)).toEqual([true, false]);
    const managed = deviceRow(rows, "managed");
    expect(managed).toMatchObject({ removal: null, managedByOpenClawId: true });
    expect(managed.alias).toMatchObject({ id: "managed" });
    expect(managed.tokens.some(({ revocable }) => revocable)).toBe(false);
  });

  it("marks host readings of an offline node as last known", async () => {
    const hostStats = {
      cpuCount: 4,
      loadAverage: [8, 4, 2],
      memoryTotalBytes: 16 * 1024 ** 3,
      memoryFreeBytes: 12 * 1024 ** 3,
      updatedAtMs: 1_000,
    };
    const page = await mountPage({
      nodes: [
        { nodeId: "live", displayName: "Live", paired: true, connected: true, hostStats },
        { nodeId: "gone", displayName: "Gone", paired: true, connected: false, hostStats },
      ],
    });
    const { rows } = page.store.inventory();
    const live = deviceRow(rows, "live");
    expect(live.pressure?.kind).toBe("danger");
    expect(live.resources.resources).toMatchObject([
      { name: "load", percent: 100, tone: "danger", value: "8.0" },
      { name: "memory", percent: 25, tone: "ok" },
    ]);
    const gone = deviceRow(rows, "gone");
    expect(gone.pressure).toBeNull();
    expect(gone.resources.resources.map(({ tone }) => tone)).toEqual(["stale", "stale"]);
    expect(gone.resources.lastKnown).not.toBeNull();
  });

  it("groups session runtimes and caps long capability lists", async () => {
    const caps = Array.from({ length: 20 }, (_, index) => `cap-${index}`);
    const page = await mountPage({
      nodes: [
        {
          nodeId: "n1",
          displayName: "N1",
          paired: true,
          connected: true,
          caps: [...caps, "browser", "pi-sessions", "codex-cli-session-source"],
        },
      ],
    });
    const { capabilities } = deviceRow(page.store.inventory().rows, "n1");
    expect(capabilities).toHaveLength(17);
    expect(capabilities[15]?.label).toBe("+6");
    expect(capabilities[16]?.title).toBe("pi-sessions, codex-cli-sessions");
  });

  it("lists the gateway and connected clients without a pairing", async () => {
    const page = await mountPage({
      overrides: {
        "system-presence": () => [
          GATEWAY_PRESENCE,
          { host: "Laptop", mode: "webchat", instanceId: "i1", deviceId: "web-1", ts: 1 },
        ],
      },
    });
    await vi.waitFor(() =>
      expect(page.store.inventory().unpaired).toMatchObject([
        { key: "i1", name: "Laptop", deviceId: "web-1" },
      ]),
    );
    expect(page.store.inventory().gateway?.name).toBe("Gateway host");
  });
});

describe("pending requests", () => {
  const publicKey = "key-a";

  it("shows the alias only for a request signed with the paired key", async () => {
    const paired = [{ ...PAIRED, publicKey, operatorLabel: "Work laptop", roles: ["operator"] }];
    const request = { deviceId: "device-1", roles: ["operator"], ts: 1 };
    const page = await mountPage({
      paired,
      pending: [
        { ...request, requestId: "same", publicKey },
        { ...request, requestId: "unsigned" },
        { ...request, requestId: "other", publicKey: "key-b" },
      ],
    });
    const rows = page.store.pendingRequests();
    expect(rows.map(({ requestId, name }) => [requestId, name])).toEqual([
      ["same", "Work laptop"],
      ["unsigned", "device-1"],
      ["other", "device-1"],
    ]);
    expect(rows.map(({ approvedAccess }) => approvedAccess !== null)).toEqual([true, true, false]);
  });

  it("lists nodes that wait for approval with what they ask for", async () => {
    const page = await mountPage({
      nodes: [
        {
          nodeId: "n1",
          displayName: "Office Mac",
          approvalState: "pending-approval",
          pendingRequestId: "r1",
          pendingDeclaredCommands: ["system.run"],
          pendingDeclaredPermissions: { screen: true, camera: false },
        },
        { nodeId: "n2", displayName: "No request", approvalState: "pending-approval" },
      ],
    });
    expect(page.store.pendingRequests()).toMatchObject([
      {
        kind: "node",
        requestId: "r1",
        name: "Office Mac",
        commands: "system.run",
        permissions: "screen",
        deciding: false,
      },
    ]);
  });
});

describe("node bindings", () => {
  const nodes = [
    { nodeId: "n1", displayName: "Office Mac", commands: ["system.run"] },
    { nodeId: "n2", displayName: "Phone", commands: ["camera.snap"] },
    sshNode("build"),
    sshNode("db"),
  ];

  it("offers an agent only its allowed SSH machines and keeps a binding that is gone", async () => {
    const page = await mountPage({
      nodes,
      config: {
        tools: { exec: { node: "Office Mac" } },
        agents: {
          entries: {
            main: {},
            ops: { tools: { exec: { node: "ssh:db", allowMachines: ["build"] } } },
          },
        },
      },
    });
    const { supported, bound, rows } = page.store.bindings();
    expect([supported, bound]).toEqual([true, true]);
    const [defaults, main, ops] = rows;
    // The config names the node, which stays the selected value.
    expect(defaults?.selected).toBe("Office Mac");
    expect(defaults?.options.map(({ nodeId }) => nodeId)).toEqual([
      null,
      "ssh:build",
      "ssh:db",
      "Office Mac",
    ]);
    expect(main?.options[0]?.label).toBe("Use default (Office Mac)");
    expect(ops?.options.map(({ nodeId, disabled }) => [nodeId, disabled])).toEqual([
      [null, false],
      ["ssh:build", false],
      ["n1", false],
      ["ssh:db", true],
    ]);
  });

  it("falls back to the main agent and offers no choice without nodes", async () => {
    const page = await mountPage({});
    expect(page.store.bindings()).toMatchObject({
      supported: false,
      bound: false,
      rows: [
        { agentId: null, selectable: false },
        { agentId: "main", selected: null, selectable: false },
      ],
    });
  });
});

describe("exec approval rows", () => {
  const file = {
    version: 1,
    defaults: { security: "allowlist" },
    agents: {
      "*": { ask: "always" },
      ops: { security: "deny", autoAllowSkills: true, allowlist: [{ pattern: "ls" }] },
    },
  };
  const overrides = {
    "exec.approvals.get": () => ({ path: "/x.json", exists: true, hash: "initial", file }),
  };

  it("inherits file defaults and the wildcard agent", async () => {
    const page = await mountPage({ overrides });
    await vi.waitFor(() => expect(page.store.execPolicy().form).not.toBeNull());
    const { form, canSave, disabled } = page.store.execPolicy();
    expect([canSave, disabled]).toEqual([false, false]);
    expect(form?.defaults.fields.map(({ value }) => value)).toEqual([
      "allowlist",
      "on-miss",
      "deny",
    ]);
    const ops = form?.agents.find(({ id }) => id === "ops");
    expect(ops?.fields.map(({ value }) => value)).toEqual(["deny", null, null]);
    expect(ops?.fields[1]?.options[0]?.label).toContain("Always");
    expect(ops?.autoAllow).toMatchObject({ checked: true });
    expect(ops?.allowlist).toMatchObject({ inactive: true });
    // Removing the only pattern removes the list.
    expect(ops?.allowlist.entries[0]?.removePath).toEqual(["agents", "ops", "allowlist"]);
  });

  it("can save only a changed draft for an available target", async () => {
    const page = await mountPage({ overrides });
    await vi.waitFor(() => expect(page.store.execPolicy().form).not.toBeNull());
    page.store.patchExecApprovals(["agents", "ops", "security"], "full");
    expect(page.store.execPolicy()).toMatchObject({ canSave: true, saved: false });
    expect(
      page.store.execPolicy().form?.agents.find(({ id }) => id === "ops")?.allowlist.inactive,
    ).toBe(false);
    page.publish({ phase: "reconnecting" });
    expect(page.store.execPolicy()).toMatchObject({ canSave: false, disabled: true });
  });
});

describe("SSH machines", () => {
  const config = { gateway: { nodes: { ssh: { build: SSH, db: { ...SSH, host: "db" } } } } };
  const nodes = [sshNode("build"), sshNode("db")];
  const patches = (page: Awaited<ReturnType<typeof mountPage>>) =>
    page.request.mock.calls.flatMap(([method, params]) =>
      method === "config.patch" ? [params] : [],
    );

  it("shows the saved address to administrators only", async () => {
    const page = await mountPage({ config, nodes });
    expect(page.store.inventory().rows).toMatchObject([
      { kind: "ssh", name: "build", address: "ops@build.example" },
      { kind: "ssh", name: "db" },
    ]);
    page.publish({ hello: devicesHello(["operator.read"], ["config.patch"]) });
    expect(page.store.inventory().rows).toMatchObject([
      { kind: "ssh", name: "build", machine: null, address: null },
      { kind: "ssh", name: "db", machine: null },
    ]);
  });

  it("renames a machine in one patch and closes the editor", async () => {
    const page = await mountPage({ config, nodes });
    page.store.editSsh({ name: "build", ...SSH });
    await expect(page.store.saveSsh({ name: " ci ", ...SSH, port: 2222 })).resolves.toBe(true);
    expect(JSON.stringify(patches(page))).toContain("2222");
    expect(patches(page)).toHaveLength(1);
    expect(page.store.sshEditing()).toBeNull();
  });

  it("refuses a name in use or a machine that changed, and keeps the editor open", async () => {
    const page = await mountPage({ config, nodes });
    page.store.editSsh({ name: "build", ...SSH });
    await expect(page.store.saveSsh({ name: "db", ...SSH })).resolves.toBe(false);
    expect(page.store.sshError()).toContain("Another SSH machine has this name");
    page.store.editSsh({ name: "build", ...SSH, port: 23 });
    await expect(page.store.saveSsh({ name: "build", ...SSH })).resolves.toBe(false);
    expect(page.store.sshError()).toContain("changed while you were editing");
    expect(page.store.sshEditing()).not.toBeNull();
    expect(patches(page)).toEqual([]);
  });

  it("keeps an open editor through a reconnect, and saves only over a config that is known", async () => {
    const page = await mountPage({ config, nodes });
    const machine = { name: "build", ...SSH };
    page.store.editSsh(machine);
    const editing = page.store.sshEditing();
    expect(page.store.canSaveSsh()).toBe(true);

    page.publish({ phase: "reconnecting", hello: null });
    expect(page.store.sshEditing()).toBe(editing);
    expect([page.store.canSaveSsh(), page.store.canEditSsh()]).toEqual([false, false]);
    await expect(page.store.saveSsh({ ...machine, port: 2222 })).resolves.toBe(false);

    // The new connection cannot change a part of the config.
    page.publish({ phase: "connected", hello: devicesHello(ALL_SCOPES) });
    await vi.waitFor(() => expect(page.store.savedConfig()).not.toBeNull());
    expect(page.store.sshEditing()).toBe(editing);
    expect([page.store.canSaveSsh(), page.store.canEditSsh()]).toEqual([false, false]);

    page.publish({ phase: "reconnecting", hello: null });
    page.publish({ phase: "connected", hello: devicesHello(ALL_SCOPES, ["config.patch"]) });
    await vi.waitFor(() => expect(page.store.canSaveSsh()).toBe(true));
    expect(page.store.sshEditing()).toBe(editing);
    expect(patches(page)).toEqual([]);

    page.publish({ client: gatewayClient((method, params) => page.request(method, params)) });
    expect(page.store.sshEditing()).toBeNull();
  });

  it("removes a machine only after confirmation", async () => {
    const page = await mountPage({ config, nodes });
    const kept = page.store.removeSsh({ name: "build", ...SSH });
    confirmDialog().cancel();
    await kept;
    expect(patches(page)).toEqual([]);
    const removed = page.store.removeSsh({ name: "build", ...SSH });
    confirmDialog().confirm();
    await removed;
    expect(patches(page)).toHaveLength(1);
    expect(page.store.sshRemoveErrors().size).toBe(0);
  });

  it("neither edits nor removes without admin access", async () => {
    const page = await mountPage({ config, nodes, scopes: ["operator.read"] });
    page.store.editSsh({ name: "build", ...SSH });
    expect(page.store.sshEditing()).toBeNull();
    await page.store.removeSsh({ name: "build", ...SSH });
    expect(TestBed.inject(DialogService).active()).toBeNull();
    expect(callCount(page.request, "config.patch")).toBe(0);
  });
});
