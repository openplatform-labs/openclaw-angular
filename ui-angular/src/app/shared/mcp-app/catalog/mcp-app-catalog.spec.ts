import { TestBed } from "@angular/core/testing";
import type { McpAppDiscoverResult } from "@openclaw-src/shared/mcp-app-extensions.js";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { createConnectionBootstrapCoordinator } from "@ui/app/connection-bootstrap.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { MCP_APP_OPEN_EVENT, type McpAppOpenDetail } from "@ui/components/mcp-app-launch.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createMcpAppContext } from "../testing/mcp-app-context";
import { createMcpAppCatalog, type McpAppCatalogStore } from "./create-mcp-app-catalog";
import { McpAppCatalog } from "./mcp-app-catalog";

const LOADING = "Loading plugin apps…";
const parts: McpAppDiscoverResult["servers"][number] = {
  serverName: "parts",
  label: "Parts plugin",
  entrypoints: [
    {
      title: "Parts tray",
      toolName: "tray",
      resourceUri: "ui://parts/tray",
      entrypoint: { type: "thread" },
    },
    {
      title: "Library",
      toolName: "library",
      resourceUri: "ui://parts/library",
      entrypoint: { type: "global" },
    },
  ],
};
const result: McpAppDiscoverResult = { servers: [parts] };

beforeEach(() => document.body.replaceChildren());
afterEach(() => vi.unstubAllGlobals());

type Inputs = Partial<
  Record<
    "sessionKey" | "agentId" | "surface" | "filePath" | "open" | "bindResourceCatalog",
    unknown
  >
>;
type Sessions = Partial<Record<"describe" | "createResult", unknown>>;

function mount(context: ApplicationContext, inputs: Inputs = {}) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  return attach(inputs);
}

function attach(inputs: Inputs) {
  const fixture = TestBed.createComponent(McpAppCatalog);
  document.body.append(fixture.nativeElement);
  const update = async (next: Inputs) => {
    Object.entries(next).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    await fixture.whenStable();
  };
  Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
  const element = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    element,
    update,
    alert: () => element.querySelector('[role="alert"]'),
    entries: () => [
      ...element.querySelectorAll<HTMLButtonElement>(
        ".mcp-app-catalog__entry > button:first-child, .nav-item",
      ),
    ],
    button: (text: string) =>
      [...element.querySelectorAll("button")].find((item) => item.textContent?.includes(text))!,
  };
}

function setup(request: GatewayRequestHandler, inputs: Inputs = {}, sessions: Sessions = {}) {
  const application = createMcpAppContext(request);
  Object.assign(application.context.sessions, sessions);
  const navigate = vi.fn();
  Object.assign(application.context, { navigate });
  return {
    ...application,
    navigate,
    ...mount(application.context, { sessionKey: "agent:main:one", ...inputs }),
  };
}

