import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { expect, it, vi } from "vitest";
import { createMutationRunner } from "../../pages/agents/state/testing/github-identity-harness";
import { waitForSettled } from "../../pages/agents/state/testing/page-root";
import {
  disconnected,
  mountConnections,
  personalStatus,
  statusFor,
  statusRequest,
  systemFacts,
  type StatusParams,
} from "./testing/connections-fixture";

const unavailable = "Couldn’t load GitHub account status.";
const connectedStatus = {
  personal: { ...disconnected, state: "connected", account: { login: "personal-account" } },
  system: systemFacts,
};

/** Opens the token form of the account that agents share. */
function openToken({ connections }: ReturnType<typeof mountConnections>) {
  connections.system.change()!.run();
  const step = connections.system.setup.authorization();
  if (step?.kind !== "connect") {
    throw new Error(`Unexpected step ${step?.kind}`);
  }
  step.token!.run();
}

it.each([
  ["unchanged", ["operator.admin"]],
  ["admin revoked", ["operator.read"]],
  ["read revoked", []],
] as const)("reconciles the access after a reconnect: %s", async (access, scopes) => {
  const facts = { ...systemFacts, account: { login: "admin-only-account" } };
  const request = statusRequest(facts);
  const config = { tools: { github: { gitAuthor: { name: "Configured author" } } } };
  const harness = mountConnections(["operator.admin"], "profile-a", request, config);
  const { connections, emit, runtimeConfig } = harness;
  const { system } = connections;
  const login = () => system.summary().login;
  await waitForSettled(() => expect(login()).toBe("admin-only-account"));
  await waitForSettled(() => expect(system.change()?.disabled).toBe(false));
  openToken(harness);
  system.setup.setDraft("name", "Draft author");
  system.setup.setDraft("token", "synthetic-pat-draft");
  runtimeConfig.state.configForm = null;
  emit({ phase: "reconnecting" });
  const expectDraft = () =>
    expect(system.setup.tokenForm()).toMatchObject({
      name: "Draft author",
      token: "synthetic-pat-draft",
      disabled: true,
    });
  expectDraft();
  expect(login()).toBe("admin-only-account");
  const reconnect = {
    phase: "connected" as const,
    selfUser: undefined,
    hello: gatewayHelloForMethods([], scopes),
  };
  emit(reconnect);
  if (access === "unchanged") {
    expectDraft();
  } else {
    expect(system.setup.open()).toBe(false);
    expect(login()).not.toBe("admin-only-account");
    if (access === "read revoked") {
      expect(login()).toBeUndefined();
      expect(connections.verify()).toBeNull();
    }
    const reads = request.mock.calls.length;
    emit(reconnect);
    expect(login()).not.toBe("admin-only-account");
    expect(request.mock.calls).toHaveLength(reads);
  }
  runtimeConfig.state.configForm = config;
  emit({ selfUser: { id: "profile-a" } });
  if (access !== "unchanged") {
    expect(login()).not.toBe("admin-only-account");
    expect(system.setup.open()).toBe(false);
    emit({ hello: gatewayHelloForMethods([], ["operator.admin"]) });
    await waitForSettled(() => expect(system.change()?.disabled).toBe(false));
    openToken(harness);
    expect(system.setup.tokenForm()).toMatchObject({ name: "Configured author", token: "" });
  }
  await waitForSettled(() => expect(system.setup.tokenForm()?.disabled).toBe(false));
  expect(system.setup.tokenForm()?.name).toBe(
    access === "unchanged" ? "Draft author" : "Configured author",
  );
  emit({ selfUser: { id: "profile-b" } });
  expect(system.setup.open()).toBe(false);
  expect(system.setup.tokenForm()).toBeNull();
});

