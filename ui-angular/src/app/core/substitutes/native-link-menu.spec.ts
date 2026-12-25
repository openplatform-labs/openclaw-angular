import { startNativeLinkRouting } from "@ui/app/native-link-routing.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { ToastHostElement } from "../toasts/toast-host.element";
import {
  registerNativeLinkMenuView,
  type NativeLinkMenuAction,
  type NativeLinkMenuView,
} from "./native-link-menu";

const postMessage = vi.fn();

beforeEach(() => {
  vi.stubGlobal("webkit", { messageHandlers: { openclawLink: { postMessage } } });
  const routing = startNativeLinkRouting();
  onTestFinished(() => routing.dispose());
});

afterEach(() => {
  document.body.replaceChildren();
  postMessage.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function registerView() {
  const views: NativeLinkMenuView[] = [];
  const stop = registerNativeLinkMenuView((view) => {
    views.push(view);
    return document.createElement("native-menu");
  });
  onTestFinished(stop);
  return views;
}

function rightClick(href = "https://example.com/report") {
  const anchor = document.createElement("a");
  anchor.href = href;
  document.body.append(anchor);
  anchor.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 30,
      clientY: 40,
      composed: true,
    }),
  );
  return anchor;
}

const menu = () => document.querySelector("native-menu");

it("reports a missing view and leaves the page alone", async () => {
  const error = vi.spyOn(console, "error").mockReturnValue();
  rightClick();
  await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  expect(String(error.mock.calls[0]?.[1])).toContain("not registered");
  expect(postMessage).not.toHaveBeenCalled();
});

it("shows one menu at the pointer and removes it when the view closes", async () => {
  const views = registerView();
  const anchor = rightClick();
  await vi.waitFor(() => expect(menu()).not.toBeNull());
  expect(views[0]).toMatchObject({ x: 30, y: 40, trigger: anchor });
  views[0]?.onClose();
  expect(menu()).toBeNull();
});

it.each<[NativeLinkMenuAction, unknown[][], string[]]>([
  [
    "external",
    [[{ type: "open-link", url: "https://example.com/report", target: "external" }]],
    [],
  ],
  ["inline", [], ["https://example.com/report"]],
])("opens the link %s", async (action, posted, opened) => {
  const views = registerView();
  const urls: string[] = [];
  const listener = (event: Event) => {
    if (event instanceof CustomEvent) {
      urls.push(event.detail.url);
    }
  };
  window.addEventListener("openclaw:browser-toggle", listener);
  onTestFinished(() => window.removeEventListener("openclaw:browser-toggle", listener));
  rightClick();
  await vi.waitFor(() => expect(views).toHaveLength(1));
  views[0]?.onAction(action);
  expect(postMessage.mock.calls).toEqual(posted);
  expect(urls).toEqual(opened);
});

it.each([
  [true, "Copied"],
  [false, "Couldn’t copy. Try again."],
])("tells whether the link was copied (%s)", async (copied, message) => {
  Object.assign(HTMLElement.prototype, { showPopover: vi.fn(), hidePopover: vi.fn() });
  onTestFinished(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
    Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
  });
  const writeText = vi.fn(async () => {
    if (!copied) {
      throw new Error("denied");
    }
  });
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const host = new ToastHostElement();
  document.body.append(host);
  const views = registerView();
  rightClick();
  await vi.waitFor(() => expect(views).toHaveLength(1));
  views[0]?.onAction("copy");
  await vi.waitFor(() =>
    expect(host.toasts.map(({ options }) => options.message)).toEqual([message]),
  );
  expect(writeText).toHaveBeenCalledWith("https://example.com/report");
});
