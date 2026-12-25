import { SidebarScroll, type SidebarScrollHost } from "./sidebar-scroll";

function setup() {
  const observers: { resize(): void; observed: Element[]; disconnect: () => void }[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      readonly observed: Element[] = [];
      readonly observe = (element: Element) => this.observed.push(element);
      readonly unobserve = vi.fn();
      readonly disconnect = vi.fn();
      constructor(readonly resize: () => void) {
        observers.push(this);
      }
    },
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });
  const capture = vi.fn();
  const host: { -readonly [K in keyof SidebarScrollHost]: SidebarScrollHost[K] } = {
    isConnected: true,
    navigationView: "sessions",
    contextualSidebar: undefined,
    sidebarSnapshot: null,
    snapshot: { capture },
  };
  const scroller = document.body.appendChild(document.createElement("div"));
  const content = scroller.appendChild(document.createElement("nav"));
  let height = 500;
  Object.defineProperties(scroller, {
    clientHeight: { value: 100 },
    scrollHeight: { get: () => height },
  });
  const scroll = new SidebarScroll(host);
  const moveTo = (top: number) => {
    scroller.scrollTop = top;
    scroller.dispatchEvent(new Event("scroll"));
  };
  const show = (view: SidebarScrollHost["navigationView"]) => {
    host.navigationView = view;
    scroll.capture();
    scroll.restore();
  };
  return {
    capture,
    content,
    host,
    moveTo,
    observers,
    resize(next: number) {
      height = next;
      observers.find((observer) => observer.observed.includes(content))?.resize();
    },
    scroll,
    scroller,
    show,
  };
}

it("measures the fades again when the content grows or shrinks", async () => {
  const { content, observers, resize, scroll, scroller } = setup();
  const stops = [scroll.connectScroller(scroller), scroll.connectContent(content)];
  await vi.waitFor(() => expect(scroll.state()).toBe("top"));
  resize(80);
  await vi.waitFor(() => expect(scroll.state()).toBe("none"));
  resize(500);
  await vi.waitFor(() => expect(scroll.state()).toBe("top"));
  expect(scroll.element()).toBe(scroller);
  expect(scroll.content()).toBe(content);
  stops.forEach((stop) => stop());
  expect(scroll.element()).toBeUndefined();
  expect(scroll.content()).toBeUndefined();
  const watched = observers.filter((observer) => observer.observed.includes(content));
  expect(watched).toHaveLength(1);
  expect(watched[0]?.disconnect).toHaveBeenCalledOnce();
});

it("returns to where each view was", async () => {
  const { moveTo, scroll, scroller, show } = setup();
  scroll.connectScroller(scroller);
  moveTo(140);
  await vi.waitFor(() => expect(scroll.state()).toBe("middle"));
  show("automations");
  expect(scroller.scrollTop).toBe(0);
  moveTo(400);
  await vi.waitFor(() => expect(scroll.state()).toBe("bottom"));
  show("sessions");
  expect(scroller.scrollTop).toBe(140);
  show("automations");
  expect(scroller.scrollTop).toBe(400);
});

it("reports movement and forgets the anchor of a view that the user scrolled", () => {
  const { moveTo, scroll, scroller } = setup();
  scroll.connectScroller(scroller);
  const moved = vi.fn();
  const stop = scroll.subscribeScroll(moved);
  scroll.captureAnchor({ key: "a", offset: 4 });
  expect(scroll.readAnchor()).toEqual({ key: "a", offset: 4 });
  moveTo(30);
  moveTo(10);
  expect(moved.mock.calls).toEqual([[30], [-20]]);
  expect(scroll.readAnchor()).toBeUndefined();
  stop();
  moveTo(20);
  expect(moved).toHaveBeenCalledTimes(2);
});

it("knows the rows on screen only when every windowed list has measured", () => {
  const { capture, scroll } = setup();
  expect(scroll.windowKeys()).toEqual([]);
  let second: string[] | undefined;
  scroll.registerWindow(() => ["a", "b"]);
  const stop = scroll.registerWindow(() => second);
  expect(scroll.windowKeys()).toBeUndefined();
  second = ["b", "c"];
  expect(scroll.windowKeys()).toEqual(["a", "b", "c"]);
  stop();
  expect(scroll.windowKeys()).toEqual(["a", "b"]);
  expect(scroll.rowFloor()).toBe(32);
  scroll.captureRowFloor(28);
  expect(scroll.rowFloor()).toBe(28);
  expect(capture).toHaveBeenCalledOnce();
});
