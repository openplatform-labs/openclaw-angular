import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { loadSettings } from "@ui/app/settings.ts";
import { ResizableDivider } from "./resizable-divider.directive";
import { mountFrame } from "./testing/frame-fixture";

@Component({
  imports: [ResizableDivider],
  template: `
    @if (shown()) {
      <div
        resizableDivider
        [splitRatio]="ratio()"
        [orientation]="orientation()"
        [measureRatio]="measureRatio()"
        [measureSize]="size"
        (resizeStarted)="events.push('start')"
        (resized)="events.push($event)"
        (resizeEnded)="events.push('end ' + $event)"
      ></div>
    }
  `,
})
class DividerHost {
  readonly shown = signal(true);
  readonly ratio = signal(0.6);
  readonly orientation = signal<"vertical" | "horizontal">("vertical");
  readonly events: unknown[] = [];
  readonly size = () => 400;
  readonly measureRatio = signal<(() => number) | undefined>(undefined);
}

async function setup() {
  const fixture = TestBed.createComponent(DividerHost);
  await fixture.whenStable();
  const divider = queryDivider(fixture.nativeElement);
  const host = fixture.componentInstance;
  return { fixture, host, divider, events: host.events };
}

function queryDivider(root: HTMLElement) {
  const divider = root.querySelector<HTMLElement>("[role=separator]");
  if (!divider) {
    throw new Error("The divider is not on screen.");
  }
  Object.assign(divider, {
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
    hasPointerCapture: () => true,
  });
  return divider;
}

function pointer(target: EventTarget, type: string, position: number, button = 0) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      button,
      pointerId: 7,
      clientX: position,
    }),
  );
}

function key(target: HTMLElement, name: string, shiftKey = false) {
  const event = new KeyboardEvent("keydown", { key: name, shiftKey, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

it("describes the split and measures it only for a resize", async () => {
  const { fixture, host, divider, events } = await setup();
  const attributes = () =>
    ["aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-orientation", "aria-label"].map(
      (name) => divider.getAttribute(name),
    );
  expect(attributes()).toEqual(["40", "70", "60", "vertical", "Resize split view"]);
  host.ratio.set(0.65);
  await fixture.whenStable();
  expect(divider.getAttribute("aria-valuenow")).toBe("65");
  const measureRatio = vi.fn(() => 0.55);
  host.measureRatio.set(measureRatio);
  await fixture.whenStable();
  expect(key(divider, "Tab")).toBe(false);
  expect(measureRatio).not.toHaveBeenCalled();
  expect(key(divider, "ArrowLeft")).toBe(true);
  expect(events[0]).toBeCloseTo(0.53);
  await fixture.whenStable();
  expect(divider.getAttribute("aria-valuenow")).toBe("53");
});

it.each([
  ["vertical", "ArrowLeft", "ArrowRight"],
  ["horizontal", "ArrowUp", "ArrowDown"],
] as const)("resizes a %s divider with the keyboard", async (orientation, less, more) => {
  const { fixture, host, divider, events } = await setup();
  host.orientation.set(orientation);
  await fixture.whenStable();
  key(divider, less);
  key(divider, more, true);
  key(divider, "Home");
  key(divider, "End");
  expect(events.filter((event) => typeof event === "number")).toEqual([0.58, 0.65, 0.4, 0.7]);
  expect(events).not.toContain("start");
  expect(events.at(-1)).toBe("end 0.7");
});

it("follows the pointer once per frame and ends with the last position", async () => {
  const { divider, events, fixture } = await setup();
  pointer(divider, "pointerdown", 100, 2);
  expect(events).toEqual([]);
  pointer(divider, "pointerdown", 100);
  await fixture.whenStable();
  expect(divider.classList).toContain("dragging");
  pointer(window, "pointermove", 220);
  pointer(window, "pointermove", 120);
  expect(events).toEqual(["start"]);
  await nextFrame();
  expect(events).toEqual(["start", 0.65]);
  pointer(window, "pointermove", 112);
  pointer(window, "pointerup", 112);
  expect(events).toEqual(["start", 0.65, 0.63, "end 0.63"]);
  await fixture.whenStable();
  expect(divider.classList).not.toContain("dragging");
});

it("keeps the last position when it leaves the screen during a drag", async () => {
  const { divider, events, fixture, host } = await setup();
  pointer(divider, "pointerdown", 100);
  pointer(window, "pointermove", 120);
  host.shown.set(false);
  await fixture.whenStable();
  expect(events).toEqual(["start", 0.65, "end 0.65"]);
  pointer(window, "pointermove", 140);
  pointer(window, "pointerup", 140);
  expect(events).toHaveLength(3);
});

describe("the width of the sidebar", () => {
  const RAIL = 52;

  it("follows the pointer, and is saved within its limits when the drag ends", async () => {
    vi.stubGlobal("innerWidth", 1000);
    const { frame, fixture, resize } = await mountFrame("/sessions");
    const divider = queryDivider(frame.element);
    expect(resize.valueText()).toBe(`${258 + RAIL} pixels`);
    pointer(divider, "pointerdown", 310);
    pointer(window, "pointermove", 360);
    await nextFrame();
    await fixture.whenStable();
    expect(resize.resizing()).toBe(true);
    expect(resize.valueText()).toBe("360 pixels");
    expect(loadSettings().navWidth).toBe(258);

    pointer(window, "pointermove", 900);
    pointer(window, "pointerup", 900);
    await fixture.whenStable();
    expect(loadSettings().navWidth).toBe(400);
    expect(frame.view().expandedNavWidth).toBe(400 + RAIL);
    expect(resize.resizing()).toBe(false);
    expect(document.querySelector("style[data-drag-preview]")).toBeNull();
  });

  it("changes with the keyboard, and has no divider while the navigation is collapsed", async () => {
    vi.stubGlobal("innerWidth", 1000);
    const { frame, fixture, resize } = await mountFrame("/sessions");
    key(queryDivider(frame.element), "Home");
    await fixture.whenStable();
    expect(loadSettings().navWidth).toBe(240);
    frame.showNavigation(false);
    await fixture.whenStable();
    expect(resize.available()).toBe(false);
    expect(frame.element.querySelector("[role=separator]")).toBeNull();
  });
});
