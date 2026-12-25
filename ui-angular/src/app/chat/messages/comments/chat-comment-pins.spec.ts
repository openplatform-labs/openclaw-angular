import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { afterAll, afterEach, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { flush } from "../../tools/cards/testing/settle";
import { ChatCommentPins, type ChatCommentPinsHandle } from "./chat-comment-pins";

/**
 * Port of ui/src/pages/chat/chat-view.comment-pins.test.ts and of the pins in
 * chat-annotations.browser.test.tsx.
 */
const lines = new Map<Node, DOMRect>();
beforeAll(() => {
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value(this: Range) {
      const line = lines.get(this.startContainer.parentElement!);
      return line ? [line] : [];
    },
  });
});
afterAll(() => {
  Reflect.deleteProperty(Range.prototype, "getClientRects");
});
afterEach(() => {
  lines.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const comment = (id: string, entryId = "source", text = "Check this"): ChatAttachment => ({
  id,
  mimeType: "text/plain",
  selectionAnnotation: {
    text: "Selected passage",
    comment: text,
    sessionKey: "main",
    entryId,
    start: 0,
    end: 16,
  },
});

@Component({
  selector: "app-test-thread",
  imports: [ChatCommentPins],
  template: `
    <div class="chat-thread chat-thread--comment-pins" (openclaw-comment-action)="record($event)">
      <div #content class="chat-thread-inner">
        <div class="chat-bubble" data-entry-id="before">Earlier context</div>
        <div class="chat-bubble" data-entry-id="source">Selected passage</div>
        <div class="chat-bubble" data-entry-id="after">Streaming reply</div>
      </div>
      @if (shown()) {
        <openclaw-chat-comment-pins
          sessionKey="main"
          [threadState]="threadState"
          [transcript]="{ messageElements: { elements: elements }, contentElement: content }"
          [attachments]="attachments()"
          [disabled]="disabled()"
        />
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ThreadPage {
  readonly attachments = signal<readonly ChatAttachment[]>([comment("first")]);
  readonly disabled = signal(false);
  readonly shown = signal(true);
  readonly threadState: { commentPins?: ChatCommentPinsHandle } = {};
  readonly elements = new Map<string, HTMLElement>();
  readonly actions: unknown[] = [];

  protected record(event: Event): void {
    this.actions.push(event instanceof CustomEvent && event.detail);
  }
}

function mount() {
  const frames: FrameRequestCallback[] = [];
  const resizes: (() => void)[] = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resizes.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const fixture = TestBed.createComponent(ThreadPage);
  const page = fixture.componentInstance;
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  const bubble = (entryId: string) =>
    root.querySelector<HTMLElement>(`.chat-bubble[data-entry-id="${entryId}"]`)!;
  page.elements.set("source", bubble("source"));
  lines.set(bubble("source"), new DOMRect(10, 100, 120, 20));
  const thread = root.querySelector<HTMLElement>(".chat-thread")!;
  vi.spyOn(thread, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 300));
  flush();
  const host = root.querySelector<HTMLElement>("openclaw-chat-comment-pins")!;
  const layouts = vi.spyOn(host, "getBoundingClientRect");
  return {
    page,
    root,
    thread,
    host,
    bubble,
    resizes,
    pins: () => [...root.querySelectorAll<HTMLButtonElement>(".chat-comment-pin")],
    /** Runs the frames that wait and says how often the pins were laid out. */
    async layout(): Promise<number> {
      flush();
      await Promise.resolve();
      frames.splice(0).forEach((frame) => frame(0));
      const count = layouts.mock.calls.length;
      layouts.mockClear();
      return count;
    },
  };
}

it("puts a pin at the end of the commented line, and the next one beside it", async () => {
  const view = mount();
  view.page.attachments.set([comment("first"), comment("second"), comment("gone", "removed")]);
  expect(await view.layout()).toBe(1);
  const [first, second, gone] = view.pins();
  expect(first!.style.cssText).toBe("left: 134px; top: 98px;");
  expect(second!.style.cssText).toBe("left: 158px; top: 98px;");
  expect(gone!.hidden).toBe(true);
  expect(first!.getAttribute("aria-label")).toBe("Edit comment 1");
  expect(second!.getAttribute("aria-label")).toBe("Edit comment 2");
  expect(first!.title).toBe("Check this");

  lines.set(view.bubble("source"), new DOMRect(10, 100, 380, 20));
  view.resizes.forEach((resize) => resize());
  await view.layout();
  // No room beside it: below.
  expect(first!.style.cssText).toBe("left: 372px; top: 98px;");
  expect(second!.style.cssText).toBe("left: 372px; top: 122px;");
});

it("asks to edit its comment without a new selection popup", async () => {
  const view = mount();
  const released = vi.fn();
  view.thread.addEventListener("pointerup", released);
  const [pin] = view.pins();
  pin!.dispatchEvent(new Event("pointerup", { bubbles: true }));
  pin!.click();
  expect(released).not.toHaveBeenCalled();
  expect(view.page.actions).toEqual([{ id: "first", action: "edit" }]);
  view.page.disabled.set(true);
  flush();
  expect(pin!.disabled).toBe(true);
});

it("exposes only connected pins fully inside the transcript and viewport, then retires its handle", async () => {
  const view = mount();
  await view.layout();
  const handle = view.page.threadState.commentPins!;
  const [pin] = view.pins();
  const threadBounds = vi
    .spyOn(view.thread, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(0, 0, 200, 200));
  const pinBounds = vi
    .spyOn(pin!, "getBoundingClientRect")
    .mockReturnValue(new DOMRect(10, 10, 24, 24));
  expect(handle.visiblePin("first")).toBe(pin);
  expect(handle.visiblePin("missing")).toBeUndefined();
  pin!.hidden = true;
  expect(handle.visiblePin("first")).toBeUndefined();
  pin!.hidden = false;
  pinBounds.mockReturnValue(new DOMRect(190, 10, 24, 24));
  expect(handle.visiblePin("first")).toBeUndefined();
  threadBounds.mockReturnValue(new DOMRect(0, 0, window.innerWidth + 100, 200));
  pinBounds.mockReturnValue(new DOMRect(window.innerWidth - 5, 10, 24, 24));
  expect(handle.visiblePin("first")).toBeUndefined();
  pinBounds.mockReturnValue(new DOMRect(10, 10, 0, 0));
  expect(handle.visiblePin("first")).toBeUndefined();
  pinBounds.mockReturnValue(new DOMRect(10, 10, 24, 24));
  view.root.remove();
  expect(handle.visiblePin("first")).toBeUndefined();
  document.body.append(view.root);

  view.page.shown.set(false);
  flush();
  expect(view.page.threadState.commentPins).toBeUndefined();
});

it("lays out again for what can move a placed pin, not for content after it", async () => {
  const view = mount();
  expect(await view.layout()).toBe(1);
  const [pin] = view.pins();
  expect(pin!.hidden).toBe(false);

  view.bubble("after").append(" with more streamed words", document.createElement("p"));
  view.bubble("after").dataset["messageText"] = "Streaming reply with more streamed words";
  expect(await view.layout()).toBe(0);
  view.page.disabled.set(true);
  expect(await view.layout()).toBe(0);

  for (const change of [
    () => view.thread.dispatchEvent(new Event("scroll")),
    () => view.resizes.forEach((resize) => resize()),
    () => view.bubble("before").append(document.createElement("div")),
    () => view.page.attachments.set([comment("first"), comment("second")]),
    () => view.bubble("source").append(" and its follow-up"),
  ]) {
    change();
    expect(await view.layout()).toBe(1);
  }
  view.bubble("source").remove();
  expect(await view.layout()).toBe(1);
  expect(pin!.hidden).toBe(true);
  // With a pin that has no place, everything may be what it waits for.
  view.bubble("after").append(" and more");
  expect(await view.layout()).toBe(1);
});
