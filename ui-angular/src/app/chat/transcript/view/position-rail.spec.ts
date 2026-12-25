import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  createComponent,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  inputBinding,
  type OnDestroy,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { resetThreadPresentation } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  simulateTranscriptLayout,
  type TranscriptLayoutSimulation,
} from "../engine/testing/transcript-layout";
import type { TranscriptProps } from "../engine/transcript-props";
import { createPositionRail, type PositionRail } from "./position-rail";
import { conversation, mountThreadPane, threadMessage, threadViews } from "./testing/thread-pane";
import type { TranscriptView } from "./transcript-view";

@Component({
  selector: "button[appTestMarker]",
  template: "",
})
class MarkerComponent implements OnDestroy {
  readonly rail = input.required<PositionRail>();
  readonly markerId = input.required<string>();
  readonly #element = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
  ngOnInit(): void {
    this.rail().bindMarker(this.markerId(), this.#element);
  }
  ngOnDestroy(): void {
    this.rail().bindMarker(this.markerId());
  }
}

@Component({
  selector: "app-test-rail",
  imports: [MarkerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (rail.view(); as view) {
    @for (entry of view.entries; track entry.marker.id) {
      <button
        appTestMarker
        type="button"
        [rail]="rail"
        [markerId]="entry.marker.id"
        (focus)="rail.markerFocused(entry.marker.id, $event)"
        (blur)="rail.markerBlurred()"
        (keydown)="rail.markerKeyDown(entry.index, $event)"
      ></button>
    }
  }`,
  host: { "data-height": "100", "(scroll)": "rail.scrolled()" },
})
class RailComponent {
  readonly transcript = input.required<TranscriptView>();
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly rail = createPositionRail({
    positions: () => this.transcript().positions(),
    session: () => this.transcript().session(),
    injector: inject(Injector),
  });

  constructor() {
    this.rail.bindScroller(this.#element);
  }
}

let page: TranscriptLayoutSimulation;
beforeEach(() => {
  page = simulateTranscriptLayout();
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [threadViews] });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  page.restore();
  resetThreadPresentation();
  resetChatThreadState();
});

async function mount(props: Partial<TranscriptProps> = {}) {
  const pane = mountThreadPane({ props: { messages: conversation(40), ...props } });
  const frame = document.createElement("div");
  frame.className = "chat-position-rail";
  frame.style.position = "absolute";
  const hostElement = document.createElement("div");
  frame.append(hostElement);
  pane.scroller.append(frame);
  const component = createComponent(RailComponent, {
    environmentInjector: TestBed.inject(EnvironmentInjector),
    hostElement,
    bindings: [inputBinding("transcript", () => pane.view)],
  });
  TestBed.inject(ApplicationRef).attachView(component.hostView);
  pane.fixture.componentRef.onDestroy(() => component.destroy());
  await page.settle();
  const { rail } = component.instance;
  const buttons = () => [...hostElement.querySelectorAll("button")];
  const idsWith = (attribute: string, value: string) =>
    buttons()
      .filter((button) => button.getAttribute(attribute) === value)
      .map((button) => button.dataset["positionMarkerId"]);
  const press = (key: string) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    return event;
  };
  return {
    ...pane,
    component,
    frame,
    hostElement,
    rail,
    buttons,
    press,
    current: () => idsWith("aria-current", "true"),
    visible: () => idsWith("data-visible", ""),
    tabStops: () => idsWith("tabindex", "0"),
  };
}

const focusedId = () =>
  document.activeElement instanceof HTMLElement
    ? document.activeElement.dataset["positionMarkerId"]
    : undefined;

describe("position rail", () => {
  it("renders the markers near its viewport and marks what is on screen", async () => {
    const { rail, buttons, visible, current, tabStops, texts, hostElement } = await mount();
    expect(rail.view()?.count).toBe(80);
    expect(buttons().length).toBeLessThan(40);
    expect(texts().at(-1)).toBe("answer 80");
    expect(visible()).toContain("entry-80");
    expect(visible()).not.toContain("entry-40");
    expect(current()).toHaveLength(1);
    expect(tabStops()).toEqual(current());
    // The rail follows the reader: 80 markers of 10 px in a rail of 100 px.
    expect(hostElement.scrollTop).toBeGreaterThan(500);
    expect(hostElement.hasAttribute("data-overflow-top")).toBe(true);
  });

  it("follows the reader", async () => {
    const { scroller, current, hostElement, transcript } = await mount();
    const [last] = current();
    const before = hostElement.scrollTop;
    transcript.scrollToOffset(0);
    await page.settle();
    expect(scroller.scrollTop).toBe(0);
    expect(current()).not.toEqual([last]);
    expect(current()[0]).toMatch(/^entry-[1-8]$/u);
    expect(hostElement.scrollTop).toBeLessThan(before);
  });

  it("is off while there is nothing to scroll", async () => {
    const { frame, patch, props } = await mount({ messages: conversation(2) });
    expect(frame.hasAttribute("data-overflow")).toBe(false);
    patch({ messages: [...props().messages, ...conversation(10, 5)] });
    await page.settle();
    expect(frame.hasAttribute("data-overflow")).toBe(true);
  });

  it("previews the message under the pointer and closes that on Escape", async () => {
    const { rail, scroller, frame } = await mount();
    rail.markerHovered("entry-70");
    await page.settle();
    const view = rail.view()!;
    expect(view.hoveredId).toBe("entry-70");
    expect(view.previewMarker?.anchorId).toBe("entry-70");
    expect(
      view.entries
        .filter(({ hoverDistance }) => hoverDistance !== undefined)
        .map(({ index, hoverDistance }) => [index, hoverDistance]),
    ).toEqual([
      [66, 3],
      [67, 2],
      [68, 1],
      [70, 1],
      [71, 2],
      [72, 3],
    ]);
    frame.querySelector("button")!.focus();
    const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    rail.dismissPreview(event);
    expect(event.defaultPrevented).toBe(true);
    expect(rail.view()?.previewMarker).toBeUndefined();
    expect(document.activeElement).toBe(scroller);
    const second = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    rail.dismissPreview(second);
    expect(second.defaultPrevented).toBe(false);
    rail.markerHovered("entry-71");
    expect(rail.view()?.previewMarker?.anchorId).toBe("entry-71");
    rail.pointerLeft();
    expect(rail.view()?.previewMarker).toBeUndefined();
  });

  it("goes back to the focused message when the pointer leaves", async () => {
    const { rail, buttons } = await mount();
    buttons()
      .find((button) => button.dataset["positionMarkerId"] === "entry-75")!
      .focus();
    rail.markerHovered("entry-71");
    expect(rail.view()?.previewMarker?.anchorId).toBe("entry-71");
    rail.pointerLeft();
    expect(rail.view()?.previewMarker?.anchorId).toBe("entry-75");
  });

  it("keeps the focused marker of a reply from its first word to the saved answer", async () => {
    const question = threadMessage("user", "Review the card", 1, {
      __openclaw: { id: "question", seq: 1, runId: "run" },
    });
    const { rail, buttons, patch } = await mount({
      messages: [question],
      runId: "run",
      runActive: true,
      runWorking: true,
      stream: "Draft response",
      streamStartedAt: 2_000,
    });
    const marker = () =>
      buttons().find((button) => button.dataset["positionMarkerId"] === "run:run")!;
    const provisional = marker();
    provisional.focus();
    await page.settle();
    const previewed = () => JSON.stringify(rail.view()?.previewMarker?.message);
    patch({ stream: "Draft response, longer" });
    await page.settle();
    expect(marker()).toBe(provisional);
    patch({
      messages: [
        question,
        threadMessage("assistant", "Final response", 3, {
          __openclaw: { id: "answer", seq: 3, runId: "run" },
        }),
      ],
      stream: null,
      runActive: false,
      runWorking: false,
      runId: null,
    });
    await page.settle();
    expect(marker()).toBe(provisional);
    expect(document.activeElement).toBe(provisional);
    expect(previewed()).toContain("Final response");
    expect(buttons()).toHaveLength(2);
  });

  it("moves the focus with the arrow keys, also to markers that are not rendered", async () => {
    const { buttons, press, tabStops } = await mount();
    const start = buttons().find((button) => button.dataset["positionMarkerId"] === "entry-75")!;
    start.focus();
    expect(press("ArrowUp").defaultPrevented).toBe(true);
    await page.settle();
    expect(focusedId()).toBe("entry-74");
    press("ArrowRight");
    await page.settle();
    expect(focusedId()).toBe("entry-75");
    press("Home");
    await page.settle();
    expect(focusedId()).toBe("entry-1");
    expect(tabStops()).toEqual(["entry-1"]);
    press("ArrowLeft");
    await page.settle();
    expect(focusedId()).toBe("entry-1");
    press("End");
    await page.settle();
    expect(focusedId()).toBe("entry-80");
  });

  it("scrolls the transcript to a marker", async () => {
    const { rail, bubble, scroller } = await mount();
    expect(bubble("question 11")).toBeUndefined();
    const marker = rail.view()!;
    expect(marker.count).toBe(80);
    const target = {
      id: "entry-11",
      role: "user" as const,
      anchorId: "entry-11",
      message: undefined,
    };
    expect(rail.select(target)).toBe(true);
    await page.settle();
    const { top } = bubble("question 11")!.getBoundingClientRect();
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top).toBeLessThan(600);
    expect(scroller.scrollTop).toBeLessThan(2000);
    expect(rail.select({ ...target, anchorId: "unknown" })).toBe(false);
  });

  it("starts anew for another session and disappears without messages", async () => {
    const { rail, host, patch, buttons } = await mount();
    rail.markerHovered("entry-70");
    host.sessionKey = "agent:main:other";
    patch({
      sessionKey: "agent:main:other",
      messages: [threadMessage("user", "elsewhere", 100)],
    });
    await page.settle();
    expect(rail.view()?.count).toBe(1);
    expect(rail.view()?.hoveredId).toBeNull();
    patch({ messages: [] });
    await page.settle();
    expect(rail.view()).toBeUndefined();
    expect(buttons()).toHaveLength(0);
  });

  it("stops with its owner", async () => {
    const { component, frame, hostElement, rail, scroller } = await mount();
    expect(frame.hasAttribute("data-overflow")).toBe(true);
    rail.bindScroller();
    expect(frame.hasAttribute("data-overflow")).toBe(false);
    rail.bindScroller(hostElement);
    await page.settle();
    expect(frame.hasAttribute("data-overflow")).toBe(true);
    component.destroy();
    frame.removeAttribute("data-overflow");
    await page.wheel(scroller, -400);
    await page.settle();
    expect(frame.hasAttribute("data-overflow")).toBe(false);
  });
});
