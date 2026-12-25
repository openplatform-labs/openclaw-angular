import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { RealtimeTalkLevelSignal } from "@ui/pages/chat/talk/level.ts";
import type { RealtimeTalkStatus } from "@ui/pages/chat/talk/session.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { renderPage } from "../../../shared/floating/testing/fixture";
import { MicrophoneActivity } from "./microphone-activity";
import { barHeight, prepareMeterCanvas } from "./testing/meter-canvas";

@Component({
  imports: [MicrophoneActivity],
  template: `<openclaw-microphone-activity [status]="status()" [inputLevel]="source()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly status = signal<RealtimeTalkStatus>("listening");
  readonly source = signal<RealtimeTalkLevelSignal | undefined>(undefined);
}

/** The meter reads its size from the element, and is on screen until it hears otherwise. */
class ObserverStub {
  constructor(private readonly callback: (entries: unknown[], observer: unknown) => void) {}
  observe(target: Element): void {
    this.callback([{ target, isIntersecting: true }], this);
  }
  unobserve(): void {}
  disconnect(): void {}
}

async function render(source: RealtimeTalkLevelSignal, status: RealtimeTalkStatus = "listening") {
  vi.stubGlobal("ResizeObserver", ObserverStub);
  vi.stubGlobal("IntersectionObserver", ObserverStub);
  onTestFinished(() => void vi.unstubAllGlobals());
  const view = await renderPage(Host);
  const page = prepareMeterCanvas();
  view.host.source.set(source);
  view.host.status.set(status);
  await view.settle();
  const activity = view.get("openclaw-microphone-activity");
  const canvas = () => activity.querySelector("canvas");
  return {
    ...page,
    ...view,
    activity,
    canvas,
    made: (count: number) =>
      vi.waitFor(() => {
        expect(page.meters()).toBe(count);
        expect(page.scheduled()).toBe(true);
      }),
    drawn: () => {
      const current = canvas();
      if (!current) {
        throw new Error("There is no canvas.");
      }
      return page.draw(current);
    },
  };
}

it("stays a line of CSS while it is silent, and draws from the first sound on", async () => {
  const source = new RealtimeTalkLevelSignal();
  const view = await render(source);
  expect(view.activity.getAttribute("aria-hidden")).toBe("true");
  expect(view.activity.dataset["level"]).toBe("0");
  await vi.dynamicImportSettled();
  expect(view.meters()).toBe(0);
  expect(view.canvas()?.dataset["ready"]).toBeUndefined();

  source.set(0.6);
  expect(view.activity.dataset["level"]).toBe("0.6");
  await view.made(1);
  expect(view.drawn()).toBeCloseTo(barHeight(0.6), 1);
  expect(view.canvas()?.dataset["ready"]).toBe("");
  source.set(0);
  expect(view.activity.dataset["level"]).toBe("0");
  expect(view.meters()).toBe(1);
});

it("gets a new canvas for another phase or source, and none for the same phase", async () => {
  const first = new RealtimeTalkLevelSignal();
  first.set(0.2);
  const view = await render(first);
  await view.made(1);
  expect(view.drawn()).toBeCloseTo(barHeight(0.2), 1);
  const canvas = view.canvas();

  view.host.status.set("idle");
  await view.settle();
  first.set(0.8);
  expect(view.canvas()).toBe(canvas);
  expect(view.drawn()).toBeCloseTo(barHeight(0.8), 1);
  expect(view.meters()).toBe(1);

  view.host.status.set("thinking");
  await view.settle();
  await view.made(2);
  expect(view.canvas()).not.toBe(canvas);
  expect(canvas?.dataset["ready"]).toBeUndefined();
  expect(view.activity.dataset["level"]).toBe("0.8");
  view.drawn();
  expect(view.canvas()?.dataset["ready"]).toBe("");

  const second = new RealtimeTalkLevelSignal();
  second.set(0.35);
  view.host.source.set(second);
  view.host.status.set("listening");
  await view.settle();
  await view.made(3);
  first.set(0.1);
  expect(view.activity.dataset["level"]).toBe("0.35");
  expect(view.drawn()).toBeCloseTo(barHeight(0.35), 1);

  const last = view.canvas();
  view.fixture.destroy();
  expect(last?.dataset["ready"]).toBeUndefined();
  expect(view.scheduled()).toBe(false);
  second.set(0.9);
  expect(view.scheduled()).toBe(false);
  expect(view.activity.dataset["level"]).toBe("0.35");
});

it("draws nothing while connecting, and follows the source that is there afterwards", async () => {
  const connecting = new RealtimeTalkLevelSignal();
  connecting.set(0.2);
  const view = await render(connecting, "connecting");
  expect(view.activity.dataset["status"]).toBe("connecting");
  expect(view.canvas()).toBeNull();
  connecting.set(0.6);
  expect(view.activity.dataset["level"]).toBe("0");
  expect(view.meters()).toBe(0);

  view.host.status.set("listening");
  await view.settle();
  await view.made(1);
  expect(view.activity.dataset["level"]).toBe("0.6");

  view.host.status.set("connecting");
  await view.settle();
  expect(view.canvas()).toBeNull();
  expect(view.scheduled()).toBe(false);
  const next = new RealtimeTalkLevelSignal();
  next.set(0.35);
  view.host.source.set(next);
  await view.settle();
  connecting.set(0.9);
  expect(view.activity.dataset["level"]).toBe("0.6");

  view.host.status.set("thinking");
  await view.settle();
  await view.made(2);
  expect(view.activity.dataset["level"]).toBe("0.35");
});

it("keeps the loudest level while the meter loads", async () => {
  const source = new RealtimeTalkLevelSignal();
  const view = await render(source);
  source.set(0.2);
  source.set(0.8);
  source.set(0);
  await view.made(1);
  expect(view.drawn()).toBeCloseTo(barHeight(0.8), 1);
});

it("makes no meter when it is gone before the code is there", async () => {
  const source = new RealtimeTalkLevelSignal();
  const view = await render(source);
  source.set(0.4);
  view.fixture.destroy();
  await vi.dynamicImportSettled();
  expect(view.meters()).toBe(0);
});
