import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ConfigSnapshot, GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  createGatewayHarness,
  createTestSessionCapability,
  sessionsResult,
} from "@ui/lib/sessions/session-capability.test-support.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  gatewayHelloForMethods,
  sessionMutationGatewayHello,
} from "@ui/test-helpers/gateway-methods.ts";
import type { SkillsLibraryListResult } from "@openclaw/gateway-protocol";
import { describe, expect, it, vi } from "vitest";
import { ChatComposerCapabilityHost } from "./chat-composer-capability-host";

/** Port of ui/src/pages/chat/chat-composer-capability-host.test.ts without its views. */
const deferred = <T = void>() => Promise.withResolvers<T>();

function createContext(configSnapshot: ConfigSnapshot | null): ApplicationContext {
  return {
    gateway: {
      snapshot: {
        client: {} as GatewayBrowserClient,
        phase: "connected",
        hello: sessionMutationGatewayHello(["operator.admin", "operator.write"]),
      },
    },
    navigate: vi.fn(),
    runtimeConfig: {
      ensureLoaded: vi.fn(async () => undefined),
      state: { configLoading: false, configSnapshot },
    },
    sessions: { state: { modelOverrides: {} } },
  } as unknown as ApplicationContext;
}

function createState(): ChatPageHost {
  return {
    basePath: "",
    client: {} as GatewayBrowserClient,
    connected: true,
    sessionKey: "main",
  } as ChatPageHost;
}

function capabilityHarness(
  request: ReturnType<typeof vi.fn>,
  snapshot: ConfigSnapshot | null = { appliedConfigHash: "config-a", runtimeConfig: {} },
) {
  const host = new ChatComposerCapabilityHost();
  const context = createContext(snapshot);
  const state = createState();
  state.client = { request } as unknown as GatewayBrowserClient;
  const session = { key: "main" } as GatewaySessionRow;
  return {
    host,
    context,
    state,
    session,
    menu: () => host.menu(context, state, session, "main"),
  };
}

function toolsHarness(request: Parameters<typeof capabilityHarness>[0], snapshot?: ConfigSnapshot) {
  const harness = capabilityHarness(request, snapshot);
  harness.context.gateway.snapshot.hello = gatewayHelloForMethods([
    "sessions.patch",
    "tools.effective",
  ]);
  return {
    ...harness,
    open: () => harness.menu().onOpenToolAccess?.("github"),
    load: () => harness.menu().onLoadView?.("connectors"),
    result: (profile: string) =>
      vi.waitFor(() => expect(harness.menu().toolsEffectiveResult?.profile).toBe(profile)),
  };
}

function changeConfig(context: ApplicationContext, appliedConfigHash: string) {
  context.runtimeConfig.state.configSnapshot = { appliedConfigHash, runtimeConfig: {} };
}

function replacedToolsHarness() {
  const [first, second, third] = [deferred<unknown>(), deferred<unknown>(), deferred<unknown>()];
  const request = vi
    .fn()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
    .mockReturnValueOnce(third.promise);
  const harness = toolsHarness(request);
  harness.menu().onOpenToolAccess?.("github");
  changeConfig(harness.context, "config-b");
  harness.menu().onOpenToolAccess?.("github");
  changeConfig(harness.context, "config-a");
  harness.menu().onOpenToolAccess?.("github");
  return { ...harness, first, second, third, request };
}

const toolsResult = (profile: string) => ({ agentId: "main", profile, groups: [] });
const discoveryResult = (profile: string) => ({
  ...toolsResult(profile),
  notices: [
    {
      id: "mcp-not-yet-connected",
      severity: "info" as const,
      message: "MCP tools will appear here after an agent run discovers them.",
      servers: ["github"],
    },
  ],
});
const disabledServer = { mcp: { servers: { docs: { command: "docs-mcp", enabled: false } } } };

