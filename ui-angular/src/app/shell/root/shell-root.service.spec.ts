import { TestBed } from "@angular/core/testing";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { gatewayClient, gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { ShellRootService } from "./shell-root.service";
import { setupRoot, type RootFixtureOptions } from "./testing/root-fixture";

async function setup(options: RootFixtureOptions = {}) {
  const fixture = setupRoot(options);
  const root = TestBed.inject(ShellRootService);
  const view = () => root.view().kind;
  if (!options.start) {
    await root.start();
  }
  return { ...fixture, root, view };
}

const offline = { phase: "offline", lastError: "Connect to continue" } as const;

afterEach(() => {
  delete document.documentElement.dataset["openclawRemoteIngress"];
  vi.restoreAllMocks();
});

describe("what fills the window", () => {
  it("keeps the shell until the start is over, then asks for a login", async () => {
    const started = Promise.withResolvers<void>();
    const { root, view, runtime } = await setup({ start: () => started.promise });
    const start = root.start();
    expect(root.start()).toBe(start);
    expect(view()).toBe("shell");
    started.resolve();
    expect(await start).toBe(true);
    expect(view()).toBe("login");
    expect(runtime.start).toHaveBeenCalledOnce();
  });

  it("reports a failed start and lets the person log in", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new Error("no storage");
    const { root, view } = await setup({ start: () => Promise.reject(error) });
    expect(await root.start()).toBe(false);
    expect(logged).toHaveBeenCalledWith("[openclaw] application start failed", error);
    expect(view()).toBe("login");
  });

  it("connects the app around the page before the gateway", async () => {
    const native = Promise.withResolvers<void>();
    const { root, runtime } = await setup({
      startNative: () => native.promise,
      start: () => Promise.resolve(),
    });
    const start = root.start();
    await Promise.resolve();
    expect(runtime.start).not.toHaveBeenCalled();
    native.resolve();
    expect(await start).toBe(true);
    expect(runtime.start).toHaveBeenCalledOnce();
  });

  it("keeps the roster of the last visit during retries, until another connection opens", async () => {
    const { gateway, runtime, view } = await setup({
      warmBoot: true,
      snapshot: { phase: "connecting", lastError: "interrupted" },
    });
    expect(view()).toBe("shell");
    runtime.warmBoot = false;
    gateway.publish({ lastError: "interrupted again" });
    expect(view()).toBe("login");
    gateway.publish({ lastError: null });
    expect(view()).toBe("shell");
  });

  it.each([
    ["the first connection", { phase: "connecting" }, "shell"],
    ["a gateway that starts", { phase: "starting" }, "shell"],
    ["a lost connection", { phase: "reconnecting", lastError: "lost" }, "shell"],
    ["a newer build", { phase: "reload-required", lastError: "reload" }, "shell"],
    ["a retry that is planned", { ...offline, reconnectAt: 1 }, "shell"],
    [
      "a busy gateway",
      { phase: "connecting", lastError: "busy", lastErrorCode: "GATEWAY_BUSY" },
      "shell",
    ],
    [
      "a missing pairing",
      { phase: "connecting", lastError: "Pairing required", lastErrorCode: "PAIRING_REQUIRED" },
      "login",
    ],
    [
      "a refused credential, although a retry is planned",
      { ...offline, reconnectAt: 1, lastErrorAuthReason: "token_mismatch" },
      "login",
    ],
    ["an unreachable gateway", offline, "login"],
  ] satisfies [string, Partial<ApplicationGatewaySnapshot>, string][])(
    "answers %s",
    async (_name, snapshot, kind) => {
      const { view } = await setup({ snapshot });
      expect(view()).toBe(kind);
    },
  );

  it("never offers a login where another site provides the connection", async () => {
    document.documentElement.dataset["openclawRemoteIngress"] = "true";
    const { view } = await setup({ snapshot: offline });
    expect(view()).toBe("shell");
  });

  it("reaches the connection page while a saved sign-in can be repaired there", async () => {
    const { view, root, openRoute, hasStoredDeviceToken, gateway, navigate } = await setup({
      snapshot: offline,
    });
    expect(root.loginOffersSettings()).toBe(false);
    hasStoredDeviceToken.mockReturnValue(true);
    gateway.publish({});
    expect(root.loginOffersSettings()).toBe(true);
    expect(view()).toBe("login");
    root.openGatewaySettings();
    expect(navigate).toHaveBeenCalledWith("connection");
    openRoute("connection", "loading");
    expect(view()).toBe("shell");
    openRoute("connection");
    expect(view()).toBe("shell");
    hasStoredDeviceToken.mockReturnValue(false);
    gateway.publish({});
    expect(view()).toBe("login");
  });

  it("says that an account sees nothing, except on the connection page", async () => {
    const { view, openRoute, gateway } = await setup({
      snapshot: { phase: "connected", hello: gatewayHello([], []) },
    });
    expect(view()).toBe("no-access");
    openRoute("connection");
    expect(view()).toBe("shell");
    openRoute("chat");
    for (const scope of ["operator.read", "operator.approvals", "operator.pairing"]) {
      gateway.publish({ hello: gatewayHello([], [scope]) });
      expect(view()).toBe("shell");
    }
  });

  it("shows documents without the shell", async () => {
    const connected = { phase: "connected", hello: gatewayHello() } as const;
    const { root, runtime } = await setup({
      snapshot: connected,
      documentMode: { kind: "approval", approvalId: "a-1" },
      pendingGateway: {},
    });
    expect(root.view()).toEqual({ kind: "approval-blocked" });
    runtime.cancelPendingGatewayConnection();
    expect(root.view()).toEqual({ kind: "approval", approvalId: "a-1" });
    TestBed.resetTestingModule();
    const question = await setup({
      snapshot: connected,
      documentMode: { kind: "question", questionId: "q-1" },
    });
    expect(question.root.view()).toEqual({ kind: "question", questionId: "q-1" });
    question.gateway.publish({ phase: "connecting", hello: null });
    expect(question.view()).toBe("login");
  });

  it("shows focus windows whatever the connection does", async () => {
    const target = { kind: "terminal" } as const;
    const { root } = await setup({
      snapshot: offline,
      focusLocation: { status: "valid", basePath: "", target },
    });
    expect(root.view()).toEqual({ kind: "focus-terminal", target });
    TestBed.resetTestingModule();
    const unknown = await setup({ focusLocation: { status: "unsupported", basePath: "" } });
    expect(unknown.view()).toBe("focus-unsupported");
  });

  it("names a gateway that is still starting", async () => {
    const { root, gateway } = await setup({ snapshot: { phase: "starting" } });
    expect(root.startupStatus()).toBeTruthy();
    gateway.publish({ phase: "connecting" });
    expect(root.startupStatus()).toBeNull();
  });
});