describe("McpAppCatalog", () => {
  it.each(["picker", "menu", "closed"] as const)(
    "lets a reconnect load the conversation first, unless the apps are in use (%s)",
    async (state) => {
      const request = vi.fn(async () => result);
      const { element, update, patch, client, hello, fixture } = setup(request, {
        surface: "thread",
      });
      await vi.waitFor(() => expect(element.querySelector("button")).not.toBeNull());
      const toggle = element.querySelector("button")!;
      if (state === "picker") {
        toggle.click();
        await fixture.whenStable();
      } else if (state === "menu") {
        await update({ open: true });
      }
      patch({ phase: "reconnecting", hello: null });
      await fixture.whenStable();
      const bootstrap = createConnectionBootstrapCoordinator();
      onTestFinished(() => bootstrap.reset());
      bootstrap.setForegroundRoute("agent:main:one");
      bootstrap.setForegroundPane(element, {
        client,
        sessionKey: "agent:main:one",
        ready: true,
        replyRunId: () => "pending",
      });
      bootstrap.prioritizeReconnect(client);
      patch({ phase: "connected", hello });
      await fixture.whenStable();
      if (state === "closed") {
        expect(request).toHaveBeenCalledOnce();
        toggle.click();
        await fixture.whenStable();
      }
      expect(toggle.getAttribute("aria-expanded")).toBe(state === "menu" ? "false" : "true");
      expect(request).toHaveBeenCalledTimes(2);
      bootstrap.setForegroundRoute(null);
      await fixture.whenStable();
      expect(request).toHaveBeenCalledTimes(2);
    },
  );

  it("creates the session of the page, reports when it cannot, and tries again", async () => {
    const prepared = createDeferred<null>();
    const createResult = vi
      .fn()
      .mockReturnValueOnce(prepared.promise)
      .mockResolvedValueOnce({ key: "agent:main:one" });
    const request = vi.fn(async () => result);
    const { element, alert } = setup(
      request,
      {},
      { describe: async () => ({ session: null }), createResult },
    );
    await vi.waitFor(() => {
      expect(createResult).toHaveBeenCalledOnce();
      expect(element.querySelector('[role="status"]')?.textContent).toBe(LOADING);
    });
    prepared.resolve(null);
    await vi.waitFor(() =>
      expect(alert()?.textContent).toBe("OpenClaw couldn’t get a session ready for this app."),
    );
    expect(request).not.toHaveBeenCalled();
    const retry = element.querySelector<HTMLButtonElement>('[role="alert"] + button')!;
    expect(retry.textContent?.trim()).toBe("Try again");
    retry.click();
    await vi.waitFor(() => expect(element.textContent).toContain("Library"));
    expect(createResult).toHaveBeenCalledTimes(2);
    expect(createResult).toHaveBeenLastCalledWith(
      { key: "agent:main:one", agentId: "main" },
      { reconciliation: "background", signal: expect.any(AbortSignal) },
    );
    expect(request).toHaveBeenCalledExactlyOnceWith("mcp.app.discover", {
      sessionKey: "agent:main:one",
      agentId: "main",
    });
  });

  it.each([
    { change: "closed", stops: true },
    { change: "session changed", stops: true },
    { change: "ignored agent", stops: false },
  ])("stops creating a session that nobody waits for ($change)", async ({ change, stops }) => {
    const created = createDeferred<{ key: string }>();
    let signal: AbortSignal | undefined;
    const createResult = vi.fn((_target: unknown, options: { signal: AbortSignal }) => {
      signal ??= options.signal;
      return created.promise;
    });
    const request = vi.fn(async () => result);
    const { element, fixture, update } = setup(
      request,
      {},
      { describe: async () => ({ session: null }), createResult },
    );
    await vi.waitFor(() => expect(createResult).toHaveBeenCalledOnce());
    if (change === "closed") {
      fixture.destroy();
    } else {
      await update(
        change === "session changed" ? { sessionKey: "agent:main:two" } : { agentId: "other" },
      );
    }
    expect(signal!.aborted).toBe(stops);
    created.resolve({ key: "agent:main:one" });
    if (change === "closed") {
      await new Promise((resolve) => setTimeout(resolve));
      expect(request).not.toHaveBeenCalled();
    } else {
      await vi.waitFor(() => expect(element.textContent).toContain("Library"));
      expect(request).toHaveBeenCalledOnce();
    }
  });

  it("says that there are no apps here, although the conversation has some", async () => {
    const [tray] = parts.entrypoints;
    const request = vi.fn(async () => ({ servers: [{ ...parts, entrypoints: [tray] }] }));
    const { element, entries, update } = setup(request);
    await vi.waitFor(() => expect(element.textContent).toContain("No apps to open here."));
    expect(entries()).toHaveLength(0);
    await update({ surface: "thread" });
    expect(element.getAttribute("surface")).toBe("thread");
    element.querySelector("button")!.click();
    await vi.waitFor(() => expect(element.textContent).toContain("Parts tray"));
    expect(element.textContent).not.toContain("No apps to open here.");
  });

  it("asks for the agent of the session, not for the selected one", async () => {
    const request = vi.fn(async () => ({ servers: [] }));
    const { alert } = setup(request, { sessionKey: "agent:main:main", agentId: "claude" });
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(request).toHaveBeenCalledWith("mcp.app.discover", {
      sessionKey: "agent:main:main",
      agentId: "main",
    });
    expect(alert()).toBeNull();
  });

  it("keeps the apps while it reconnects, and drops those of another gateway", async () => {
    const refreshed = createDeferred<McpAppDiscoverResult>();
    const request = vi.fn().mockResolvedValueOnce(result).mockReturnValue(refreshed.promise);
    const { element, entries, patch, hello, fixture } = setup(request, { surface: "thread" });
    await vi.waitFor(() => expect(element.querySelector("button")).not.toBeNull());
    element.querySelector("button")!.click();
    await vi.waitFor(() => expect(entries()).toHaveLength(1));
    const [entry] = entries();
    patch({ phase: "reconnecting", hello: null });
    await fixture.whenStable();
    expect(entries()).toEqual([entry]);
    expect(entry!.disabled).toBe(true);
    patch({ phase: "connected", hello });
    await fixture.whenStable();
    expect(entries()).toEqual([entry]);
    expect(entry!.disabled).toBe(false);
    expect(request).toHaveBeenCalledTimes(2);
    refreshed.resolve(result);
    await fixture.whenStable();
    patch({ client: createTestGatewayClient(() => new Promise(() => undefined)) });
    await fixture.whenStable();
    expect(element.textContent).not.toContain("Parts tray");
  });

  it("creates the session again when it was deleted while the gateway was away", async () => {
    let exists = true;
    const request = vi.fn(async () => result);
    const describeSession = vi.fn(async () => ({ session: exists ? { key: "x" } : null }));
    const createResult = vi.fn(async () => ({ key: "agent:main:one" }));
    const { element, patch, hello, fixture, alert } = setup(
      request,
      {},
      { describe: describeSession, createResult },
    );
    await vi.waitFor(() => expect(element.textContent).toContain("Library"));
    expect(createResult).not.toHaveBeenCalled();
    patch({ phase: "reconnecting", hello: null });
    await fixture.whenStable();
    exists = false;
    patch({ phase: "connected", hello });
    await vi.waitFor(() => {
      expect(describeSession).toHaveBeenCalledTimes(2);
      expect(createResult).toHaveBeenCalledOnce();
      expect(request).toHaveBeenCalledTimes(2);
    });
    expect(element.textContent).toContain("Library");
    expect(alert()).toBeNull();
  });

  it("shares one request, and keeps the buttons and the focus when the apps change", async () => {
    const answers = Array.from({ length: 4 }, () => createDeferred<McpAppDiscoverResult>());
    const request = vi.fn(() => answers[request.mock.calls.length - 1]!.promise);
    const sidebar = setup(request, { surface: "sidebar" });
    const thread = attach({ surface: "thread", sessionKey: "agent:main:one" });
    document.body.append(sidebar.element); // TestBed removes the page of an earlier fixture.
    const discover = () => sidebar.event("config.changed");
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    discover();
    expect(request).toHaveBeenCalledOnce();

    const server = {
      ...parts,
      entrypoints: parts.entrypoints.flatMap((entry) => [
        entry,
        { ...entry, title: `${entry.title} alternate`, resourceUri: `${entry.resourceUri}-2` },
      ]),
    };
    answers[0]!.resolve({ servers: [server] });
    await vi.waitFor(() => expect(sidebar.entries()).toHaveLength(2));
    await vi.waitFor(() => expect(thread.element.querySelector("button")).not.toBeNull());
    thread.element.querySelector("button")!.click();
    await vi.waitFor(() => expect(thread.entries()).toHaveLength(2));
    const sidebarEntry = sidebar.entries()[1]!;
    const threadEntry = thread.entries()[1]!;
    sidebarEntry.focus();
    discover();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    const entrypoints = server.entrypoints.map((entry) => ({
      ...entry,
      title: `Updated ${entry.title}`,
    }));
    answers[1]!.resolve({ servers: [{ ...server, label: "Updated plugin", entrypoints }] });
    await vi.waitFor(() =>
      expect(sidebarEntry.textContent!.trim()).toBe("Updated Library alternate"),
    );
    expect(sidebarEntry.title).toBe("Updated plugin");
    expect(threadEntry.textContent).toContain("Updated Parts tray alternate");

    discover();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    answers[2]!.reject(new Error("Discovery refresh unavailable"));
    await vi.waitFor(() =>
      expect(thread.alert()?.textContent).toBe("Discovery refresh unavailable"),
    );
    thread.element.querySelector<HTMLButtonElement>('[role="alert"] + button')!.click();
    await vi.waitFor(() => {
      expect(request).toHaveBeenCalledTimes(4);
      expect(thread.element.querySelector('[role="status"]')?.textContent).toBe(LOADING);
    });
    answers[3]!.resolve({ servers: [server] });
    await vi.waitFor(() => expect(threadEntry.textContent).toContain("Parts tray alternate"));
    expect(sidebar.entries()[1]).toBe(sidebarEntry);
    expect(thread.entries()[1]).toBe(threadEntry);
    expect(document.activeElement).toBe(sidebarEntry);
  });

  it("opens an app of the conversation in the pane around it, and says when there is none", async () => {
    const request = vi.fn(async () => result);
    const { element, button, alert, client, fixture } = setup(request, { surface: "thread" });
    await vi.waitFor(() => expect(element.querySelector("button")).not.toBeNull());
    element.querySelector("button")!.click();
    await vi.waitFor(() => expect(button("Parts tray")).toBeDefined());
    button("Parts tray").click();
    await vi.waitFor(() =>
      expect(alert()?.textContent).toBe("There was no place to display this app."),
    );
    const opened = vi.fn((event: Event) => event.preventDefault());
    element.addEventListener(MCP_APP_OPEN_EVENT, opened);
    button("Parts tray").click();
    await fixture.whenStable();
    expect(alert()).toBeNull();
    const event = opened.mock.calls[0]![0] as CustomEvent<McpAppOpenDetail>;
    expect(event.target).toBe(element);
    expect(event.detail).toEqual({
      sessionKey: "agent:main:one",
      agentId: "main",
      owner: client,
      serverName: "parts",
      entrypoint: parts.entrypoints[0],
      settings: false,
      quickAction: false,
    });
    expect(element.querySelector("button")!.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the apps of the page at their address, with settings and the quick action", async () => {
    const target = { type: "tool" as const, name: "scan" };
    const quickAction = { title: "Scan a part", icons: [{ src: "x" }], target };
    const servers = [
      {
        ...parts,
        settings: { readTool: "read-settings", updateTool: "write-settings" },
        entrypoints: [
          { ...parts.entrypoints[1]!, entrypoint: { type: "global" as const, quickAction } },
        ],
      },
      {
        serverName: "bare",
        label: "Bare plugin",
        entrypoints: [],
        settings: { readTool: "bare-settings", updateTool: "bare-update" },
      },
    ];
    const { element, button, navigate } = setup(vi.fn(async () => ({ servers })));
    await vi.waitFor(() => expect(button("Library")).toBeDefined());
    const search = (index: number) => {
      const [page, options] = navigate.mock.calls[index]!;
      expect(page).toBe("apps");
      return Object.fromEntries(new URLSearchParams(options.search));
    };
    button("Library").click();
    expect(search(0)).toMatchObject({ server: "parts", tool: "library" });
    button("Scan a part").click();
    expect(search(1)).toMatchObject({ tool: "library", quickAction: "1" });
    element.querySelector<HTMLButtonElement>('[aria-label="App settings: Library"]')!.click();
    expect(search(2)).toMatchObject({ tool: "library", settings: "1" });
    button("Bare plugin · App settings").click();
    expect(search(3)).toMatchObject({ server: "bare", tool: "bare-settings", settings: "1" });
    button("Configure MCP servers").click();
    expect(navigate).toHaveBeenLastCalledWith("mcp");
  });

  it("offers the apps that can open a file, whatever the case of its name", async () => {
    const step = {
      title: "Viewer",
      toolName: "view",
      resourceUri: "ui://parts/view",
      entrypoint: { type: "file" as const, extensions: [".STEP"] },
    };
    const servers = [{ ...parts, entrypoints: [...parts.entrypoints, step] }];
    const { element, button, update } = setup(
      vi.fn(async () => ({ servers })),
      {
        surface: "file",
        filePath: "/models/bolt.txt",
      },
    );
    await vi.waitFor(async () => {
      await update({ filePath: "/models/bolt.txt" });
      expect(element.querySelector("button")).toBeNull();
    });
    await update({ filePath: "/models/Bolt.step" });
    await vi.waitFor(() => expect(button("Open with app")).toBeDefined());
    const opened = vi.fn((event: Event) => event.preventDefault());
    element.addEventListener(MCP_APP_OPEN_EVENT, opened);
    button("Open with app").click();
    await vi.waitFor(() => expect(button("Viewer")).toBeDefined());
    button("Viewer").click();
    expect(opened.mock.calls[0]![0]).toMatchObject({ detail: { filePath: "/models/Bolt.step" } });
  });

  it.each(["unchanged", "session changed", "ignored agent"] as const)(
    "sets an app up once, without crypto.randomUUID, then opens its session (%s)",
    async (target) => {
      vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
      const onboarding = createDeferred<object>();
      const discovery = { servers: [], onboarding: [{ pluginId: "parts", title: "Parts plugin" }] };
      const request = vi.fn((method: string) =>
        method === "mcp.app.onboard" ? onboarding.promise : discovery,
      );
      const { button, update, navigate, alert } = setup(request);
      await vi.waitFor(() => expect(button("Parts plugin")).toBeDefined());
      button("Parts plugin").click();
      button("Parts plugin").click();
      await vi.waitFor(() => expect(button("Parts plugin").disabled).toBe(true));
      const onboarded = request.mock.calls.filter(([method]) => method === "mcp.app.onboard");
      expect(onboarded).toEqual([
        [
          "mcp.app.onboard",
          {
            sessionKey: "agent:main:one",
            agentId: "main",
            pluginId: "parts",
            idempotencyKey: expect.stringMatching(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u),
          },
        ],
      ]);
      if (target !== "unchanged") {
        await update(
          target === "session changed" ? { sessionKey: "agent:main:two" } : { agentId: "other" },
        );
      }
      onboarding.resolve({});
      await vi.waitFor(() => expect(button("Parts plugin").disabled).toBe(false));
      if (target === "session changed") {
        expect(navigate).not.toHaveBeenCalled();
      } else {
        await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith("chat", expect.any(Object)));
      }
      expect(alert()).toBeNull();
    },
  );

  it("shows why an app could not be set up, until the session changes", async () => {
    const discovery = { servers: [], onboarding: [{ pluginId: "parts", title: "Parts plugin" }] };
    const { button, alert, update } = setup(
      vi.fn(async (method: string) => {
        if (method === "mcp.app.onboard") throw new Error("Onboarding unavailable");
        return discovery;
      }),
    );
    await vi.waitFor(() => expect(button("Parts plugin")).toBeDefined());
    button("Parts plugin").click();
    await vi.waitFor(() => expect(alert()?.textContent).toBe("Onboarding unavailable"));
    expect(button("Parts plugin").disabled).toBe(false);
    await update({ sessionKey: "agent:main:two" });
    expect(alert()).toBeNull();
  });

  it("drops the apps of a session that is not shown any more", async () => {
    const first = createDeferred<McpAppDiscoverResult>();
    const request = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue({ servers: [] });
    const { element, update, fixture } = setup(request, { surface: "sidebar" });
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    await update({ sessionKey: "agent:main:two" });
    first.resolve(result);
    await first.promise;
    await fixture.whenStable();
    expect(element.textContent).not.toContain("Library");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("hands its catalog to the plus menu for as long as it is there", async () => {
    let bound: McpAppCatalogStore | undefined;
    const bindResourceCatalog = (catalog: McpAppCatalogStore) => {
      bound = catalog;
      return () => (bound = undefined);
    };
    const { fixture } = setup(
      vi.fn(async () => result),
      { surface: "thread", bindResourceCatalog },
    );
    await vi.waitFor(() => expect(bound?.servers()).toEqual([parts]));
    expect(bound!.target()).toEqual({ sessionKey: "agent:main:one", agentId: "main" });
    fixture.destroy();
    expect(bound).toBeUndefined();
  });
});

describe("createMcpAppCatalog", () => {
  it.each([
    { scope: "operator.admin", allowed: true },
    { scope: "operator.write", allowed: true },
    { scope: "operator.read", allowed: false },
    { scope: "operator.sessions.read", allowed: false },
    { scope: "operator.sessions.write", allowed: false },
  ])("asks for apps only with a scope that may start them ($scope)", async ({ scope, allowed }) => {
    const request = vi.fn(async () => ({ servers: [] }));
    const { context } = createMcpAppContext(request, [scope]);
    const catalog = TestBed.runInInjectionContext(() =>
      createMcpAppCatalog(context, { target: () => ({ sessionKey: "agent:main:one" }) }),
    );
    await catalog.refresh();
    expect(catalog.available()).toBe(allowed);
    expect(catalog.visible()).toBe(allowed);
    expect(request).toHaveBeenCalledTimes(allowed ? 1 : 0);
  });

  it("asks again after it created a session while an earlier question was open", async () => {
    const previous = createDeferred<McpAppDiscoverResult>();
    const created = createDeferred<{ key: string }>();
    const request = vi.fn().mockReturnValueOnce(previous.promise).mockResolvedValue(result);
    const { context } = createMcpAppContext(request);
    Object.assign(context.sessions, {
      describe: async () => ({ session: null }),
      createResult: () => created.promise,
    });
    const target = () => ({ sessionKey: "agent:main:one" });
    const own = TestBed.runInInjectionContext(() => {
      createMcpAppCatalog(context, { target });
      return createMcpAppCatalog(context, { target, prepareSession: () => true });
    });
    TestBed.tick();
    expect(request).toHaveBeenCalledOnce();
    created.resolve({ key: "agent:main:one" });
    await vi.waitFor(() => expect(own.servers()).toEqual([parts]));
    expect(request).toHaveBeenCalledTimes(2);
    previous.reject(new Error("The requested session is unavailable"));
    await previous.promise.catch(() => undefined);
    await expect(own.request()!.promise).resolves.toBeUndefined();
    expect(own.servers()).toEqual([parts]);
  });
});