function createAddServerHarness(options: {
  globalError?: string;
  throwGlobal?: boolean;
  sessionError?: string;
  refreshError?: string;
  navigateAfterSave?: boolean;
  pendingToolChange?: Promise<void>;
}) {
  const context = createContext({ runtimeConfig: {} });
  const state = createState();
  const session: GatewaySessionRow = {
    key: "main",
    kind: "direct",
    toolOverrides: { skills: { release: false } },
  };
  const events: string[] = [];
  const globalWrites: unknown[] = [];
  context.runtimeConfig.patchFromSnapshot = vi.fn(
    async (build: Parameters<ApplicationContext["runtimeConfig"]["patchFromSnapshot"]>[0]) => {
      events.push("global");
      if (options.throwGlobal) {
        throw new Error("config failed");
      }
      if (options.globalError) {
        context.runtimeConfig.state.lastError = options.globalError;
        return false;
      }
      const result = build({});
      if ("error" in result) {
        throw new Error(result.error);
      }
      globalWrites.push(result.options.raw);
      if (options.pendingToolChange) {
        host.menu(context, state, session, "main").onPatchToolOverrides?.({ webSearch: false });
      }
      if (options.navigateAfterSave) {
        state.sessionKey = "other";
      }
      return true;
    },
  );
  context.runtimeConfig.refresh = vi.fn(async () => undefined);
  const refresh = vi.fn(async () => {
    events.push("load");
    if (options.refreshError) {
      throw new Error(options.refreshError);
    }
  });
  const patch = vi.fn(async () => {
    events.push("session");
    if (patch.mock.calls.length === 1 && options.pendingToolChange) {
      await options.pendingToolChange;
    }
    if (options.sessionError) {
      throw new Error(options.sessionError);
    }
    return { ok: true as const, key: session.key, path: "", entry: { sessionId: "test-session" } };
  });
  state.client = context.gateway.snapshot.client;
  const { gateway } = createGatewayHarness(state.client!);
  const sessions = createTestSessionCapability(gateway);
  Object.assign(sessions.state, {
    agentId: "main",
    result: sessionsResult([session]),
  });
  sessions.refresh = refresh;
  sessions.patch = patch;
  state.sessions = sessions;
  const host = new ChatComposerCapabilityHost();
  const dialog = () => host.dialogs(context, state, session).addServer;
  host.menu(context, state, session, "main").onAddServer?.();
  return {
    dialog,
    events,
    globalWrites,
    submit(scope: "session" | "everywhere" = "session") {
      dialog().onScopeChange(scope);
      return dialog().onSubmit({ name: "docs", transport: "stdio", target: "docs-mcp" });
    },
  };
}