describe("login", () => {
  it("stays open during an attempt of the person, until it is accepted", async () => {
    const { root, view, gateway, connect } = await setup({ snapshot: offline });
    root.login.connect();
    expect(connect).toHaveBeenCalledWith({
      gatewayUrl: "wss://saved.example",
      token: "saved-token",
      password: "",
    });
    gateway.publish({ phase: "connecting", lastError: null });
    expect(view()).toBe("login");
    gateway.publish({ phase: "starting" });
    expect(view()).toBe("shell");
    gateway.publish({ phase: "connected", hello: gatewayHello() });
    expect(view()).toBe("shell");
    gateway.publish({ phase: "connecting", hello: null });
    expect(view()).toBe("shell");
  });

  it("keeps edits until the client changes", async () => {
    const { root, gateway, connection } = await setup({ snapshot: offline });
    root.login.setGatewayUrl("wss://draft.example");
    root.login.setSecret("draft-secret");
    root.login.toggleSecret();
    gateway.publish({ lastError: "Refused" });
    expect(root.login.state()).toMatchObject({
      gatewayUrl: "wss://draft.example",
      secret: "draft-secret",
      secretShown: true,
      hasToken: true,
      hasPassword: false,
      lastError: "Refused",
    });
    Object.assign(connection, { gatewayUrl: "wss://next.example", token: "next-token" });
    gateway.publish({ client: gatewayClient() });
    expect(root.login.state()).toMatchObject({
      gatewayUrl: "wss://next.example",
      secret: "next-token",
      secretShown: false,
    });
  });

  it("does not take credentials along to another gateway", async () => {
    const { root } = await setup({ snapshot: offline });
    root.login.setGatewayUrl("wss://other.example");
    expect(root.login.state()).toMatchObject({ secret: "", hasToken: false });
  });

  it("connects a paired browser to the gateway that approved it, without other credentials", async () => {
    const { root, connect, view, gateway } = await setup({ snapshot: offline });
    root.login.setGatewayUrl("wss://edited.example");
    root.login.connectPaired("wss://issuing.example");
    expect(connect).toHaveBeenCalledWith({
      gatewayUrl: "wss://issuing.example",
      token: "",
      password: "",
      bootstrapToken: "",
    });
    gateway.publish({ phase: "connecting", lastError: null });
    expect(view()).toBe("login");
  });

  it("tells a retry from the first attempt", async () => {
    const { root, gateway } = await setup({ snapshot: { phase: "connecting" } });
    expect(root.login.state().reconnectPending).toBe(false);
    gateway.publish({ lastError: "Refused" });
    expect(root.login.state().reconnectPending).toBe(true);
    gateway.publish({ phase: "offline" });
    expect(root.login.state().reconnectPending).toBe(false);
  });
});
