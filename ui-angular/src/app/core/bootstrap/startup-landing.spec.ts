import { TestBed } from "@angular/core/testing";
import { NavigationStart } from "@angular/router";
import { loadSettings, saveSettings } from "@ui/app/settings.ts";
import type { PluginLanding } from "@ui/plugins/control-ui-runtime.ts";
import { address, startApp, type StartupAppOptions } from "./testing/startup-app";

const agentsList = {
  defaultId: "main",
  mainKey: "main",
  scope: "per-sender",
  agents: [{ id: "main" }, { id: "work" }],
};
const handlers = {
  "agents.list": () => agentsList,
  "sessions.resolve": (params: unknown) => ({ ok: true, ...(params as object) }),
  "openclaw.setup.detect": () => ({}),
};

function saveSession(sessionKey: string, selectedAgentId?: string) {
  saveSettings({
    ...loadSettings(),
    sessionKey,
    lastActiveSessionKey: sessionKey,
    ...(selectedAgentId ? { selectedAgentId } : {}),
  });
}

function start(url: string, options: StartupAppOptions = {}) {
  const app = startApp(url, { ...options, handlers: { ...handlers, ...options.handlers } });
  const opened: string[] = [];
  app.router.events.subscribe((event) => {
    if (event instanceof NavigationStart) {
      opened.push(event.url);
    }
  });
  return { ...app, opened };
}

const sessionDefaults = (modelConfigured: boolean) => ({
  sessionDefaults: {
    defaultAgentId: "main",
    mainKey: "main",
    mainSessionKey: "agent:main:main",
    modelConfigured,
  },
});

