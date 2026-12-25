import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it } from "vitest";
import type { DropIndicator } from "../route-page";
import { ChatDropPreview } from "./drop-preview";

function placed(left: number, top: number, width: number, height: number): HTMLElement {
  const element = document.createElement("div");
  element.getBoundingClientRect = () => new DOMRect(left, top, width, height);
  return element;
}

afterEach(() => document.body.replaceChildren());

it("shows where a session would open, relative to the split view", async () => {
  const fixture = TestBed.createComponent(ChatDropPreview);
  const pane = placed(300, 50, 400, 600);
  const show = async (x: number, y: number, composer?: Element) => {
    // SAFETY: the preview reads only the place of the pane.
    const indicator = { pane, paneId: "p1", composer, x, y } as unknown as DropIndicator;
    fixture.componentRef.setInput("container", placed(100, 50, 600, 600));
    fixture.componentRef.setInput("indicator", indicator);
    await fixture.whenStable();
    const shown = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      ".chat-split-view__drop-indicator",
    );
    return {
      label: shown?.textContent?.trim(),
      kind: shown?.className.replace("chat-split-view__drop-indicator", "").trim(),
      place: [shown?.style.transform, shown?.style.width, shown?.style.height],
    };
  };
  expect(await show(310, 350)).toEqual({
    label: "Split",
    kind: "",
    place: ["translate(200px)", "200px", "600px"],
  });
  expect(await show(500, 350)).toEqual({
    label: "Open here",
    kind: "chat-split-view__drop-indicator--center",
    place: ["translate(200px)", "400px", "600px"],
  });
  expect(await show(500, 620, placed(320, 600, 360, 40))).toEqual({
    label: "Add to message",
    kind: "chat-split-view__drop-indicator--reference",
    place: ["translate(220px, 550px)", "360px", "40px"],
  });
});