it("shows the shared and agent accounts to an admin without a personal profile", async () => {
  const request = statusRequest();
  const { connections, row } = mountConnections(["operator.admin"], null, request);
  await waitForSettled(() =>
    expect(connections.system.summary()).toEqual({
      status: { kind: "ok", label: "Verified" },
      login: "system-account",
      use: "Agents without their own account, including their dashboards and Publish PR",
    }),
  );
  await waitForSettled(() => expect(row("research").summary().login).toBe("system-account"));
  expect(connections.personal.summary()).toEqual({
    status: { kind: "muted", label: "Personal sign-in required" },
    login: undefined,
    use: undefined,
  });
  expect(connections.personal.change()).toBeNull();
  connections.openSetup("personal");
  expect(connections.setupKey()).toBeNull();
  expect(request.mock.calls.map(([, params]) => params)).toEqual(
    expect.arrayContaining([
      { agentId: "main", selectedScope: "system" },
      { agentId: "main", selectedScope: "agent" },
      { agentId: "research", selectedScope: "agent" },
    ]),
  );
  expect(request).not.toHaveBeenCalledWith("users.github.status", {});
});

it("lists every agent's account and opens setup under only the chosen agent", async () => {
  const ownAccount = {
    ...systemFacts,
    source: "agent-override" as const,
    credentialKind: "managed-pat" as const,
    account: { login: "research-bot" },
  };
  const config = { agents: { entries: { research: { tools: { github: { mode: "managed" } } } } } };
  const request = vi.fn(async (method: string, params?: StatusParams) =>
    method === "users.github.status"
      ? personalStatus
      : statusFor(params, params?.agentId === "research" ? ownAccount : systemFacts),
  );
  const ui = mountConnections(["operator.admin"], "profile-a", request, config);
  const { connections, row } = ui;
  await waitForSettled(() => expect(row("research").summary().login).toBe("research-bot"));
  await waitForSettled(() => expect(row("main").summary().login).toBe("system-account"));
  expect(connections.system.change()).toMatchObject({
    label: "Change for 1 agent",
    ariaLabel: "Change shared agent account",
  });
  expect(row("main").name()).toBe("Clawd");
  expect(row("main").summary().use).toBe("Uses the shared agent account");
  expect(row("research").summary().use).toBe("Own account · Personal access token");
  const names = (id: string) =>
    row(id)
      .actions()
      .map((action) => action.ariaLabel);
  expect(names("main")).toEqual(["Give Clawd its own GitHub account"]);
  expect(names("research")).toEqual([
    "Change the GitHub account for Research",
    "Use the shared agent account for Research",
  ]);
  await waitForSettled(() => expect(row("main").actions()[0]?.disabled).toBe(false));
  row("main").actions()[0]!.run();
  const { setup } = row("main");
  expect([setup.open(), setup.title(), setup.hint()]).toEqual([
    true,
    "Own account for Clawd",
    expect.stringContaining("Only Clawd changes."),
  ]);
  expect(row("research").setup.open()).toBe(false);
  const step = setup.authorization();
  if (step?.kind === "connect") {
    step.token!.run();
  }
  expect(setup.tokenForm()?.saveLabel).toContain("Clawd");
  setup.close()!();
  expect([setup.open(), setup.tokenForm()]).toEqual([false, null]);
});

it("drops the account of a removed agent from checks", async () => {
  const request = statusRequest();
  const ui = mountConnections(["operator.admin"], "profile-a", request);
  await waitForSettled(() => expect(ui.connections.verify()?.disabled).toBe(false));
  ui.agents.state.agentsList.agents.pop();
  ui.notifyAgents();
  expect(ui.rowIds()).toEqual(["main"]);
  await waitForSettled(() => expect(ui.row("main").actions()[0]?.disabled).toBe(false));
  request.mockClear();
  ui.connections.verify()!.run();
  expect(request.mock.calls.map(([method, params]) => [method, params?.agentId])).toEqual([
    ["users.github.status", undefined],
    ["tools.github.status", "main"],
    ["tools.github.status", "main"],
  ]);
});

