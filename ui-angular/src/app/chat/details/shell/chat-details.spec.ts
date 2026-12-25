import { DETAILS_DOCK_MIN_WIDTH } from "@ui/pages/chat/components/chat-details-geometry.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { createActiveSessionPlacement } from "@ui/test-helpers/session-placement.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { PaneDetailsView } from "../../contracts/pane-panels";
import { flush, settle, waitFor } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { ChatDetails } from "./chat-details";
import {
  DESKTOP_WORDS,
  detailsProps,
  provideDetailsContext,
  SESSION_KEY,
  stubAnimations,
} from "./testing/details-fixture";
import { mobileHostDouble } from "./testing/mobile-host-double";

/**
 * Port of ui/src/pages/chat/components/chat-details.browser.test.ts. Positions, sizes and fades
 * are checked in the gallery: jsdom has no layout.
 */
const NARROW = 600;
const WIDE = DETAILS_DOCK_MIN_WIDTH + 100;
const CARD = {
  sessionKey: SESSION_KEY,
  revision: 1,
  updatedAt: 1_000,
  steps: [
    { step: "Inspect layout", status: "completed" as const },
    { step: "Verify the change", status: "in_progress" as const },
  ],
};

const props = (patch: Partial<ChatDetailsProps> = {}) =>
  detailsProps({
    gatewayScope: {},
    progressCard: CARD,
    detailsWorkspace: { root: "/workspace/details", label: "details" },
    ...patch,
  });

type Options = {
  chat?: ChatDetailsProps;
  width?: number;
  inputs?: Record<string, unknown>;
};

function mountDetails({ chat = props(), width = NARROW, inputs = {} }: Options = {}) {
  stubAnimations();
  provideDetailsContext();
  const room = { width };
  const measure = (element: HTMLElement, height: number) => {
    element.getBoundingClientRect = () => new DOMRect(20, 30, room.width, height);
    return element;
  };
  const pane = measure(document.createElement("openclaw-chat-pane"), 640);
  pane.className = "sidebar-region";
  const frame = measure(document.createElement("div"), 560);
  const conversation = document.createElement("div");
  frame.append(conversation);
  pane.append(frame);
  document.body.append(pane);
  onTestFinished(() => pane.remove());
  // Its width is what a desktop reads.
  const read = getComputedStyle;
  vi.stubGlobal("getComputedStyle", (element: Element, pseudo?: string | null) => {
    const style = read(element, pseudo);
    return element === pane
      ? new Proxy(style, {
          get: (target, key) =>
            key === "width"
              ? `${room.width}px`
              : key === "getPropertyValue"
                ? () => "0px"
                : Reflect.get(target, key),
        })
      : style;
  });
  onTestFinished(() => void vi.unstubAllGlobals());

  let details: PaneDetailsView | undefined;
  let data = chat;
  const request = vi.fn();
  const view = mountView(
    ChatDetails,
    {
      chat,
      elements: { pane, frame },
      presentation: true,
      mobile: false,
      nativePresentation: undefined,
      contentPending: undefined,
      conversationVisible: true,
      dockingLayout: undefined,
      externalTrigger: false,
      mobileHost: undefined,
      mobileBindings: undefined,
      setRef: (next: PaneDetailsView | undefined) => (details = next),
      ...inputs,
    },
    { host: frame, outputs: { requestDetails: request } },
  );
  const element = frame.querySelector<HTMLElement>("openclaw-chat-details")!;
  const trigger = element.querySelector<HTMLButtonElement>(".chat-details-toggle")!;
  const panel = document.getElementById(trigger.getAttribute("aria-controls")!)!;
  return {
    view,
    element,
    trigger,
    panel,
    pane,
    frame,
    conversation,
    request,
    details: () => details,
    expanded: () => trigger.getAttribute("aria-expanded") === "true",
    floating: () => panel.matches(":popover-open"),
    update: (patch: Record<string, unknown>) => view.set(patch),
    updateChat(patch: Partial<ChatDetailsProps>) {
      data = { ...data, ...patch };
      view.set({ chat: data });
    },
    resize(next: number) {
      room.width = next;
      window.dispatchEvent(new Event("resize"));
      flush();
    },
  };
}

