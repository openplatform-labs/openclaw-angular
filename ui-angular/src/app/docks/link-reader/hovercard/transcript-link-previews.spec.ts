/**
 * Port of ui/src/components/link-reader-prefetch.test.tsx. The provider is the real one, whose
 * `prefetch` is observed: the original test replaces the module before it.
 */
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { linkReaderHovercardBootstrap } from "@ui/components/link-reader-hovercard-registration.ts";
import type { LinkReaderHovercardProvider } from "@ui/components/link-reader-hovercard.types.ts";
import type { LinkReaderTarget } from "@ui/components/link-reader-target.ts";
import { TEST_LINK_READER } from "@ui/test-helpers/link-reader.ts";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranscriptLinkPreviews } from "../registration";
import "../testing/page.setup";

class VisibilityObserver implements IntersectionObserver {
  static instances: VisibilityObserver[] = [];
  readonly root = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds = [];
  readonly targets = new Set<Element>();
  constructor(private readonly callback: IntersectionObserverCallback) {
    VisibilityObserver.instances.push(this);
  }
  observe(target: Element) {
    this.targets.add(target);
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  intersect(targets: Element[], isIntersecting = true) {
    this.callback(
      targets.map((target) => ({ target, isIntersecting }) as IntersectionObserverEntry),
      this,
    );
  }
}

const TAG = "openclaw-link-reader-hovercard-provider";
const href = (number: number) => `https://github.com/openclaw/openclaw/issues/${number}`;
const prefetch = vi.fn((_target: LinkReaderTarget, _signal: AbortSignal) => Promise.resolve());
const requested = () => prefetch.mock.calls.map(([target]) => target.href);
let provider: HTMLElement;
let root: HTMLElement;
let idleCallbacks: Map<number, IdleRequestCallback>;
let nextIdleHandle: number;
let previews: ReturnType<typeof createTranscriptLinkPreviews>;

function installReader<T extends HTMLElement>(element: T): T {
  const client = { request: () => new Promise(() => {}), connected: true };
  // SAFETY: the provider only asks whether the client is connected.
  return Object.assign(element, {
    readers: [TEST_LINK_READER],
    client: client as unknown as GatewayBrowserClient,
    prefetch,
  });
}

function linkTo(url = href(1)) {
  const link = document.createElement("a");
  link.href = url;
  return link;
}

/** As the transcript does after each rendering. */
function render(links = [href(1)], session = "first", presented = true, connected = true) {
  const shown = [...root.querySelectorAll("a")];
  links.forEach((url, index) => {
    const link = shown[index] ?? root.appendChild(linkTo(url));
    if (link.href !== url) {
      link.href = url;
    }
  });
  shown.slice(links.length).forEach((link) => link.remove());
  previews.update(root, session, presented, connected);
}

function flushIdleScans() {
  const callbacks = [...idleCallbacks.values()];
  idleCallbacks.clear();
  for (const callback of callbacks) {
    callback({ didTimeout: false, timeRemaining: () => 50 });
  }
}

async function scanIdle() {
  await vi.advanceTimersByTimeAsync(0);
  flushIdleScans();
}

async function show(...args: Parameters<typeof render>) {
  render(...args);
  await scanIdle();
  return [...root.querySelectorAll("a")];
}

const observer = () => VisibilityObserver.instances.at(-1)!;
async function warm(links: HTMLAnchorElement[], ms = 500) {
  observer().intersect(links);
  await vi.advanceTimersByTimeAsync(ms);
}

describe("previews of the links in a transcript", () => {
  beforeAll(() => linkReaderHovercardBootstrap.define());

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("IntersectionObserver", VisibilityObserver);
    idleCallbacks = new Map();
    nextIdleHandle = 0;
    vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) => {
      const handle = ++nextIdleHandle;
      idleCallbacks.set(handle, callback);
      return handle;
    });
    vi.stubGlobal("cancelIdleCallback", (handle: number) => idleCallbacks.delete(handle));
    VisibilityObserver.instances = [];
    prefetch.mockReset().mockResolvedValue(undefined);
    provider = installReader(document.createElement(TAG) as LinkReaderHovercardProvider);
    root = provider.appendChild(document.createElement("div"));
    document.body.append(provider);
    previews = createTranscriptLinkPreviews();
  });

  afterEach(() => {
    previews.disconnect();
    provider.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each(["session", "capabilities"])(
    "replaces unstarted discovery when the %s changes",
    async (changed) => {
      render();
      render();
      await vi.advanceTimersByTimeAsync(0);
      expect(VisibilityObserver.instances).toHaveLength(0);
      expect(prefetch).not.toHaveBeenCalled();
      const retiredHandle = [...idleCallbacks.keys()][0]!;
      if (changed === "session") {
        render([href(2)], "second");
      } else {
        provider.dispatchEvent(new Event("link-reader-capabilities-changed"));
      }
      expect(idleCallbacks.has(retiredHandle)).toBe(false);
      expect(idleCallbacks.size).toBe(1);
      flushIdleScans();
      await warm([...root.querySelectorAll("a")], 200);
      expect(requested()).toEqual([href(changed === "session" ? 2 : 1)]);
    },
  );

  it("defers discovery with a timer when idle callbacks are unavailable", async () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    render();
    await vi.advanceTimersByTimeAsync(0);
    expect(VisibilityObserver.instances).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(observer().targets.has(root.querySelector("a")!)).toBe(true);
  });

  it("rechecks link and ancestor exclusions when scanning existing anchors", async () => {
    const links = await show([href(1), href(2)]);
    links[0]!.download = "item";
    const excluded = document.createElement("div");
    excluded.className = "chat-source-card";
    excluded.append(links[1]!);
    root.append(excluded);
    await scanIdle();
    expect(observer().targets.size).toBe(0);
    links[0]!.removeAttribute("download");
    root.append(links[1]!);
    await scanIdle();
    expect([...observer().targets]).toEqual(links);
    await warm(links);
    expect(requested()).toEqual([href(1), href(2)]);
  });

  it("keeps claims scoped to the nearest provider and its current readers", async () => {
    const [outer] = await show();
    const inner = installReader(document.createElement(TAG));
    const link = linkTo(href(2));
    inner.append(link);
    root.append(inner);
    await scanIdle();
    expect(observer().targets.has(link)).toBe(true);
    Object.assign(inner, { readers: [] });
    provider.dispatchEvent(new Event("link-reader-capabilities-changed"));
    await scanIdle();
    expect([...observer().targets]).toEqual([outer]);
    Object.assign(inner, { readers: [TEST_LINK_READER] });
    provider.dispatchEvent(new Event("link-reader-capabilities-changed"));
    await scanIdle();
    expect(observer().targets.has(link)).toBe(true);
  });

  it.each(["session", "reconnect"])(
    "bounds background requests and resets the budget after %s",
    async (reset) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      prefetch.mockImplementationOnce(() => promise);
      const hrefs = [
        `${href(1)}#issuecomment-2`,
        ...Array.from({ length: 12 }, (_, index) => href(index + 1)),
      ];
      const links = await show(hrefs);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(prefetch).not.toHaveBeenCalled();
      await warm(links, 2_000);
      expect(prefetch).toHaveBeenCalledTimes(1);
      resolve();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(prefetch).toHaveBeenCalledTimes(8);
      expect(new Set(requested().map((url) => url.split("#")[0])).size).toBe(8);
      expect(observer().targets.size).toBe(0);
      await show([href(50)]);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(prefetch).toHaveBeenCalledTimes(8);

      if (reset === "reconnect") {
        await show(hrefs, "first", true, false);
        await vi.advanceTimersByTimeAsync(1_000);
        expect(prefetch).toHaveBeenCalledTimes(8);
      }
      const resumed = reset === "session" ? await show([href(50)], "second") : await show(hrefs);
      observer().intersect(resumed);
      await vi.advanceTimersByTimeAsync(reset === "session" ? 200 : 2_000);
      expect(prefetch).toHaveBeenCalledTimes(reset === "session" ? 9 : 16);
    },
  );

  it("drops links that leave the viewport or are removed before queued work starts", async () => {
    const links = await show([href(1), href(2)]);
    observer().intersect(links);
    observer().intersect([links[0]!], false);
    links[1]!.remove();
    await vi.advanceTimersByTimeAsync(500);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("discovers streamed links and recycled hrefs without another rendering", async () => {
    await show([]);
    const link = linkTo();
    const subtree = document.createElement("section");
    subtree.append(link);
    root.append(subtree);
    await scanIdle();
    expect(observer().targets.has(link)).toBe(true);
    await warm([link], 200);
    link.href = href(2);
    await scanIdle();
    await warm([link], 200);
    expect(prefetch).toHaveBeenCalledTimes(2);

    subtree.remove();
    await scanIdle();
    expect(observer().targets.has(link)).toBe(false);

    const shadowHost = document.createElement("div");
    const shadowLink = linkTo(href(3));
    shadowHost.attachShadow({ mode: "open" }).append(shadowLink);
    subtree.replaceChildren(shadowHost);
    root.append(subtree);
    await scanIdle();
    expect(observer().targets.has(shadowLink)).toBe(false);
  });

  it.each(
    ["pane", "document", "disconnect"].flatMap((hiddenBy) =>
      [false, true].map((started) => ({ hiddenBy, started })),
    ),
  )(
    "releases work when hidden by $hiddenBy (request started: $started)",
    async ({ hiddenBy, started }) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      prefetch.mockImplementationOnce(() => promise);
      render([href(1), href(2)]);
      expect(idleCallbacks.size).toBe(1);
      const links = [...root.querySelectorAll("a")];
      if (started) {
        await vi.advanceTimersByTimeAsync(0);
        flushIdleScans();
        observer().intersect(links);
        await vi.advanceTimersByTimeAsync(200);
      }
      const oldObserver = observer();
      if (hiddenBy === "pane") {
        render([href(1), href(2)], "first", false);
      } else if (hiddenBy === "document") {
        vi.spyOn(document, "hidden", "get").mockReturnValue(true);
        document.dispatchEvent(new Event("visibilitychange"));
      } else {
        previews.disconnect();
      }
      if (!started) {
        expect(idleCallbacks.size).toBe(0);
        flushIdleScans();
        expect(VisibilityObserver.instances).toHaveLength(0);
        return;
      }
      expect(prefetch.mock.calls[0]![1].aborted).toBe(true);
      expect(oldObserver.targets.size).toBe(0);
      oldObserver.intersect(links);
      resolve();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(prefetch).toHaveBeenCalledTimes(1);

      vi.restoreAllMocks();
      if (hiddenBy === "disconnect") {
        previews = createTranscriptLinkPreviews();
      }
      const resumed = await show([href(1)]);
      expect(observer()).not.toBe(oldObserver);
      observer().intersect(resumed);
      await vi.advanceTimersByTimeAsync(200);
      expect(requested()).toEqual([href(1), href(1)]);
    },
  );

  it("does not let a retired session drain the next session's queue", async () => {
    const old = Promise.withResolvers<void>();
    const next = Promise.withResolvers<void>();
    prefetch.mockImplementationOnce(() => old.promise).mockImplementationOnce(() => next.promise);
    await warm(await show([href(1), href(2)]), 200);
    await warm(await show([href(3), href(4)], "second"), 200);
    old.resolve();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(prefetch).toHaveBeenCalledTimes(2);
    next.resolve();
    await vi.advanceTimersByTimeAsync(200);
    expect(prefetch).toHaveBeenCalledTimes(3);
    expect(prefetch.mock.calls[0]![1].aborted).toBe(true);
    expect(requested()[2]).toBe(href(4));
  });
});
