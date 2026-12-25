import { TestBed } from "@angular/core/testing";
import type { SessionDiscussionInfo } from "@openclaw/gateway-protocol";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { flush, waitFor } from "../../tools/cards/testing/settle";
import {
  type SessionDiscussionListener,
  type SessionDiscussionLoader,
  SessionDiscussionPanel,
} from "./session-discussion-panel";

// Port of ui/src/pages/chat/components/session-discussion-panel{,.open-flow}.test.ts. Its test that
// moves the element within one turn has no counterpart: Angular does not end a component for that.

prepareJsdomForCarbon();

afterEach(() => {
  delete document.documentElement.dataset["themeMode"];
  vi.restoreAllMocks();
});

const UNAVAILABLE = "OpenClaw can’t show this discussion here.";
const SKELETON = "app-panel-loading-skeleton";

function mount(inputs: {
  loadInfo?: SessionDiscussionLoader;
  openDiscussion?: SessionDiscussionLoader;
  onStateChange?: SessionDiscussionListener;
  canOpen?: boolean;
  presentation?: "desktop" | "mobile";
}) {
  const fixture = TestBed.createComponent(SessionDiscussionPanel);
  const panel: HTMLElement = fixture.nativeElement;
  const set = (values: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(values)) {
      fixture.componentRef.setInput(name, value);
    }
  };
  set({ sessionKey: "agent:main:first", ...inputs });
  document.body.append(panel);
  onTestFinished(() => {
    fixture.destroy();
    panel.remove();
  });
  flush();
  return {
    panel,
    set,
    frame: () => panel.querySelector("iframe"),
    notice: () => panel.querySelector("app-panel-empty-state")?.textContent ?? "",
    skeleton: () => panel.querySelector(SKELETON),
  };
}

const open = (embedUrl: string, openUrl?: string): SessionDiscussionInfo => ({
  state: "open",
  embedUrl,
  ...(openUrl === undefined ? {} : { openUrl }),
});

describe("the address of a discussion", () => {
  it("keeps a signed address as it is", async () => {
    const url =
      "https://discussion.example/embed/channel/a/b?signature=abc%2B123&expires=1785200000#thread";
    const { frame } = mount({ loadInfo: async () => open(url) });
    await waitFor(() => expect(frame()?.src).toBe(url));
    expect(frame()?.getAttribute("sandbox")).toBe(
      "allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts",
    );
  });

  it("tells a page that asks for it the colours of the UI", async () => {
    document.documentElement.dataset["themeMode"] = "light";
    const url = "https://clack.example.com/embed/channel/T1/C1?openclawHostTheme=1";
    const { frame } = mount({ loadInfo: async () => open(url) });
    await waitFor(() => expect(frame()).not.toBeNull());
    const { searchParams } = new URL(frame()?.src ?? "");
    expect(searchParams.get("theme")).toBe("light");
    expect(searchParams.get("hostOrigin")).toBe(window.location.origin);
  });

  it("does not frame a page of this origin, but links to its address", async () => {
    const openUrl = "https://discussion.example/thread";
    const { frame, notice, panel } = mount({
      loadInfo: async () => open(new URL("/embed/thread", window.location.origin).href, openUrl),
      presentation: "desktop",
    });
    await waitFor(() => expect(notice()).toContain(UNAVAILABLE));
    expect(frame()).toBeNull();
    const link = panel.querySelector("a");
    expect(link?.textContent).toContain("Open discussion in a new tab");
    expect(link?.href).toBe(openUrl);
    expect(link?.target).toBe("_blank");
    expect(link?.rel).toBe("noopener");
  });

  it("draws no address that is not a web page", async () => {
    const { frame, notice, panel } = mount({
      loadInfo: async () => open("javascript:alert(1)", "data:text/html,unsafe"),
    });
    await waitFor(() => expect(notice()).toContain(UNAVAILABLE));
    expect(frame()).toBeNull();
    expect(panel.querySelector("a")).toBeNull();
  });
});