const press = (key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  flush();
  return event;
};
const point = (target: EventTarget) => {
  target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
  flush();
};

describe("over the conversation", () => {
  it("starts closed, stays closed on revisions, and returns Escape focus to its labeled trigger", async () => {
    const { updateChat, trigger, panel, floating, request } = mountDetails();
    expect(trigger.textContent).toContain("Details");
    expect(floating()).toBe(false);
    expect(panel.querySelector("openclaw-chat-details-session")).toBeNull();
    updateChat({ progressCard: { ...CARD, revision: 2 } });
    expect(floating()).toBe(false);
    trigger.click();
    flush();
    expect(floating()).toBe(true);
    expect(request).toHaveBeenCalledOnce();
    expect(panel.getAttribute("role")).toBe("dialog");
    await waitFor(() => expect(panel.querySelector(".chat-details-session")).not.toBeNull());
    expect(panel.querySelector(".chat-details__toolbar")).toBeNull();
    panel.focus();
    expect(press("Escape").defaultPrevented).toBe(true);
    expect(floating()).toBe(false);
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it("keeps same-pane tools independent while retaining outside and toast dismissal rules", () => {
    const { pane, conversation, trigger, expanded } = mountDetails();
    const tools = document.createElement("div");
    tools.className = "sidebar-region__right-runtime";
    const tool = document.createElement("button");
    tools.append(tool);
    pane.append(tools);
    trigger.click();
    flush();
    expect(expanded()).toBe(true);
    point(tool);
    expect(expanded()).toBe(true);
    const toast = document.createElement("button");
    toast.className = "app-toast-lane--top-right";
    pane.append(toast);
    point(toast);
    expect(expanded()).toBe(true);
    point(conversation);
    expect(expanded()).toBe(false);

    trigger.click();
    flush();
    const neighbor = document.createElement("div");
    neighbor.className = "sidebar-region";
    pane.append(neighbor);
    neighbor.append(tools);
    point(tool);
    expect(expanded()).toBe(false);
  });

  it("retires the open surface on hidden presentation and session changes", () => {
    const { update, updateChat, trigger, floating } = mountDetails();
    trigger.click();
    flush();
    expect(floating()).toBe(true);
    update({ presentation: false });
    expect(floating()).toBe(false);
    update({ presentation: true });
    expect(floating()).toBe(false);
    trigger.click();
    flush();
    expect(floating()).toBe(true);
    updateChat({ sessionKey: "agent:main:other", selectedSession: undefined });
    expect(floating()).toBe(false);
  });

  it("opens mobile Details from Panels and restores focus to that control", async () => {
    const { update, details, frame, trigger, panel, floating } = mountDetails({ width: 380 });
    update({ mobile: true, contentPending: true });
    const source = document.createElement("button");
    frame.prepend(source);
    expect(trigger.hidden).toBe(true);
    details()?.open(source);
    flush();
    expect(floating()).toBe(true);
    await waitFor(() => expect(panel.querySelector(".chat-details-session")).not.toBeNull());
    panel.focus();
    press("Escape");
    expect(floating()).toBe(false);
    expect(document.activeElement).toBe(source);
    details()?.open(source);
    flush();
    panel.querySelector<HTMLButtonElement>(".chat-details__toolbar button")!.click();
    flush();
    expect(floating()).toBe(false);
    expect(document.activeElement).toBe(source);
    update({ presentation: false });
    details()?.open(source);
    flush();
    expect(floating()).toBe(false);
  });

  it("opens fullscreen Details in the pane and returns focus to its external trigger", () => {
    const { details, pane, frame, trigger, panel, floating } = mountDetails({
      width: WIDE,
      inputs: { conversationVisible: false, externalTrigger: true },
    });
    const source = document.createElement("button");
    pane.prepend(source);
    expect(trigger.hidden).toBe(true);
    expect(floating()).toBe(false);
    details()?.open(source);
    flush();
    expect(floating()).toBe(true);
    expect(frame.contains(panel)).toBe(false);
    expect(pane.contains(panel)).toBe(true);
    expect(panel.getAttribute("role")).toBe("dialog");
    const close = panel.querySelector<HTMLButtonElement>(".chat-details__toolbar button")!;
    expect(close.getAttribute("aria-label")).toBe("Close details");
    close.focus();
    close.click();
    flush();
    expect(floating()).toBe(false);
    expect(document.activeElement).toBe(source);
  });
});

describe("beside the conversation", () => {
  it("docks by itself, preserves intent, and releases its column", async () => {
    const view = mountDetails({ width: WIDE });
    const { update, updateChat, resize, frame, trigger, panel, expanded, floating } = view;
    const space = () => frame.style.getPropertyValue("--chat-details-space");
    expect(expanded()).toBe(true);
    expect(panel.getAttribute("role")).toBe("complementary");
    expect(trigger.getAttribute("aria-haspopup")).toBeNull();
    expect(floating()).toBe(false);
    expect(space()).toBe("300px");
    await waitFor(() => expect(panel.querySelector(".chat-details-session")).not.toBeNull());
    const session = panel.querySelector(".chat-details-session");
    point(document.body);
    trigger.focus();
    press("Escape");
    expect(expanded()).toBe(true);

    resize(900);
    expect(expanded()).toBe(false);
    expect(space()).toBe("0px");
    resize(WIDE);
    expect(expanded()).toBe(true);
    expect(panel.querySelector(".chat-details-session")).toBe(session);

    trigger.click();
    flush();
    expect(expanded()).toBe(false);
    expect(space()).toBe("0px");
    updateChat({ progressCard: { ...CARD, revision: 4 } });
    resize(900);
    resize(WIDE);
    update({ presentation: false });
    update({ presentation: true });
    expect(expanded()).toBe(false);

    trigger.click();
    flush();
    expect(expanded()).toBe(true);
    resize(NARROW);
    expect(floating()).toBe(true);
    expect(panel.getAttribute("role")).toBe("dialog");
    resize(WIDE);
    expect(panel.getAttribute("role")).toBe("complementary");
    expect(floating()).toBe(false);
    update({ presentation: false });
    expect(panel.hidden).toBe(true);
    expect(space()).toBe("0px");
  });

  it("leaves nothing behind in the pane", () => {
    const { view, frame, pane, panel, details } = mountDetails({ width: WIDE });
    expect(details()).toBeDefined();
    view.unmount();
    expect(pane.contains(panel)).toBe(false);
    expect(frame.style.getPropertyValue("--chat-details-space")).toBe("");
    expect(frame.hasAttribute("data-details-instant")).toBe(false);
    expect(details()).toBeUndefined();
  });
});

describe("on a desktop", () => {
  const desktop = (more: Options = {}): Options => ({
    ...more,
    chat: props({ desktopPresentation: DESKTOP_WORDS, ...more.chat }),
    inputs: { nativePresentation: "desktop", ...more.inputs },
  });

  it.each(["transcript paint", "explicit open"] as const)(
    "keeps automatic Details quiet until %s and retains it through later hydration",
    async (release) => {
      const { update, details, frame, trigger, panel, expanded } = mountDetails(
        desktop({ width: WIDE, inputs: { contentPending: true } }),
      );
      expect(expanded()).toBe(true);
      expect(panel.getAttribute("role")).toBe("complementary");
      expect(frame.style.getPropertyValue("--chat-details-space")).toBe("313px");
      expect(panel.hasAttribute("data-awaiting-content")).toBe(true);
      expect(panel.querySelector(".chat-details-session")).toBeNull();
      if (release === "transcript paint") {
        update({ contentPending: false });
      } else {
        details()?.open(trigger);
      }
      await waitFor(() => expect(panel.querySelector(".chat-details-session")).not.toBeNull());
      expect(panel.hasAttribute("data-awaiting-content")).toBe(false);
      const session = panel.querySelector(".chat-details-session");
      update({ contentPending: true });
      await settle();
      expect(panel.querySelector(".chat-details-session")).toBe(session);
      expect(panel.hasAttribute("data-awaiting-content")).toBe(false);
    },
  );

  it.each(["machine", "People"] as const)(
    "shows known %s in automatically docked Details while history is pending",
    async (section) => {
      const known =
        section === "machine"
          ? {
              placement: createActiveSessionPlacement({
                runner: { kind: "device", status: "offline" },
              }),
            }
          : {
              participants: [
                { identity: { type: "profile" as const, id: "alex" }, label: "Alex" },
                { identity: { type: "profile" as const, id: "sam" }, label: "Sam" },
              ],
            };
      const { panel, expanded } = mountDetails(
        desktop({
          width: WIDE,
          chat: props({
            progressCard: undefined,
            selectedSession: { key: SESSION_KEY, kind: "direct", ...known },
          }),
          inputs: { contentPending: true },
        }),
      );
      expect(expanded()).toBe(true);
      const selector =
        section === "machine"
          ? ".chat-environment__row"
          : '[data-details-group="people"] > summary';
      await waitFor(() =>
        expect(panel.querySelector(selector)?.textContent).toContain(
          section === "machine" ? "worker:device" : "People: 2.",
        ),
      );
    },
  );

  it("starts discovery when the page is idle, without an error in empty Details", async () => {
    let start: IdleRequestCallback | undefined;
    const idle = vi.fn((callback: IdleRequestCallback) => {
      start = callback;
      return 1;
    });
    vi.stubGlobal("requestIdleCallback", idle);
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const observe = vi.fn();
    const { element, trigger, panel } = mountDetails(
      desktop({
        chat: props({
          progressCard: undefined,
          detailsWorkspace: undefined,
          environment: { onRequestUncommitted: observe },
        }),
      }),
    );
    expect(trigger.hidden).toBe(true);
    expect(element.hidden).toBe(true);
    expect(idle).toHaveBeenCalledOnce();
    expect(observe).not.toHaveBeenCalled();
    start?.({ didTimeout: false, timeRemaining: () => 10 });
    await waitFor(() => expect(observe).toHaveBeenCalledOnce());
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(panel.hidden).toBe(true);
  });

  it("remembers whether there was room beside the conversation", () => {
    const remember = vi.fn();
    const layout = JSON.stringify([1700]);
    const { updateChat, resize } = mountDetails(
      desktop({ width: WIDE, inputs: { dockingLayout: layout } }),
    );
    updateChat({ onDetailsSnapshot: remember });
    resize(WIDE);
    expect(remember).toHaveBeenLastCalledWith({ docking: { layout, wide: true } });
    resize(NARROW);
    expect(remember).toHaveBeenLastCalledWith({ docking: { layout, wide: false } });
  });
});

it("observes a size only again when its element was replaced", () => {
  const observed: Element[] = [];
  const unobserved: Element[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(element: Element) {
        observed.push(element);
      }
      unobserve(element: Element) {
        unobserved.push(element);
      }
      disconnect() {}
    },
  );
  const { pane, frame, update } = mountDetails();
  const calls = () => observed.filter((element) => element === pane || element === frame).length;
  const initial = calls();
  expect(initial).toBeGreaterThan(0);
  update({ elements: { pane, frame } });
  expect(calls()).toBe(initial);
  expect(unobserved.filter((element) => element === pane || element === frame)).toHaveLength(0);
  const replacement = document.createElement("div");
  pane.append(replacement);
  update({ elements: { pane, frame: replacement } });
  expect(observed).toContain(replacement);
});

it("lives in the sheet of a phone, which opens and closes it", async () => {
  const mount = document.createElement("div");
  document.body.append(mount);
  onTestFinished(() => mount.remove());
  const { host, navigate } = mobileHostDouble({ detailsMount: mount });
  const { panel, details, update, floating } = mountDetails({
    width: 380,
    inputs: { mobile: true, nativePresentation: "mobile", mobileHost: host },
  });
  expect(mount.contains(panel)).toBe(true);
  expect(panel.hidden).toBe(true);
  const source = document.createElement("button");
  mount.append(source);
  details()?.open(source);
  expect(navigate).toHaveBeenCalledExactlyOnceWith({ area: "details" }, source);
  update({ mobileHost: { ...host, open: true, destination: { area: "details" } } });
  expect(panel.hidden).toBe(false);
  expect(floating()).toBe(false);
  await waitFor(() => expect(panel.querySelector(".chat-details-mobile-root")).not.toBeNull());
  expect(panel.querySelector(".chat-details__toolbar")).toBeNull();
  details()?.close();
  expect(host.close).toHaveBeenCalledOnce();
  update({
    mobileHost: { ...host, open: true, suspended: true, destination: { area: "details" } },
  });
  expect(panel.hidden).toBe(true);
});

it("preserves the selected Versions route through mobile close and suspension", async () => {
  const mount = document.createElement("div");
  document.body.append(mount);
  onTestFinished(() => mount.remove());
  const versions = (scopeKey: string) => ({
    goal: { connected: false, canAct: false },
    versions: {
      scopeKey,
      branches: [],
      query: { status: "loading" },
      branchSwitchDisabledReason: null,
      onBranchSelect: vi.fn(),
    },
  });
  const { host } = mobileHostDouble({
    detailsMount: mount,
    open: true,
    destination: { area: "details" },
  });
  const { panel, update } = mountDetails({
    width: 380,
    inputs: {
      mobile: true,
      nativePresentation: "mobile",
      mobileHost: host,
      mobileBindings: versions("first"),
    },
  });
  await waitFor(() => expect(panel.querySelector(".chat-details-mobile-root")).not.toBeNull());
  const entry = [...panel.querySelectorAll("button")].find((item) =>
    item.textContent.includes("Versions"),
  );
  entry?.click();
  await waitFor(() => expect(host.navigate).toHaveBeenCalled());
  const [destination] = vi.mocked(host.navigate).mock.calls.at(-1)!;
  update({ mobileHost: { ...host, destination } });
  const page = () => panel.querySelector('.chat-mobile-details-page[data-details-page="versions"]');
  await waitFor(() => expect(page()).not.toBeNull());
  update({ mobileBindings: versions("second") });
  expect(page()).not.toBeNull();
  update({ mobileHost: { ...host, destination, open: false }, mobileBindings: versions("third") });
  expect(panel.hidden).toBe(true);
  update({ mobileHost: { ...host, destination, suspended: true } });
  expect(panel.hidden).toBe(true);
  update({ mobileHost: { ...host, destination } });
  expect(panel.hidden).toBe(false);
  expect(page()).not.toBeNull();
});

it("gives the focus back to the row of a process, unless the reader went elsewhere", () => {
  const { details, trigger, panel, frame } = mountDetails();
  trigger.click();
  flush();
  const source = document.createElement("button");
  frame.append(source);
  source.focus();
  details()?.focusReturnedProcess("process-1", source);
  const view = details() as ChatDetails;
  const request = view.processReturn();
  expect(request?.instanceId).toBe("process-1");
  const row = document.createElement("button");
  panel.append(row);
  request?.focus(row);
  expect(document.activeElement).toBe(row);
  expect(view.processReturn()).toBeUndefined();

  source.focus();
  details()?.focusReturnedProcess("process-1", source);
  const late = view.processReturn();
  trigger.focus();
  late?.focus(row);
  expect(document.activeElement).toBe(trigger);
});
