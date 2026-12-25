import { TestBed } from "@angular/core/testing";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { resetThreadPresentation } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  simulateTranscriptLayout,
  type TranscriptLayoutSimulation,
} from "../engine/testing/transcript-layout";
import type { TranscriptProps } from "../engine/transcript-props";
import { createThreadApplication } from "./testing/thread-context";
import { conversation, threadMessage, withProps } from "./testing/thread-fixtures";
import { ThreadViewPane } from "./testing/thread-view-pane";

let page: TranscriptLayoutSimulation;
beforeEach(() => {
  page = simulateTranscriptLayout(600, 60);
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [createThreadApplication().provider] });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  page.restore();
  resetThreadPresentation();
  resetChatThreadState();
});

async function mount(props: Partial<TranscriptProps> = {}) {
  const fixture = TestBed.createComponent(ThreadViewPane);
  let current: Partial<TranscriptProps> = { messages: conversation(20), ...props };
  fixture.componentRef.setInput("props", current);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  await page.settle();
  return {
    rail: () => root.querySelector<HTMLElement>(".chat-position-rail"),
    marker: (index: number) =>
      root.querySelectorAll<HTMLButtonElement>(".chat-position-rail__marker")[index]!,
    preview: () => root.querySelector<HTMLElement>(".chat-position-rail__preview"),
    thread: root.querySelector<HTMLElement>(".chat-thread")!,
    patch: async (next: Partial<TranscriptProps>) => {
      current = withProps(current, next);
      fixture.componentRef.setInput("props", current);
      await page.settle();
    },
  };
}

const previewOf = async (pane: Awaited<ReturnType<typeof mount>>) => {
  await vi.waitFor(async () => {
    await page.settle();
    expect(pane.preview()).not.toBeNull();
  });
  return pane.preview()!;
};

describe("the marks beside the messages", () => {
  it("has one for each message, says which it is and marks the one that is read", async () => {
    const { rail, marker } = await mount();
    expect(rail()?.style.getPropertyValue("--chat-position-rail-count")).toBe("40");
    const items = [...rail()!.querySelectorAll("[role='listitem']")];
    expect(items.length).toBeLessThanOrEqual(40);
    expect(items[0]?.getAttribute("aria-setsize")).toBe("40");
    const position = Number(items[0]?.getAttribute("aria-posinset"));
    expect(marker(0).getAttribute("aria-label")).toBe(
      `${position % 2 === 1 ? "User message" : "Molty"}, marker ${position} of 40`,
    );
    expect(rail()!.querySelectorAll("[aria-current='true']")).toHaveLength(1);
  });

  it("has none without messages", async () => {
    const { rail } = await mount({ messages: [] });
    expect(rail()).toBeNull();
  });

  it("goes to a message", async () => {
    const { rail, thread } = await mount();
    const scroller = rail()!.querySelector<HTMLElement>(".chat-position-rail__marks")!;
    scroller.scrollTop = 0;
    scroller.dispatchEvent(new Event("scroll"));
    await page.settle();
    const first = rail()!.querySelector<HTMLButtonElement>(
      "[aria-posinset='1'] .chat-position-rail__marker",
    )!;
    first.click();
    await page.settle(400);
    expect(thread.scrollTop).toBeLessThan(50);
  });
});

describe("the preview of a marker", () => {
  it("shows the start of the message as text, and describes the marker with it", async () => {
    const long = `**Bold** start ${"word ".repeat(60)}`;
    const pane = await mount({
      messages: [...conversation(20), threadMessage("assistant", long, 41)],
    });
    const markers = [
      ...pane.rail()!.querySelectorAll<HTMLButtonElement>(".chat-position-rail__marker"),
    ];
    const last = markers.at(-1)!;
    // The rail is hidden without a real layout, so it cannot take the focus itself.
    last.dispatchEvent(new FocusEvent("focus"));
    const preview = await previewOf(pane);
    expect(preview.getAttribute("aria-hidden")).toBe("true");
    expect(preview.querySelector(".chat-position-rail__preview-label")?.textContent).toBe("Molty");
    expect(preview.querySelector("strong")?.textContent).toBe("Bold");
    const copy = preview.querySelector(".chat-position-rail__preview-copy")!;
    expect(copy.hasAttribute("inert")).toBe(true);
    expect(copy.textContent!.trim().length).toBeLessThanOrEqual(140);
    expect(last.getAttribute("aria-description")).toMatch(/^Molty Bold start/u);

    last.dispatchEvent(new FocusEvent("blur"));
    await page.settle();
    expect(pane.preview()).toBeNull();
  });

  it("follows the pointer and goes when the pointer leaves", async () => {
    const pane = await mount();
    pane.marker(3).dispatchEvent(new PointerEvent("pointerenter"));
    const preview = await previewOf(pane);
    const text = preview.querySelector(".chat-position-rail__preview-copy")!.textContent;
    pane.marker(4).dispatchEvent(new PointerEvent("pointerenter"));
    await page.settle();
    expect(
      pane.preview()!.querySelector(".chat-position-rail__preview-copy")!.textContent,
    ).not.toBe(text);
    expect(pane.rail()!.querySelectorAll("[data-hovered]")).toHaveLength(1);
    pane.rail()!.dispatchEvent(new PointerEvent("pointerleave"));
    await page.settle();
    expect(pane.preview()).toBeNull();
  });
});