it.each(["operator.read", "operator.admin"])(
  "does not scan agent settings again when a status settles for %s",
  async (scope) => {
    let scans = 0;
    const entries = new Proxy(
      { main: {}, research: {} },
      {
        ownKeys(target) {
          scans += 1;
          return Reflect.ownKeys(target);
        },
      },
    );
    const pending = createDeferredCore<typeof personalStatus>();
    const request = vi.fn((method: string, params?: StatusParams) =>
      method === "users.github.status" ? pending.promise : Promise.resolve(statusFor(params)),
    );
    const { connections } = mountConnections([scope], "profile-a", request, {
      agents: { entries },
    });
    await waitForSettled(() =>
      expect(connections.personal.summary().status.label).toBe("Loading account status…"),
    );
    expect(connections.system.change()?.label).toBe(
      scope === "operator.admin" ? "Change for 2 agents" : undefined,
    );
    scans = 0;
    pending.resolve(personalStatus);
    await waitForSettled(() =>
      expect(connections.personal.change()?.ariaLabel).toBe("Connect My GitHub"),
    );
    void connections.system.change();
    expect(scans).toBe(0);
  },
);

it("updates the shared count when agent overrides or the roster change", async () => {
  const entries: Record<string, unknown> = { Research: { tools: { github: {} } } };
  const ui = mountConnections(["operator.admin"], "profile-a", statusRequest(), {
    agents: { entries },
  });
  const label = () => ui.connections.system.change()?.label;
  await waitForSettled(() => expect(label()).toBe("Change for 1 agent"));
  entries["main"] = { tools: { github: {} } };
  ui.notifyConfig();
  expect(label()).toBe("Change for 0 agents");
  ui.agents.state.agentsList.agents.push({ id: "writer" }, { id: "internal", kind: "system" });
  ui.notifyAgents();
  expect(label()).toBe("Change for 1 agent");
  expect(ui.rowIds()).toEqual(["main", "research", "writer"]);
  ui.runtimeConfig.state.configForm = null;
  ui.notifyConfig();
  expect(label()).toBe("Change");
});

it("shows a status failure and retries without reconnecting the account", async () => {
  const error = "GitHub status temporarily unavailable";
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error(error))
    .mockResolvedValue(connectedStatus);
  const { connections } = mountConnections(["operator.read"], "profile-a", request);
  const { personal, system } = connections;
  await waitForSettled(() => expect(personal.error()).toContain(error));
  expect(request.mock.calls).toEqual([["users.github.status", {}]]);
  expect(personal.summary().status).toEqual({ kind: "warn", label: unavailable });
  expect(system.summary().status).toEqual({ kind: "warn", label: unavailable });
  expect(system.error()).toBeNull();
  expect(system.change()).toBeNull();
  expect(personal.change()?.ariaLabel).toBe("Manage accounts");
  personal.change()!.run();
  expect(personal.setup.open()).toBe(true);
  personal.retry().run();
  await waitForSettled(() => expect(personal.summary().login).toBe("personal-account"));
  expect(request).toHaveBeenCalledTimes(2);
  expect(personal.error()).toBeNull();
  expect(personal.change()?.ariaLabel).toBe("Change My GitHub");
});

it.each(["available", "unavailable"] as const)("loads native %s", async (credentialState) => {
  const pending = createDeferredCore<unknown>();
  const request = vi.fn(() => pending.promise);
  const { connections, runtimeConfig, rowIds } = mountConnections(
    ["operator.read"],
    "profile-a",
    request,
  );
  const { personal, system } = connections;
  await waitForSettled(() =>
    expect(personal.summary().status.label).toBe("Loading account status…"),
  );
  pending.resolve({
    personal: disconnected,
    system: {
      ...systemFacts,
      source: "system-detected",
      credentialKind: "native",
      credentialState,
      account: credentialState === "available" ? systemFacts.account : null,
    },
  });
  await waitForSettled(() => expect(personal.summary().status.label).toBe("Disconnected"));
  expect(personal.change()?.ariaLabel).toBe("Connect My GitHub");
  expect(system.summary().status.label).toBe(
    credentialState === "available" ? "Verified" : "Status unknown",
  );
  expect(system.change()).toBeNull();
  expect(system.adminManaged()).toBe("Managed by admins");
  expect(system.details().length).toBeGreaterThan(0);
  personal.change()!.run();
  const step = personal.setup.authorization();
  expect(step).toMatchObject({ kind: "connect", token: null });
  expect(rowIds()).toEqual([]);
  expect(request.mock.calls).toEqual([["users.github.status", {}]]);
  expect(runtimeConfig.ensureLoaded).not.toHaveBeenCalled();
});

