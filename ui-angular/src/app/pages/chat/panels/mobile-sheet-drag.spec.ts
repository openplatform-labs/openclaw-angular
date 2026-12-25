import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaneMobileHost } from "../../../chat/contracts";
import { createMobileSheetDrag } from "./mobile-sheet-drag";

const REGION_HEIGHT = 800;
const DOCK_HEIGHT = 416;

function pointer(clientY: number, timeStamp: number, more: Partial<PointerEvent> = {}) {
  const event = new MouseEvent("pointermove", { clientY, button: 0 });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    timeStamp: { value: timeStamp },
    ...Object.fromEntries(Object.entries(more).map(([key, value]) => [key, { value }])),
  });
  return event as PointerEvent;
}

function setup(host: Partial<PaneMobileHost> = {}) {
  const region = document.createElement("div");
  const sheet = document.createElement("div");
  let height = DOCK_HEIGHT;
  region.getBoundingClientRect = () => new DOMRect(0, 0, 390, REGION_HEIGHT);
  sheet.getBoundingClientRect = () => new DOMRect(0, 0, 390, height);
  const actions = { close: vi.fn(), resize: vi.fn(), toggleExpanded: vi.fn() };
  // SAFETY: a drag reads the destination and calls these three.
  const mobileHost = signal({
    destination: { area: "panels" },
    ...actions,
    ...host,
  } as unknown as PaneMobileHost);
  const gesture = TestBed.runInInjectionContext(() =>
    createMobileSheetDrag(
      mobileHost,
      { region: () => region, sheet: () => sheet, chromeHeight: () => 48 },
      async () => undefined,
    ),
  );
  return {
    ...actions,
    region,
    sheet,
    gesture,
    setHeight: (next: number) => (height = next),
    /** Moves the finger in small steps, so the speed is that of the last part. */
    drag(from: number, to: number, durationMs = 400) {
      gesture.start(pointer(from, 0));
      for (let step = 1; step <= 10; step += 1) {
        gesture.move(pointer(from + ((to - from) * step) / 10, (durationMs * step) / 10));
      }
      vi.advanceTimersByTime(20);
    },
  };
}

describe("dragging the sheet", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    return () => vi.useRealTimers();
  });

  it("follows the finger, and leaves the signals alone until it is lifted", () => {
    const { drag, sheet, region, resize } = setup();
    drag(400, 300);
    expect(sheet.style.getPropertyValue("--mobile-live-height")).toBe("516px");
    expect(sheet.style.getPropertyValue("--mobile-live-translate")).toBe("none");
    expect(region.dataset["mobileDragging"]).toBe("true");
    expect(resize).not.toHaveBeenCalled();
  });

  it("grows the sheet and keeps the room of the dock below the conversation", async () => {
    const { drag, gesture, region, sheet, resize } = setup();
    drag(500, 200);
    gesture.end(pointer(200, 900));
    expect(resize).toHaveBeenCalledExactlyOnceWith(expect.any(Number), "expanded", DOCK_HEIGHT);
    expect(region.dataset["mobileDragging"]).toBeUndefined();
    expect(region.style.getPropertyValue("--motion-sheet-duration")).toMatch(/ms$/);
    await vi.advanceTimersByTimeAsync(5000);
    expect(region.style.getPropertyValue("--motion-sheet-duration")).toBe("");
    expect(sheet.style.getPropertyValue("--mobile-live-height")).toBe("");
  });

  it("closes the sheet when it is thrown down", () => {
    const { drag, gesture, close, resize } = setup();
    drag(400, 780, 120);
    gesture.end(pointer(780, 121));
    expect(close).toHaveBeenCalledTimes(1);
    expect(resize).not.toHaveBeenCalled();
  });

  it("does not count a tremble as a drag, and does not toggle after a drag", () => {
    const { gesture, drag, resize, toggleExpanded } = setup();
    gesture.start(pointer(400, 0));
    gesture.move(pointer(398, 10));
    gesture.end(pointer(398, 20));
    gesture.toggle(new MouseEvent("click", { detail: 1 }));
    expect(resize).not.toHaveBeenCalled();
    expect(toggleExpanded).toHaveBeenCalledExactlyOnceWith(DOCK_HEIGHT);

    drag(400, 300);
    gesture.end(pointer(300, 900));
    gesture.toggle(new MouseEvent("click", { detail: 1 }));
    expect(toggleExpanded).toHaveBeenCalledTimes(1);
    gesture.toggle(new MouseEvent("click", { detail: 0 }));
    expect(toggleExpanded).toHaveBeenCalledTimes(2);
  });

  it("ignores another finger, another button and the controls of the header", () => {
    const { gesture, resize } = setup();
    gesture.start(pointer(400, 0, { button: 2 }));
    gesture.move(pointer(200, 100));
    const button = document.createElement("button");
    gesture.startFromHeader(pointer(400, 0, { target: button }));
    gesture.move(pointer(200, 100));
    gesture.start(pointer(400, 0));
    gesture.move(pointer(200, 100, { pointerId: 2 }));
    gesture.end(pointer(200, 200));
    expect(resize).not.toHaveBeenCalled();
  });

  it("cannot move a page with a fixed height", () => {
    const { drag, gesture, resize, toggleExpanded } = setup({
      destination: {
        area: "panels",
        page: { key: "sync", title: "Sync", view: undefined, expandable: false } as never,
      },
    });
    drag(400, 200);
    gesture.end(pointer(200, 900));
    gesture.toggle(new MouseEvent("click", { detail: 0 }));
    expect(resize).not.toHaveBeenCalled();
    expect(toggleExpanded).not.toHaveBeenCalled();
  });

  it("cleans up when it is destroyed during a drag", () => {
    const { drag, region, sheet } = setup();
    drag(400, 300);
    TestBed.resetTestingModule();
    expect(sheet.style.getPropertyValue("--mobile-live-height")).toBe("");
    expect(region.dataset["mobileDragging"]).toBeUndefined();
  });
});
