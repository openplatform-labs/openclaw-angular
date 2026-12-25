import { loadSettings, persistSessionToken, saveSettings } from "@ui/app/settings.ts";
import { gatewayCredentialScope } from "@openclaw/gateway-client/browser";
import { startApp, type StartupAppOptions } from "./testing/startup-app";

const NEW = "/new";
const DASHBOARD = "/dashboard/main/dashboard/proof";
const SESSION = "agent:main:dashboard:proof";

function signIn(): void {
  const { gatewayUrl } = loadSettings();
  saveSettings({ ...loadSettings(), gatewayUrl });
  persistSessionToken(gatewayUrl, "test-token");
}

const start = (url: string, options: StartupAppOptions = {}) =>
  startApp(url, { prepare: signIn, early: true, ...options });

describe("the connection that opens before the app has loaded", () => {
  it("waits on New for the credentials of the store, which takes it over", async () => {
    const { socket, runtime, earlyGateway, connect } = start(NEW);
    expect(earlyGateway).toBeDefined();
    expect(earlyGateway?.credentials).toBeUndefined();
    expect(socket.sockets).toHaveLength(1);
    await vi.waitFor(() => expect(socket.current().readyState).toBe(1));
    expect(socket.requests).toEqual([]);

    await connect();
    expect(runtime.gateway.snapshot.client).toBe(earlyGateway?.transport.client);
    expect(socket.sockets).toHaveLength(1);
    expect(socket.calls("connect")).toHaveLength(1);
    expect(socket.calls("connect")[0]?.params).toMatchObject({ auth: { token: "test-token" } });
  });

  it("signs in for the session of the address and asks for its transcript", async () => {
    const subscribe = vi.fn(() => ({ subscribed: true, key: SESSION }));
    const { socket, runtime, earlyGateway, connect } = start(DASHBOARD, {
      handlers: { "sessions.messages.subscribe": subscribe },
    });
    expect(earlyGateway?.credentials).toBeDefined();
    // The runtime exists, but nothing has started it.
    await vi.waitFor(() => expect(subscribe).toHaveBeenCalled());
    expect(runtime.gateway.snapshot.phase).toBe("stopped");
    expect(subscribe).toHaveBeenCalledWith(
      expect.objectContaining({
        key: SESSION,
        initialHistory: {
          limit: 8,
          knownState: {},
          maxBytes: 262_144,
          toolResultMaxChars: 512,
        },
      }),
    );

    await connect();
    expect(runtime.gateway.snapshot.client).toBe(earlyGateway?.transport.client);
    expect(socket.sockets).toHaveLength(1);
    expect(socket.calls("connect")).toHaveLength(1);
    // The pane of the session takes this subscription instead of a second one.
    await runtime.sessions.subscribeMessages(SESSION, {});
    expect(subscribe).toHaveBeenCalledOnce();
  });

  it("keeps the credentials that it signed in with", async () => {
    const { runtime, earlyGateway, connect } = start(DASHBOARD);
    const prepare = vi.spyOn(earlyGateway!.credentials!, "prepare");
    await connect();
    expect(prepare).toHaveBeenCalledOnce();
    expect(runtime.gateway.connection.token).toBe("test-token");
  });

  it("is replaced when the address changed before the store started", async () => {
    const { socket, runtime, earlyGateway, connect } = start(NEW);
    await vi.waitFor(() => expect(socket.current().readyState).toBe(1));
    window.history.replaceState(null, "", "/about");
    await connect();
    expect(runtime.gateway.snapshot.client).not.toBe(earlyGateway?.transport.client);
    expect(socket.sockets).toHaveLength(2);
    expect(socket.sockets[0]?.readyState).toBe(3);
  });

  it("closes when the application ends during its start", async () => {
    const { runtime, socket, earlyGateway } = start(NEW);
    const stop = vi.spyOn(earlyGateway!.transport.client, "stop");
    const starting = runtime.start();
    runtime.dispose();
    await starting;
    expect(stop).toHaveBeenCalled();
    expect(runtime.gateway.snapshot.phase).toBe("stopped");
    expect(socket.requests).toEqual([]);
    expect(socket.sockets.every(({ readyState }) => readyState === 3)).toBe(true);
  });

  it.each(["/settings/about", "/chat", "/dashboard/main"])(
    "does not exist on %s, where the store connects",
    async (url) => {
      const { socket, runtime, earlyGateway, connect } = start(url);
      expect(earlyGateway).toBeUndefined();
      expect(socket.sockets).toHaveLength(0);
      await connect();
      expect(runtime.gateway.snapshot.phase).toBe("connected");
      expect(socket.sockets).toHaveLength(1);
    },
  );

  it("does not exist for a gateway that the person has to confirm", () => {
    const { socket, earlyGateway } = start(
      `${NEW}?gatewayUrl=${encodeURIComponent("wss://other.example")}#token=link-token`,
    );
    expect(earlyGateway).toBeUndefined();
    expect(socket.sockets).toHaveLength(0);
  });

  it("comes back after it was lost, for the same store", async () => {
    const { socket, runtime, connect } = start(NEW);
    await connect();
    const { client } = runtime.gateway.snapshot;
    socket.current().close(1006, "lost");
    await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).not.toBe("connected"));
    await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).toBe("connected"), 5_000);
    expect(runtime.gateway.snapshot.client).toBe(client);
    expect(gatewayCredentialScope(runtime.gateway.connection.gatewayUrl)).toBe(
      gatewayCredentialScope(loadSettings().gatewayUrl),
    );
  });
});
