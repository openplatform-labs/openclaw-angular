import { registerChatPane } from "@ui/pages/chat/chat-pane-elements.ts";
import type { MountedShell } from "../../shell/root/shell-registration.service";
import { connectFavicon, preloadPagesOnIntent, type FaviconRuntime } from "./shell-idle";
import { startApp } from "./testing/startup-app";

type Context = Parameters<typeof preloadPagesOnIntent>[1];

function shellWith(html: string): MountedShell {
  const element = document.createElement("div");
  element.innerHTML = html;
  document.body.append(element);
  onTestFinished(() => element.remove());
  return {
    element,
    routeOutlet: { presentationSettled: true } as MountedShell["routeOutlet"],
  };
}

describe("loading a page ahead", () => {
  function setup(open = "about") {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const shell = shellWith(`
      <a class="nav-item" href="/usage"><span>Usage</span></a>
      <a class="settings-sidebar__item" href="/settings/about" aria-current="page">About</a>
      <a class="nav-item" aria-disabled="true" href="/cron">Automations</a>
      <a class="other" href="/usage">Usage</a>
      <a class="other new" href="/new">New session</a>
    `);
    const state = {
      status: "success",
      matches: [{ routeId: open }],
      pendingMatches: [] as unknown[],
    };
    const gateway = { snapshot: { phase: "connected" } };
    const preload = vi.fn(async () => undefined);
    const context = { router: { getState: () => state }, gateway, basePath: "", preload };
    // The two stores have many more members, and only these are read.
    const stop = preloadPagesOnIntent(shell, context as unknown as Context);
    onTestFinished(stop);
    const send = (selector: string, type: string, init: PointerEventInit = {}) =>
      shell.element
        .querySelector(selector)!
        .dispatchEvent(new PointerEvent(type, { bubbles: true, ...init }));
    return { shell, state, gateway, preload, stop, send };
  }

  it("starts when the pointer rests on a link of the navigation", () => {
    const { send, preload } = setup();
    send(".nav-item span", "pointerover");
    vi.advanceTimersByTime(49);
    expect(preload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(preload).toHaveBeenCalledExactlyOnceWith("usage");
    send(".new", "pointerover");
    vi.advanceTimersByTime(50);
    expect(preload).toHaveBeenLastCalledWith("new-session");
  });

  it("does not start when the pointer only passes, or for a link that opens nothing new", () => {
    const { shell, send, preload } = setup();
    send(".nav-item", "pointerover");
    send(".nav-item", "pointerout", { relatedTarget: shell.element });
    for (const link of [".settings-sidebar__item", "[aria-disabled]", ".other"]) {
      send(link, "pointerover");
    }
    vi.runAllTimers();
    expect(preload).not.toHaveBeenCalled();
  });

  it("stays on when the pointer moves inside of the link, and touching starts at once", () => {
    const { shell, send, preload } = setup();
    send(".nav-item", "pointerover");
    send(".nav-item", "pointerout", { relatedTarget: shell.element.querySelector("span") });
    vi.advanceTimersByTime(50);
    expect(preload).toHaveBeenCalledOnce();
    send(".new", "touchstart");
    expect(preload).toHaveBeenCalledTimes(2);
  });

  it("waits until the open page needs nothing more", () => {
    const { state, gateway, send, preload } = setup();
    const attempt = () => {
      send(".new", "touchstart");
      const { length } = preload.mock.calls;
      preload.mockClear();
      return length;
    };
    gateway.snapshot.phase = "connecting";
    expect(attempt()).toBe(0);
    gateway.snapshot.phase = "connected";
    state.pendingMatches.push({});
    expect(attempt()).toBe(0);
    state.pendingMatches.length = 0;
    vi.spyOn(navigator, "onLine", "get").mockReturnValueOnce(false);
    expect(attempt()).toBe(0);
    expect(attempt()).toBe(1);
  });

  it("waits for the messages of an open chat", () => {
    const { shell, send, preload } = setup("chat");
    send(".new", "touchstart");
    expect(preload).not.toHaveBeenCalled();
    const pane = Object.assign(document.createElement("div"), {
      runActivity: null,
      presented: true,
      visuallyPresented: true,
      conversationPresented: true,
      transcriptReady: false,
      transcriptLoading: false,
      composerReady: true,
    });
    shell.element.append(pane);
    onTestFinished(registerChatPane(pane));
    send(".new", "touchstart");
    expect(preload).not.toHaveBeenCalled();
    pane.transcriptReady = true;
    send(".new", "touchstart");
    expect(preload).toHaveBeenCalledOnce();
  });

  it("ends with the shell", () => {
    const { send, preload, stop } = setup();
    send(".nav-item", "pointerover");
    stop();
    send(".new", "pointerover");
    vi.runAllTimers();
    expect(preload).not.toHaveBeenCalled();
  });
});

describe("the tab icon", () => {
  function setup() {
    const { context } = startApp("/usage");
    const stop = vi.fn();
    const connectControlUiFavicon = vi.fn<FaviconRuntime["connectControlUiFavicon"]>(() => stop);
    const load = vi.fn(async () => ({ connectControlUiFavicon }));
    return { context, stop, connectControlUiFavicon, load };
  }

  it("shows the state of the panes in this shell, from its first moment on", async () => {
    const { context, connectControlUiFavicon, load, stop } = setup();
    const shell = shellWith("");
    const before = Date.now();
    const disconnect = connectFavicon(shell, context, load);
    expect(load).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(connectControlUiFavicon).toHaveBeenCalledOnce(), 4000);
    const [element, given, readPanes, startedAt] = connectControlUiFavicon.mock.calls[0]!;
    expect(element).toBe(shell.element);
    expect(given).toBe(context);
    expect(startedAt).toBeGreaterThanOrEqual(before);
    const pane = Object.assign(document.createElement("div"), { runActivity: null });
    onTestFinished(registerChatPane(pane));
    expect(readPanes()).toEqual([]);
    shell.element.append(pane);
    expect(readPanes()).toEqual([pane]);
    disconnect();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("does not start for a shell that has gone", async () => {
    const { context, connectControlUiFavicon, load } = setup();
    connectFavicon(shellWith(""), context, load)();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(connectControlUiFavicon).not.toHaveBeenCalled();
  });
});
