import { bindDebugPaneHistory } from "./pane-history";

type Entry = { readonly key: string };

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function pane(name: string): HTMLElement {
  const element = document.createElement("div");
  element.id = name;
  element.style.overflowY = "auto";
  Object.defineProperties(element, { scrollHeight: { value: 900 }, clientHeight: { value: 300 } });
  return element;
}

/** The Debug page in its scroller, in a browser at one entry of the history. */
function visitDebug(key: string) {
  const navigation = Object.assign(new EventTarget(), { currentEntry: { key } as Entry });
  vi.stubGlobal("navigation", navigation);
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => void delete frames[id - 1]);
  const open = () => {
    const page = Object.assign(document.createElement("main"), { className: "content" });
    const [host, lanes, models] = [document.createElement("div"), pane("lanes"), pane("models")];
    host.append(lanes, models);
    page.append(host);
    document.body.replaceChildren(page);
    const scope = { client: null, agent: "main" };
    const state = { ready: true, scope };
    const history = bindDebugPaneHistory({
      host,
      panes: () => ({ lanes, models }),
      scope: () => state.scope,
      ready: () => state.ready,
    })!;
    return {
      page,
      state,
      history,
      scroll(tops: readonly [number, number, number]) {
        [page.scrollTop, lanes.scrollTop, models.scrollTop] = tops;
      },
      tops: () => [page.scrollTop, lanes.scrollTop, models.scrollTop],
    };
  };
  return {
    open,
    paint: () => frames.splice(0).forEach((frame) => frame(0)),
    go(next: string) {
      navigation.currentEntry = { key: next };
      navigation.dispatchEvent(new Event("currententrychange"));
    },
  };
}

function leftAndBack(key: string) {
  const browser = visitDebug(key);
  const first = browser.open();
  first.scroll([240, 30, 90]);
  browser.go(`${key}-usage`);
  first.history.stop();
  // Back: the router replaces the entry, so the page finds another object with the same key.
  browser.go(key);
  return { browser, second: browser.open() };
}

it("shows the page and its panes where they were, once the data is there", () => {
  const { browser, second } = leftAndBack("restored");
  browser.paint();
  expect(second.tops()).toEqual([0, 0, 0]);
  second.history.present();
  browser.paint();
  expect(second.tops()).toEqual([240, 30, 90]);
  second.scroll([5, 5, 5]);
  second.history.present();
  browser.paint();
  expect(second.tops()).toEqual([5, 5, 5]);
});

it.each(["wheel", "pointerdown", "keydown"])("leaves the page to the user after %s", (type) => {
  const { browser, second } = leftAndBack(`input-${type}`);
  (type === "keydown" ? window : second.page).dispatchEvent(new Event(type));
  second.history.present();
  browser.paint();
  expect(second.tops()).toEqual([0, 0, 0]);
});

it("does not restore the positions of another agent", () => {
  const { browser, second } = leftAndBack("other-agent");
  second.state.scope = { client: null, agent: "other" };
  second.history.present();
  browser.paint();
  expect(second.tops()).toEqual([0, 0, 0]);
});

it("keeps the positions for the next visit when the user leaves before the data is there", () => {
  const { browser, second } = leftAndBack("still-loading");
  second.state.ready = false;
  browser.go("elsewhere");
  second.history.stop();
  browser.go("still-loading");
  const third = browser.open();
  third.history.present();
  browser.paint();
  expect(third.tops()).toEqual([240, 30, 90]);
});

it("does nothing without the Navigation API", () => {
  vi.stubGlobal("navigation", undefined);
  const host = document.createElement("div");
  const options = {
    host,
    panes: () => ({ lanes: null, models: null }),
    scope: () => ({ client: null, agent: null }),
    ready: () => true,
  };
  expect(bindDebugPaneHistory(options)).toBeUndefined();
});