describe("opening a discussion", () => {
  it("shows nothing without a discussion to load", () => {
    expect(mount({}).panel.querySelector(SKELETON)).toBeNull();
  });

  it("says so when there is still none after it opened one", async () => {
    const available: SessionDiscussionInfo = { state: "available" };
    const openDiscussion = vi.fn(async () => available);
    const { notice, panel } = mount({ loadInfo: async () => available, openDiscussion });
    await waitFor(() => expect(notice()).toContain(UNAVAILABLE));
    expect(openDiscussion).toHaveBeenCalledTimes(1);
    expect(panel.querySelector("a, button, iframe")).toBeNull();
  });

  it("opens one as soon as the connection may write", async () => {
    const openDiscussion = vi.fn(async () => open("https://clack.example.com/embed/channel/T1/C1"));
    const { frame, notice, panel, set } = mount({
      loadInfo: async () => ({ state: "available" }),
      openDiscussion,
      canOpen: false,
      presentation: "desktop",
    });
    await waitFor(() => expect(notice()).toContain("Operator write access is required"));
    expect(openDiscussion).not.toHaveBeenCalled();
    expect(panel.querySelector("button")).toBeNull();
    set({ canOpen: true });
    await waitFor(() => expect(frame()).not.toBeNull());
    expect(openDiscussion).toHaveBeenCalledTimes(1);
  });

  it("does not open one when its owner takes the right away meanwhile", async () => {
    const openDiscussion = vi.fn<SessionDiscussionLoader>();
    const { notice, set } = mount({
      loadInfo: async () => ({ state: "available" }),
      openDiscussion,
      onStateChange: () => set({ canOpen: false }),
    });
    await waitFor(() => expect(notice()).toContain("Operator write access is required"));
    expect(openDiscussion).not.toHaveBeenCalled();
  });

  it("keeps the frame and tells it new colours", async () => {
    const loadInfo = vi.fn(async () => open("https://discussion.example/retained"));
    const { frame } = mount({ loadInfo });
    await waitFor(() => expect(frame()?.contentWindow).toBeTruthy());
    const shown = frame();
    const target = shown?.contentWindow;
    if (!target) {
      throw new Error("The frame has no window.");
    }
    const postMessage = vi.spyOn(target, "postMessage");
    document.documentElement.dataset["themeMode"] = "light";
    await waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "openclaw:widget-theme", mode: "light" }),
        "https://discussion.example",
      ),
    );
    expect(frame()).toBe(shown);
    expect(loadInfo).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    "reads again over another connection, after a failure: %s",
    async (failed) => {
      const loadInfo = vi
        .fn<SessionDiscussionLoader>()
        .mockImplementationOnce(async () => {
          if (failed) {
            throw new Error("Discussion provider unavailable");
          }
          return open("https://old.example/embed/thread");
        })
        .mockResolvedValueOnce(open("https://new.example/embed/thread"));
      const { frame, panel, set } = mount({ loadInfo });
      const error = () => panel.querySelector("app-inline-alert")?.textContent;
      await waitFor(() =>
        failed
          ? expect(error()).toContain("Discussion provider unavailable")
          : expect(frame()?.src).toBe("https://old.example/embed/thread"),
      );
      set({ sourceGeneration: 1 });
      await waitFor(() => expect(frame()?.src).toBe("https://new.example/embed/thread"));
      expect(error()).toBeUndefined();
      expect(loadInfo).toHaveBeenCalledTimes(2);
    },
  );

  it.each(["read", "open"])("drops an answer to a %s for another session", async (phase) => {
    const pending = Promise.withResolvers<SessionDiscussionInfo>();
    const loadInfo = vi
      .fn<SessionDiscussionLoader>()
      .mockImplementationOnce(() =>
        phase === "read" ? pending.promise : Promise.resolve({ state: "available" }),
      )
      .mockResolvedValueOnce({ state: "none" });
    const openDiscussion = vi.fn(() => pending.promise);
    const onStateChange = vi.fn<SessionDiscussionListener>();
    const { panel, set, skeleton } = mount({ loadInfo, openDiscussion, onStateChange });
    await waitFor(() =>
      expect(phase === "open" ? openDiscussion : loadInfo).toHaveBeenCalledTimes(1),
    );
    await waitFor(() =>
      expect(skeleton()?.getAttribute("aria-label")).toBe(
        phase === "open" ? "Opening discussion…" : "Loading discussion…",
      ),
    );
    set({ sessionKey: "agent:main:second" });
    await waitFor(() => {
      expect(loadInfo).toHaveBeenNthCalledWith(2, "agent:main:second");
      expect(onStateChange).toHaveBeenLastCalledWith("agent:main:second", "none", null);
    });
    pending.resolve(
      phase === "read" ? { state: "available" } : open("https://discussion.example/stale"),
    );
    await pending.promise;
    await Promise.resolve();
    flush();
    expect(openDiscussion).toHaveBeenCalledTimes(phase === "open" ? 1 : 0);
    expect(panel.querySelector("button, iframe")).toBeNull();
    expect(skeleton()).toBeNull();
  });
});
