import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dismissConfirmedActionPopovers,
  isConfirmedActionPopoverFocused,
  openChatRewindConfirmation,
  registerRewindConfirmationView,
  type RewindConfirmationRequest,
} from "./rewind-confirmation";
import {
  registerChatAnnotationEditor,
  removeChatSelectionPopup,
  showChatAnnotationEditor,
  type ChatAnnotationEditorOptions,
} from "./selection-popup";
import { mountChatSelectionPopup, positionChatSelectionPopup } from "./selection-toolbar";
import { mountThreadMenu } from "./thread-menu";

const press = (key: string, target: EventTarget = document.body) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};
const nextTasks = () => new Promise((resolve) => setTimeout(resolve, 40));

let cleanup: (() => void)[] = [];
beforeEach(() => {
  localStorage.clear();
  // In tests ui/src only uses a storage that a test put there.
  vi.stubGlobal("localStorage", window.localStorage);
});
afterEach(() => {
  dismissConfirmedActionPopovers(document);
  removeChatSelectionPopup();
  cleanup.forEach((stop) => stop());
  cleanup = [];
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("rewind confirmation", () => {
  function mount() {
    const requests: RewindConfirmationRequest[] = [];
    const dispose = vi.fn();
    cleanup.push(
      registerRewindConfirmationView((request) => {
        requests.push(request);
        const element = document.createElement("div");
        const cancelButton = element.appendChild(document.createElement("button"));
        request.container.append(element);
        return {
          element,
          cancelButton,
          dispose: () => {
            element.remove();
            dispose();
          },
        };
      }),
    );
    const owner = document.body.appendChild(document.createElement("div"));
    owner.className = "chat-confirm-wrap";
    const trigger = owner.appendChild(document.createElement("button"));
    const action = vi.fn();
    return {
      requests,
      dispose,
      owner,
      trigger,
      action,
      open: () => openChatRewindConfirmation(trigger, action),
    };
  }

  it("runs the action after the reader confirmed it", () => {
    const { requests, owner, open, action, dispose } = mount();
    open();
    expect(action).not.toHaveBeenCalled();
    expect(isConfirmedActionPopoverFocused(owner)).toBe(true);
    requests[0]!.confirm(false);
    requests[0]!.confirm(false);
    expect(action).toHaveBeenCalledOnce();
    expect(dispose).toHaveBeenCalledOnce();
    open();
    expect(requests).toHaveLength(2);
  });

  it("does not ask again when the reader said so", () => {
    const { requests, open, action } = mount();
    open();
    requests[0]!.confirm(true);
    open();
    expect(requests).toHaveLength(1);
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("closes without the action, and gives the focus back", async () => {
    const { requests, open, action, dispose, trigger } = mount();
    open();
    requests[0]!.cancel();
    expect(document.activeElement).toBe(trigger);
    open();
    expect(press("Escape", document.activeElement!).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(trigger);
    open();
    open();
    expect(dispose).toHaveBeenCalledTimes(3);
    open();
    await nextTasks();
    document.body.click();
    expect(dispose).toHaveBeenCalledTimes(4);
    expect(action).not.toHaveBeenCalled();
  });

  it("closes with the message or the pane that it belongs to", async () => {
    const { open, dispose, owner, trigger } = mount();
    open();
    dismissConfirmedActionPopovers(document.createElement("div"));
    expect(dispose).not.toHaveBeenCalled();
    dismissConfirmedActionPopovers(document.body);
    expect(dispose).toHaveBeenCalledOnce();
    open();
    trigger.remove();
    await nextTasks();
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(isConfirmedActionPopoverFocused(owner)).toBe(false);
  });

  it("stays clear of its button while its content still grows", () => {
    const { open, trigger } = mount();
    const page = vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);
    const size = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(90);
    cleanup.push(
      () => page.mockRestore(),
      () => size.mockRestore(),
    );
    const place = vi.spyOn(trigger, "getBoundingClientRect");
    const opened = (top: number) => {
      place.mockReturnValue(new DOMRect(300, top, 24, 24));
      open();
      const { style, dataset } = document.body.lastElementChild as HTMLElement;
      const result = { top: style.top, bottom: style.bottom, placement: dataset["placement"] };
      dismissConfirmedActionPopovers(document);
      return result;
    };
    // The lower edge is 6 px above the button, whatever the height becomes.
    expect(opened(700)).toEqual({ top: "auto", bottom: "106px", placement: "above" });
    expect(opened(20)).toEqual({ top: "50px", bottom: "auto", placement: "below" });
  });

  it("fails visibly without a view", () => {
    const { open, action } = mount();
    cleanup.forEach((stop) => stop());
    expect(open).toThrow("not registered");
    expect(action).not.toHaveBeenCalled();
  });
});

describe("message menu", () => {
  it("fails visibly without a view", () => {
    expect(() => mountThreadMenu([], document.body, 0, 0)).toThrow("not registered");
  });
});

describe("comment editor", () => {
  const options = (extra: Partial<ChatAnnotationEditorOptions> = {}) => ({
    paneId: "pane",
    anchorRect: new DOMRect(),
    comment: "",
    onSave: vi.fn(),
    ...extra,
  });
  const always = () => true;

  function register() {
    const loaded = Promise.withResolvers<typeof show>();
    const show = vi.fn((_options: ChatAnnotationEditorOptions): boolean | undefined => true);
    const load = vi.fn(() => loaded.promise);
    cleanup.push(registerChatAnnotationEditor(load));
    return { show, load, ready: () => loaded.resolve(show), fail: loaded.reject };
  }

  it("opens when it is loaded", async () => {
    const { show, ready } = register();
    const wanted = options();
    const result = showChatAnnotationEditor(wanted, always);
    expect(show).not.toHaveBeenCalled();
    ready();
    await expect(result).resolves.toBe(true);
    expect(show).toHaveBeenCalledExactlyOnceWith(wanted);
  });

  it("stays closed when the reader went on before it was loaded", async () => {
    const abort = new AbortController();
    const onCancel = vi.fn();
    const reasons: (() => void)[] = [
      () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })),
      () => document.dispatchEvent(new Event("scroll")),
      () => press("Escape"),
      () => abort.abort(),
      () => removeChatSelectionPopup("pane"),
    ];
    for (const goOn of reasons) {
      const { show, ready } = register();
      const result = showChatAnnotationEditor(
        options({ onCancel, readSignal: abort.signal.aborted ? undefined : abort.signal }),
        always,
      );
      goOn();
      ready();
      await expect(result).resolves.toBeUndefined();
      expect(show).not.toHaveBeenCalled();
    }
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("is not even loaded for a message that is gone", async () => {
    const { load } = register();
    await expect(showChatAnnotationEditor(options(), () => false)).resolves.toBeUndefined();
    await expect(
      showChatAnnotationEditor(options({ readSignal: AbortSignal.abort() }), always),
    ).resolves.toBeUndefined();
    expect(load).not.toHaveBeenCalled();
  });

  it("reports a failed load only to a reader who still waits", async () => {
    const first = register();
    const waiting = showChatAnnotationEditor(options(), always);
    first.fail(new Error("offline"));
    await expect(waiting).rejects.toThrow("offline");
    const second = register();
    const left = showChatAnnotationEditor(options(), always);
    removeChatSelectionPopup("other pane");
    removeChatSelectionPopup();
    second.fail(new Error("offline"));
    await expect(left).resolves.toBeUndefined();
  });

  it("fails visibly without an editor", async () => {
    await expect(showChatAnnotationEditor(options(), always)).rejects.toThrow("not registered");
  });
});

describe("selection popup", () => {
  function mount(extra: Partial<Parameters<typeof mountChatSelectionPopup>[1]> = {}) {
    const popup = document.body.appendChild(document.createElement("div"));
    const dispose = vi.fn(() => popup.remove());
    const layout = vi.fn();
    const signal = mountChatSelectionPopup(popup, { paneId: "pane", layout, dispose, ...extra });
    return { popup, dispose, layout, signal };
  }

  it("closes on a press or a scroll outside, and on Escape", () => {
    const inside = mount();
    inside.popup.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    inside.popup.dispatchEvent(new Event("scroll"));
    expect(inside.dispose).not.toHaveBeenCalled();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(inside.dispose).toHaveBeenCalledOnce();
    expect(inside.signal.aborted).toBe(true);

    const kept = mount({ dismissOnScroll: () => false });
    document.dispatchEvent(new Event("scroll"));
    expect(kept.dispose).not.toHaveBeenCalled();
    removeChatSelectionPopup("other pane");
    expect(kept.dispose).not.toHaveBeenCalled();
    removeChatSelectionPopup("pane");
    expect(kept.dispose).toHaveBeenCalledOnce();

    const onEscape = vi.fn();
    const escaped = mount({ onEscape });
    window.dispatchEvent(new Event("resize"));
    expect(escaped.layout).toHaveBeenCalledTimes(2);
    expect(press("Escape").defaultPrevented).toBe(true);
    expect(escaped.dispose).toHaveBeenCalledOnce();
    expect(onEscape).toHaveBeenCalledOnce();
    press("Escape");
    window.dispatchEvent(new Event("resize"));
    expect(onEscape).toHaveBeenCalledOnce();
    expect(escaped.layout).toHaveBeenCalledTimes(2);
  });

  it("stays in the window", () => {
    const popup = document.body.appendChild(document.createElement("div"));
    vi.spyOn(popup, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 50));
    const at = (anchor: DOMRect, growDown = false) => {
      positionChatSelectionPopup(popup, anchor, { growDown });
      return [Number.parseFloat(popup.style.left), Number.parseFloat(popup.style.top)];
    };
    expect(at(new DOMRect(300, 300, 100, 20))).toEqual([250, 242]);
    expect(at(new DOMRect(300, 300, 100, 20), true)).toEqual([250, 328]);
    expect(at(new DOMRect(0, 10, 20, 20))).toEqual([8, 38]);
    const [left, top] = at(
      new DOMRect(window.innerWidth - 10, window.innerHeight - 10, 10, 10),
      true,
    );
    expect(left).toBe(window.innerWidth - 208);
    expect(top).toBe(window.innerHeight - 68);
  });
});