it("closes setup when the same snapshot changes its profile", async () => {
  const ui = mountConnections(["operator.admin"], "profile-a", statusRequest());
  const { personal, system } = ui.connections;
  await waitForSettled(() => expect(system.change()?.disabled).toBe(false));
  openToken(ui);
  expect([system.setup.open(), system.setup.tokenForm() !== null]).toEqual([true, true]);
  ui.replaceProfile("profile-b");
  expect(system.setup.open()).toBe(false);
  await waitForSettled(() => expect(personal.change()?.disabled).toBe(false));
  personal.change()!.run();
  expect([personal.setup.open(), system.setup.open()]).toEqual([true, false]);
  expect(personal.setup.tokenForm()).toBeNull();
});

it("checks the live access before it opens setup", async () => {
  const ui = mountConnections(["operator.admin"], "profile-a", statusRequest());
  await waitForSettled(() => expect(ui.connections.system.change()?.disabled).toBe(false));
  const change = ui.connections.system.change()!;
  ui.context.gateway.snapshot.hello = gatewayHelloForMethods([], ["operator.read"]);
  change.run();
  ui.connections.openSetup("agent:main");
  expect(ui.connections.setupKey()).toBeNull();
});

it("locks the connections while a token is saved", async () => {
  const stored = createDeferredCore<{ ok: boolean }>();
  const request = vi.fn(async (method: string, params?: StatusParams) =>
    method === "secrets.store.set"
      ? stored.promise
      : method === "users.github.status"
        ? personalStatus
        : statusFor(params),
  );
  const ui = mountConnections(["operator.admin"], "profile-a", request);
  const { system, verify } = ui.connections;
  ui.runtimeConfig.runExternalMutation.mockImplementation(
    createMutationRunner(ui.context.gateway.snapshot.client!),
  );
  await waitForSettled(() => expect(system.change()?.disabled).toBe(false));
  openToken(ui);
  system.setup.setDraft("token", "synthetic-pending-pat");
  expect(system.setup.tokenForm()).toMatchObject({ saveLabel: "Save account", disabled: false });
  system.setup.save();
  await waitForSettled(() =>
    expect(system.setup.tokenForm()).toMatchObject({
      saveLabel: "Saving…",
      saving: true,
      disabled: true,
    }),
  );
  expect(verify()?.disabled).toBe(true);
  expect(system.change()?.disabled).toBe(true);
  expect(system.setup.footer()).toBeNull();
  stored.resolve({ ok: true });
  await waitForSettled(() => expect(verify()?.disabled).toBe(false));
  expect(system.setup.tokenForm()?.token ?? "").toBe("");
});

it("offers each connection its own actions in its own setup", async () => {
  const request = vi.fn(async (method: string, params?: StatusParams) =>
    method === "users.github.status" ? connectedStatus : statusFor(params),
  );
  const { connections } = mountConnections(["operator.admin"], "profile-a", request);
  const { personal, system } = connections;
  await waitForSettled(() => expect(personal.change()?.ariaLabel).toBe("Change My GitHub"));
  await waitForSettled(() => expect(personal.change()?.disabled).toBe(false));
  expect(personal.conversationalPublishing()).toMatchObject({ checked: false, disabled: false });
  personal.change()!.run();
  expect(personal.setup.open()).toBe(true);
  expect(personal.disconnect()).toBeTypeOf("function");
  system.change()!.run();
  expect([personal.setup.open(), system.setup.open()]).toEqual([false, true]);
  expect(system.useNative()).toBeTypeOf("function");
  system.setup.footer()!.close();
  expect(connections.setupKey()).toBeNull();
});