describe("the page that opens without an address", () => {
  it("is the saved session, before the gateway answers", async () => {
    const { opened, runtime } = start("/", {
      prepare: () => saveSession("agent:work:dashboard:notes"),
    });
    await vi.waitFor(() => expect(address()).toBe("/chat/work/dashboard/notes"));
    expect(runtime.gateway.snapshot.phase).not.toBe("connected");
    expect(opened).toEqual(["/chat/work/dashboard/notes"]);
  });

  it("falls back to the agent's main session when the saved one is gone", async () => {
    const { connect } = start("/", {
      prepare: () => saveSession("agent:work:dashboard:notes"),
      handlers: { "sessions.resolve": () => ({ ok: false }) },
    });
    await connect();
    await vi.waitFor(() => expect(address()).toBe("/chat/work"));
  });

  it("waits for the gateway when no session is saved", async () => {
    const { opened, connect } = start("/", { snapshot: sessionDefaults(true) });
    await Promise.resolve();
    expect(opened).toEqual([]);
    await connect();
    await vi.waitFor(() => expect(opened.length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(address()).toMatch(/^\/chat/u));
    expect(opened.join()).not.toContain("firstRun");
  });

  it("is the model setup of a gateway without a model, without opening chat first", async () => {
    const { opened, connect } = start("/", { snapshot: sessionDefaults(false) });
    await connect();
    await vi.waitFor(() => expect(address()).toBe("/settings/model-providers?firstRun=1"));
    expect(opened).toEqual(["/settings/model-providers?firstRun=1"]);
  });

  it("does not offer the setup to an operator who may not run it", async () => {
    const { opened, connect } = start("/", {
      snapshot: sessionDefaults(false),
      auth: { role: "operator", scopes: ["operator.read"] },
    });
    await connect();
    await vi.waitFor(() => expect(address()).toMatch(/^\/chat/u));
    expect(opened.join()).not.toContain("firstRun");
  });

  it("gives way to a page that the reader opened meanwhile", async () => {
    const agents = Promise.withResolvers<typeof agentsList>();
    const { connect, context } = start("/", {
      snapshot: sessionDefaults(true),
      handlers: { "agents.list": () => agents.promise },
    });
    await connect();
    await context.navigateAndWait("cron");
    agents.resolve(agentsList);
    await vi.waitFor(() => expect(context.agents.state.agentsList).toMatchObject(agentsList));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(address()).toBe("/automations");
  });
});

describe("an address that names a page", () => {
  it("is kept, with the saved session and setup left alone", async () => {
    const { opened, connect } = start("/settings/appearance?keep=1", {
      snapshot: sessionDefaults(false),
      prepare: () => saveSession("agent:work:dashboard:notes"),
    });
    await connect();
    await vi.waitFor(() => expect(opened).toEqual(["/settings/appearance?keep=1"]));
    expect(address()).toBe("/settings/appearance?keep=1");
  });

  it("opens a released session link at its present address", async () => {
    const { opened, connect } = start("/chat?session=agent%3Awork%3Adashboard%3Anotes");
    await connect();
    await vi.waitFor(() => expect(opened).toEqual(["/chat/work/dashboard/notes"]));
  });

  it("opens a focus document at once", async () => {
    const { opened } = start("/focus/terminal");
    await vi.waitFor(() => expect(opened).toEqual(["/focus/terminal"]));
  });
});

describe("a plugin that asks for the landing", () => {
  const page = (signal = new AbortController().signal) =>
    ({ route: "plugin", pathname: "/plugin", search: "?plugin=demo&id=home", signal }) as const;

  it("gets it, and gives the session back when it leaves", async () => {
    const { connect, context, offer } = startWithOffer("/");
    await connect();
    const plugin = new AbortController();
    await offer?.(page(plugin.signal));
    await vi.waitFor(() => expect(context.router.getState().matches[0]?.routeId).toBe("plugin"));
    plugin.abort();
    await vi.waitFor(() => expect(address()).toBe("/chat/work/dashboard/notes"));
  });

  it("does not get it after another navigation", async () => {
    const { connect, context, offer } = startWithOffer("/");
    await connect();
    await context.navigateAndWait("cron");
    expect(offer).toBeDefined();
    await offer?.(page());
    expect(address()).toBe("/automations");
  });

  it("is not asked at an address that names a page", () => {
    expect(startWithOffer("/automations").offer).toBeUndefined();
  });

  function startWithOffer(url: string) {
    const app = start(url, {
      snapshot: sessionDefaults(true),
      prepare: () => saveSession("agent:work:dashboard:notes"),
    });
    // Plugin pages cannot be hosted yet, so nothing calls this callback of the plugin runtime.
    const offer: ((page: PluginLanding) => Promise<void>) | undefined = Reflect.get(
      app.context.plugins,
      "offerLanding",
    );
    return { ...app, offer };
  }
});

describe("the welcome of a new member", () => {
  const member = {
    "openclawId.status": () => ({
      status: { state: "on" },
      link: { hostname: "gateway.example" },
      connection: {
        kind: "member",
        accountId: "account-1",
        email: "member@example.com",
        displayName: null,
      },
    }),
    "users.prefs.get": () => ({ status: "ok", entries: {} }),
    "users.self": () => ({ profile: { id: "profile-1", displayName: "Member", emails: [] } }),
  };

  it.each([
    ["/", "/new"],
    ["/automations", "/automations"],
  ])("opens a new session from the landing only: %s", async (url, expected) => {
    const { connect, runtime, socket } = start(url, {
      snapshot: sessionDefaults(true),
      prepare: () => saveSession("agent:work:dashboard:notes"),
      handlers: member,
    });
    vi.stubGlobal("fetch", async () => Response.json({ basePath: "", openclawIdEnabled: true }));
    await connect();
    await vi.waitFor(() => expect(runtime.config.current.openclawIdEnabled).toBe(true));
    await vi.waitFor(() => expect(socket.calls("users.prefs.get").length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(address()).toBe(expected));
  });
});

it("opens nothing once the application ended", async () => {
  const { opened } = start("/", { prepare: () => saveSession("agent:work:dashboard:notes") });
  TestBed.resetTestingModule();
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(opened).toEqual([]);
});
