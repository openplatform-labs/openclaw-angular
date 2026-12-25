import { effect } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { loadSettings, patchSettings, settingsKeyForGateway } from "@ui/app/settings.ts";
import { SettingsService } from "../settings/settings.service";
import { APPLICATION_RUNTIME } from "./application-runtime.token";
import { PendingGatewayService } from "./pending-gateway.service";
import { installGatewaySocket, type SocketHandlers } from "./testing/gateway-socket";

const HOME = window.location.href;
const OTHER = "wss://other.example";

afterEach(() => {
  TestBed.resetTestingModule();
  window.history.replaceState(null, "", HOME);
  document.head.querySelectorAll("link").forEach((link) => link.remove());
});

async function start(url = "/chat", handlers?: SocketHandlers) {
  window.history.replaceState(null, "", url);
  const socket = installGatewaySocket(handlers);
  const runtime = TestBed.inject(APPLICATION_RUNTIME);
  await runtime.start();
  await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).toBe("connected"));
  return { runtime, socket };
}

describe("connection bootstrap", () => {
  it("runs work while connected only, also after a reconnect", async () => {
    const { runtime, socket } = await start();
    const task = vi.fn(async () => undefined);
    await runtime.connectionBootstrap.run("work", task, { background: true });
    expect(task).toHaveBeenCalledOnce();

    socket.current().close(1006, "lost");
    await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).not.toBe("connected"));
    void runtime.connectionBootstrap.run("offline", task, { background: true });
    expect(task).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).toBe("connected"), 5_000);
    task.mockClear();
    await runtime.connectionBootstrap.run("work", task, { background: true });
    expect(task).toHaveBeenCalledOnce();
  });

  it("lets the session store reload its groups in the background", async () => {
    const list = vi.fn(() => ({ groups: [] }));
    const { socket } = await start("/chat", { "sessions.groups.list": list });
    list.mockClear();
    socket.current().emit("sessions.changed", { reason: "groups" });
    await vi.waitFor(() => expect(list).toHaveBeenCalledOnce());
  });
});

describe("document configuration", () => {
  const CONFIG = "control-ui-config.json";

  it("is read before the gateway answers", async () => {
    window.history.replaceState(null, "", "/chat");
    installGatewaySocket();
    const load = vi.fn(async (_url: RequestInfo | URL) =>
      Response.json({ basePath: "", assistantName: "Early" }),
    );
    vi.stubGlobal("fetch", load);
    const runtime = TestBed.inject(APPLICATION_RUNTIME);
    void runtime.start();
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    expect(runtime.gateway.snapshot.phase).not.toBe("connected");
    expect(String(load.mock.calls[0]?.[0])).toContain(CONFIG);
    await vi.waitFor(() => expect(runtime.config.current.assistantIdentity.name).toBe("Early"));
  });

  it("is read again after the same client reconnects", async () => {
    const { runtime, socket } = await start();
    const { client } = runtime.gateway.snapshot;
    const load = vi.fn(async () => Response.json({ basePath: "", assistantName: "Renamed" }));
    vi.stubGlobal("fetch", load);
    socket.current().close(1006, "lost");
    await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).not.toBe("connected"));
    await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).toBe("connected"), 5_000);
    expect(runtime.gateway.snapshot.client).toBe(client);
    await vi.waitFor(() => expect(runtime.config.current.assistantIdentity.name).toBe("Renamed"));
  });
});

describe("a gateway named by the URL", () => {
  const linked = `/chat?gatewayUrl=${encodeURIComponent(OTHER)}#token=link-token`;

  it("receives nothing until it is confirmed", async () => {
    const { runtime, socket } = await start(linked);
    const pending = TestBed.inject(PendingGatewayService);
    const shown: (string | null)[] = [];
    TestBed.runInInjectionContext(() => effect(() => shown.push(pending.gatewayUrl())));
    TestBed.tick();
    expect(shown).toEqual([OTHER]);
    expect(socket.sockets.map(({ url }) => new URL(url).host)).not.toContain("other.example");
    expect(JSON.stringify(socket.requests)).not.toContain("link-token");
    expect(window.location.href).not.toContain("link-token");

    pending.confirm();
    TestBed.tick();
    expect(shown).toEqual([OTHER, null]);
    await vi.waitFor(() =>
      expect(socket.calls("connect").some(({ url }) => url.startsWith(OTHER))).toBe(true),
    );
    const connect = socket.calls("connect").at(-1);
    expect(JSON.stringify(connect?.params)).toContain("link-token");
    expect(runtime.gateway.connection.gatewayUrl).toBe(OTHER);
    const count = socket.sockets.length;
    pending.confirm();
    expect(socket.sockets).toHaveLength(count);
  });

  it("is forgotten with its token when it is declined", async () => {
    const { runtime, socket } = await start(linked);
    const pending = TestBed.inject(PendingGatewayService);
    const { gatewayUrl } = runtime.gateway.connection;
    pending.cancel();
    pending.confirm();
    expect(pending.gatewayUrl()).toBeNull();
    expect(runtime.gateway.connection.gatewayUrl).toBe(gatewayUrl);
    expect(socket.sockets).toHaveLength(1);
    expect(JSON.stringify(runtime.gateway.connection)).not.toContain("link-token");
  });

  it("is absent from an ordinary address", async () => {
    await start();
    expect(TestBed.inject(PendingGatewayService).gatewayUrl()).toBeNull();
  });
});

describe("preferences", () => {
  it("have one live owner for the theme, the settings service and other tabs", async () => {
    const { runtime } = await start();
    const settings = TestBed.inject(SettingsService);
    const { theme } = runtime;
    patchSettings({ themeMode: "light", navWidth: 300 });
    expect(settings.settings()).toBe(theme.settings);
    expect(settings.settings()).toMatchObject({ themeMode: "light", navWidth: 300 });
    expect(theme.resolvedMode).toBe("light");

    const key = settingsKeyForGateway(runtime.gateway.connection.gatewayUrl);
    const stored: Record<string, unknown> = JSON.parse(localStorage.getItem(key) ?? "null");
    localStorage.setItem(key, JSON.stringify({ ...stored, navWidth: 280 }));
    window.dispatchEvent(new StorageEvent("storage", { key }));
    expect(settings.settings().navWidth).toBe(280);
    expect(loadSettings().navWidth).toBe(280);
  });
});

it("stops the client and its queued work with the application", async () => {
  const { runtime, socket } = await start();
  runtime.connectionBootstrap.setForegroundRoute(undefined);
  const task = vi.fn(async () => undefined);
  const queued = runtime.connectionBootstrap.run("work", task, { background: true });
  TestBed.resetTestingModule();
  await queued;
  expect(task).not.toHaveBeenCalled();
  expect(runtime.signal.aborted).toBe(true);
  expect(socket.current().readyState).toBe(3);
  expect(runtime.gateway.snapshot.phase).toBe("stopped");
});