describe("ChatComposerCapabilityHost", () => {
  it("gates tool previews on session read access, including callbacks retained across revocation", async () => {
    const request = vi.fn().mockResolvedValue(toolsResult("readable"));
    const { context, menu, open, load, result } = toolsHarness(request);
    const scopes = (values: string[]) => {
      context.gateway.snapshot.hello = gatewayHelloForMethods(["tools.effective"], values);
    };
    scopes([]);
    open();
    load();
    expect(request).not.toHaveBeenCalled();
    scopes(["operator.sessions.read"]);
    open();
    await result("readable");
    const retained = menu().onOpenToolAccess;
    scopes([]);
    retained?.("github");
    expect(request).toHaveBeenCalledOnce();
    expect(menu().toolsEffectiveResult).toBeNull();
    expect(menu().onOpenToolAccess).toBeUndefined();
    scopes(["operator.sessions.read"]);
    open();
    await result("readable");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("tells why MCP servers are missing", () => {
    const { context, menu } = capabilityHarness(vi.fn(), null);
    const guest = sessionMutationGatewayHello([
      "operator.sessions.read",
      "operator.sessions.write",
    ]);
    context.gateway.snapshot.hello = guest;
    expect(menu()).toMatchObject({ mcpServersReadState: "restricted", canAdmin: false });

    context.gateway.snapshot.hello = sessionMutationGatewayHello(["operator.read"]);
    context.runtimeConfig.state.configLoading = true;
    expect(menu().mcpServersReadState).toBe("loading");

    context.runtimeConfig.state.configLoading = false;
    context.runtimeConfig.state.configSnapshot = { config: {}, runtimeConfig: null };
    expect(menu().mcpServersReadState).toBe("unavailable");

    context.runtimeConfig.state.configSnapshot = { runtimeConfig: disabledServer };
    expect(menu().mcpServersReadState).toBe("ready");
    expect(menu().mcpServers).toMatchObject([{ name: "docs", enabled: false }]);
    expect(menu().adminBlockedReason).toBeTruthy();

    context.gateway.snapshot.hello = guest;
    expect(menu()).toMatchObject({ mcpServersReadState: "restricted", mcpServers: [] });
  });

  it("adds a server for this session: saved disabled, then enabled there", async () => {
    const harness = createAddServerHarness({});
    const submitted = harness.submit();
    expect(harness.dialog().busy).toBe(true);
    harness.dialog().onCancel();
    expect(harness.dialog().open).toBe(true);
    await submitted;
    expect(harness.globalWrites).toEqual([disabledServer]);
    expect(harness.events.slice(0, 3)).toEqual(["global", "load", "session"]);
    expect(harness.dialog()).toMatchObject({ open: false, busy: false, error: null });
  });

  it("adds a server everywhere without touching the session", async () => {
    const harness = createAddServerHarness({});
    await harness.submit("everywhere");
    expect(harness.globalWrites).toEqual([{ mcp: { servers: { docs: { command: "docs-mcp" } } } }]);
    expect(harness.events).toEqual(["global"]);
    expect(harness.dialog().open).toBe(false);
  });

  it("rejects a bad name or target before it writes", async () => {
    const harness = createAddServerHarness({});
    await harness.dialog().onSubmit({ name: "bad name!", transport: "stdio", target: "docs" });
    expect(harness.dialog().error).toBeTruthy();
    await harness
      .dialog()
      .onSubmit({ name: "docs", transport: "streamable-http", target: "not a url" });
    expect(harness.dialog().error).toBeTruthy();
    expect(harness.events).toEqual([]);
  });

  it("offers Everywhere while a missing session row blocks the session", () => {
    const host = new ChatComposerCapabilityHost();
    const context = createContext({ runtimeConfig: {} });
    const state = createState();
    host.menu(context, state, undefined, "main").onAddServer?.();
    const dialog = () => host.dialogs(context, state, undefined).addServer;
    expect(dialog()).toMatchObject({ open: true, scopeBlockedReason: null });
    expect(dialog().submitBlockedReason).toBeTruthy();
    dialog().onScopeChange("everywhere");
    expect(dialog().submitBlockedReason).toBeNull();
  });

  it.each([
    [{ globalError: "duplicate" }, "session", "duplicate"],
    [{ throwGlobal: true }, "everywhere", "config failed"],
  ] as const)("stops after a failed global add: %j", async (options, scope, error) => {
    const harness = createAddServerHarness(options);
    await harness.submit(scope);
    expect(harness.dialog().error).toBe(error);
    expect(harness.events).toEqual(["global"]);
  });

  it.each([
    [
      { sessionError: "gateway disconnected" },
      "gateway disconnected",
      ["global", "load", "session", "load"],
    ],
    [
      { navigateAfterSave: true },
      "The active session changed before OpenClaw could enable the server.",
      ["global"],
    ],
    [{ refreshError: "refresh failed" }, "refresh failed", ["global", "load"]],
  ] as const)(
    "retains the disabled global add after a session-stage failure: %j",
    async (options, error, events) => {
      const harness = createAddServerHarness(options);
      await harness.submit();
      expect(harness.globalWrites).toEqual([disabledServer]);
      expect(harness.dialog().error).toContain(
        "The server was saved but is still disabled. Couldn’t enable it for this session.",
      );
      expect(harness.dialog().error).toContain(error);
      expect(harness.events).toEqual(events);
      expect(harness.dialog()).toMatchObject({ open: true, busy: false });
    },
  );

  it("reports the pending tool change after saving the server without enabling it", async () => {
    const pending = deferred();
    const harness = createAddServerHarness({ pendingToolChange: pending.promise });
    try {
      await harness.submit();
      expect(harness.globalWrites).toEqual([disabledServer]);
      expect(harness.events).toEqual(["global", "session", "load"]);
      expect(harness.dialog().error).toBe(
        "The server was saved but is still disabled. Couldn’t enable it for this session. " +
          "OpenClaw is still saving a tool change. Wait for it to finish.",
      );
    } finally {
      pending.resolve();
    }
  });

  it("blocks tool override patches without exact sessions.patch access", async () => {
    const request = vi.fn();
    const { context, menu } = capabilityHarness(request, { runtimeConfig: {} });
    context.gateway.snapshot.hello = {
      auth: { role: "operator", scopes: ["operator.write"] },
      features: { methods: ["tools.effective"] },
    } as NonNullable<typeof context.gateway.snapshot.hello>;
    const blocked = menu();
    expect(blocked.mutationBlockedReason).toBeTruthy();
    blocked.onPatchToolOverrides?.({ skills: { release: true } });
    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();
  });

  it("derives capability defaults from the active runtime snapshot", () => {
    const { menu } = capabilityHarness(vi.fn(), {
      sourceConfig: {
        mcp: { servers: { source: { command: "source-mcp", enabled: true } } },
        tools: { web: { search: { enabled: false } } },
      },
      runtimeConfig: {
        mcp: { servers: { runtime: { command: "runtime-mcp", enabled: false } } },
        tools: { web: { search: { enabled: true } } },
      },
    });

    expect(menu().mcpServers.map(({ name, enabled }) => ({ name, enabled }))).toEqual([
      { name: "runtime", enabled: false },
    ]);
    expect(menu().webSearchBaseEnabled).toBe(true);
  });

  it("refetches effective tools when an active connector definition changes", async () => {
    const firstResult = toolsResult("full");
    const secondResult = toolsResult("minimal");
    const request = vi.fn().mockResolvedValueOnce(firstResult).mockResolvedValueOnce(secondResult);
    const { context, menu } = capabilityHarness(request, {
      appliedConfigHash: "config-1",
      runtimeConfig: {
        mcp: { servers: { github: { url: "https://mcp.example.test", enabled: true } } },
      },
    });
    context.gateway.snapshot.hello = gatewayHelloForMethods(["tools.effective"]);
    menu().onOpenToolAccess?.("github");
    await vi.waitFor(() => expect(menu().toolsEffectiveResult).toBe(firstResult));

    context.runtimeConfig.state.configSnapshot = {
      appliedConfigHash: "config-2",
      runtimeConfig: {
        mcp: { servers: { github: { url: "https://new-mcp.example.test", enabled: true } } },
      },
    };
    expect(menu().toolsEffectiveLoading).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
    menu().onLoadView?.("connectors");
    expect(menu().toolsEffectiveLoading).toBe(true);

    await vi.waitFor(() => expect(menu().toolsEffectiveResult).toBe(secondResult));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("refreshes Tool access on reopen while sharing an in-flight request", async () => {
    const beforeRun = toolsResult("before-run");
    const afterRun = toolsResult("after-run");
    const second = deferred<unknown>();
    const request = vi.fn().mockResolvedValueOnce(beforeRun).mockReturnValueOnce(second.promise);
    const { menu, open, load, result } = toolsHarness(request);

    open();
    await result("before-run");
    load();
    expect(request).toHaveBeenCalledTimes(1);

    open();
    open();
    expect(request).toHaveBeenCalledTimes(2);
    expect(menu().toolsEffectiveLoading).toBe(true);
    second.resolve(afterRun);
    await result("after-run");
  });

  it.each(["before", "after"] as const)(
    "ignores a same-key predecessor finishing %s its replacement",
    async (order) => {
      const { first, second, third, request, menu } = replacedToolsHarness();
      expect(request).toHaveBeenCalledTimes(3);
      if (order === "before") {
        first.resolve(toolsResult("stale-a"));
        await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
        await Promise.resolve();
        await Promise.resolve();
        expect(menu()).toMatchObject({ toolsEffectiveResult: null, toolsEffectiveLoading: true });
      }
      third.resolve(toolsResult("newest-a"));
      await vi.waitFor(() => expect(menu().toolsEffectiveResult?.profile).toBe("newest-a"));
      if (order === "after") {
        first.resolve(toolsResult("stale-a"));
        await first.promise;
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        expect(menu().toolsEffectiveResult?.profile).toBe("newest-a");
      }
      second.resolve(toolsResult("stale-b"));
    },
  );

  it("retires effective tools and requests across a same-client reconnect", async () => {
    const first = deferred<unknown>();
    const current = deferred<unknown>();
    const request = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(current.promise);
    const { state, menu, open, result } = toolsHarness(request);
    state.connectionEpoch = 1;

    open();
    state.connectionEpoch = 2;
    const reconnected = menu();
    expect(reconnected).toMatchObject({ toolsEffectiveResult: null, toolsEffectiveLoading: false });
    reconnected.onOpenToolAccess?.("github");
    expect(request).toHaveBeenCalledTimes(2);

    first.resolve(toolsResult("retired-connection"));
    await Promise.resolve();
    await Promise.resolve();
    expect(menu()).toMatchObject({ toolsEffectiveResult: null, toolsEffectiveLoading: true });

    current.resolve(toolsResult("current-connection"));
    await result("current-connection");
  });

  it("retires cached skills and their requests across a same-client reconnect", async () => {
    const first = deferred<unknown>();
    const current = deferred<unknown>();
    const statusRequest = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(current.promise);
    const library: SkillsLibraryListResult = {
      entries: [],
      profileId: null,
      multipleProfiles: false,
      defaultTarget: "workspace",
      canManageWorkspace: true,
      defaultSelectionLimit: 64,
      session: { sessionKey: "main", selections: [], attachable: [] },
    };
    const request = vi.fn((method: string) => {
      if (method === "skills.status") {
        return statusRequest();
      }
      if (method === "skills.library.list") {
        return Promise.resolve(library);
      }
      throw new Error(`Unexpected request: ${method}`);
    });
    const { state, menu } = capabilityHarness(request, { runtimeConfig: {} });
    state.connectionEpoch = 1;
    const skill = (name: string) => ({
      name,
      skillKey: name,
      disabled: false,
      blockedByAllowlist: false,
      missing: { anyBins: [], bins: [], env: [], config: [], os: [] },
    });

    menu().onLoadSkills?.();
    state.connectionEpoch = 2;
    const reconnected = menu();
    expect(reconnected).toMatchObject({ skills: null, skillsRead: null });
    reconnected.onLoadSkills?.();
    expect(statusRequest).toHaveBeenCalledTimes(2);

    first.resolve({ skills: [skill("retired")] });
    await Promise.resolve();
    await Promise.resolve();
    expect(menu().skills).toBeNull();
    expect(menu().skillsRead).toBeTruthy();

    current.resolve({ skills: [skill("current")] });
    await vi.waitFor(() => expect(menu().skills?.map(({ name }) => name)).toEqual(["current"]));
  });

  it("waits until Tool access opens to reread a settled run, then caches the result", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(discoveryResult("pending"))
      .mockResolvedValueOnce(discoveryResult("discovered"));
    const { state, menu, open, load, result } = toolsHarness(request);
    state.chatRunId = "run-1";

    open();
    await result("pending");
    load();
    load();
    expect(request).toHaveBeenCalledTimes(1);

    state.chatRunId = null;
    menu();
    menu();
    expect(request).toHaveBeenCalledTimes(1);
    open();
    load();
    load();
    expect(request).toHaveBeenCalledTimes(2);
    await result("discovered");
    await vi.waitFor(() => expect(menu().toolsEffectiveLoading).toBe(false));
    load();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("ignores a read started during the run when it finishes after the settled reread", async () => {
    const duringRun = deferred<unknown>();
    const afterRun = deferred<unknown>();
    const request = vi
      .fn()
      .mockReturnValueOnce(duringRun.promise)
      .mockReturnValueOnce(afterRun.promise);
    const { state, menu, open, load, result } = toolsHarness(request);
    state.chatRunId = "run-1";
    open();

    state.chatRunId = null;
    load();
    expect(request).toHaveBeenCalledTimes(2);

    afterRun.resolve(discoveryResult("discovered"));
    await result("discovered");
    duringRun.resolve(discoveryResult("pending"));
    await duringRun.promise;
    await Promise.resolve();
    await Promise.resolve();
    expect(menu().toolsEffectiveResult?.profile).toBe("discovered");
  });

  it("shows effective-tools request failures and allows an explicit retry", async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error("tools unavailable"))
      .mockResolvedValue(toolsResult("full"));
    const { menu } = toolsHarness(request, { runtimeConfig: {} });

    menu().onOpenToolAccess?.("github");
    await vi.waitFor(() => expect(menu().toolsEffectiveError).toBe(true));

    expect(menu().toolAccessMutationBlockedReason).toBe("Couldn’t load tools. Try again.");

    menu().onOpenToolAccess?.("github");
    await vi.waitFor(() => expect(menu().toolsEffectiveResult).not.toBeNull());
  });
});
