import { TestBed } from "@angular/core/testing";
import { resolveThemeBranding } from "@openclaw/gateway-protocol/theme";
import { setCurrentThemeBranding } from "@ui/app/theme-branding.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenclawMascot } from "./openclaw-mascot";

const claw = resolveThemeBranding({ mascot: "claw", critters: [] });
const neutral = resolveThemeBranding({ mascot: "none", critters: [] });

let motion: EventTarget & { matches: boolean };
let requestFrame: ReturnType<typeof vi.fn<(callback: FrameRequestCallback) => number>>;
let cancelFrame: ReturnType<typeof vi.fn>;
let intersect: ((isIntersecting: boolean) => void) | undefined;
let context: Record<"setTransform" | "clearRect" | "fill", ReturnType<typeof vi.fn>>;

beforeEach(() => {
  setCurrentThemeBranding(claw);
  motion = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => motion);
  requestFrame = vi.fn(() => 1);
  cancelFrame = vi.fn();
  vi.stubGlobal("requestAnimationFrame", requestFrame);
  vi.stubGlobal("cancelAnimationFrame", cancelFrame);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  context = { setTransform: vi.fn(), clearRect: vi.fn(), fill: vi.fn() };
  const gradient = { addColorStop: () => undefined };
  const drawing = new Proxy(context as Record<string, unknown>, {
    get: (target, name: string) =>
      target[name] ?? (name.includes("Gradient") ? () => gradient : () => undefined),
    set: () => true,
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    drawing as unknown as CanvasRenderingContext2D,
  );
  vi.stubGlobal(
    "Path2D",
    class {
      moveTo(): void {}
      lineTo(): void {}
      bezierCurveTo(): void {}
      quadraticCurveTo(): void {}
      ellipse(): void {}
      closePath(): void {}
    },
  );
  const targets = new Set<Element>();
  intersect = undefined;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        intersect = (isIntersecting) =>
          callback(
            [...targets].map(
              (target) => ({ target, isIntersecting }) as unknown as IntersectionObserverEntry,
            ),
            this as unknown as IntersectionObserver,
          );
      }
      observe(target: Element): void {
        targets.add(target);
      }
      unobserve(target: Element): void {
        targets.delete(target);
      }
      disconnect(): void {
        targets.clear();
      }
    },
  );
});

afterEach(() => {
  TestBed.resetTestingModule();
  setCurrentThemeBranding(claw);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(OpenclawMascot);
  document.body.append(fixture.nativeElement as HTMLElement);
  const set = (values: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(values)) {
      fixture.componentRef.setInput(name, value);
    }
    TestBed.tick();
  };
  set(inputs);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, set, canvas: () => host.querySelector("canvas") };
}

/** Only frames of the mascot: Angular asks for frames of its own. */
const settled = (assertion: () => void) =>
  vi.waitFor(() => {
    TestBed.tick();
    assertion();
  });
const show = async (visible: boolean) => {
  await settled(() => expect(intersect).toBeDefined());
  intersect!(visible);
  TestBed.tick();
};
const lastDrawnSize = () => context.clearRect.mock.lastCall?.slice(2);

describe("openclaw-mascot", () => {
  it("draws a still pose at once, in the size and the pixels of the screen", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    const { host, canvas, set } = mount({ size: "48", mood: "working" });
    expect(host.getAttribute("aria-hidden")).toBe("true");
    expect(host.getAttribute("mood")).toBe("working");
    expect(host.style.getPropertyValue("--openclaw-mascot-size")).toBe("48px");
    expect(canvas()?.width).toBe(96);
    expect(lastDrawnSize()).toEqual([48, 48]);
    expect(context.fill).toHaveBeenCalled();
    set({ size: 64 });
    expect(canvas()?.width).toBe(128);
    set({ size: "-1" });
    expect(host.style.getPropertyValue("--openclaw-mascot-size")).toBe("120px");
    expect(canvas()?.width).toBe(240);
  });

  it("moves only on a visible page, in the visible area and without reduced motion", async () => {
    const { fixture, canvas } = mount({ size: 48 });
    const first = canvas();
    const drawings = () => context.clearRect.mock.calls.length;
    const animate = () => {
      const before = drawings();
      requestFrame.mock.calls.at(-1)?.[0](1_500);
      return drawings() - before;
    };
    await show(true);
    await settled(() => expect(animate()).toBe(1));
    expect(canvas()).toBe(first);

    const stops = cancelFrame.mock.calls.length;
    await show(false);
    expect(cancelFrame.mock.calls.length).toBeGreaterThan(stops);
    await show(true);

    const beforeReduced = cancelFrame.mock.calls.length;
    motion.matches = true;
    motion.dispatchEvent(new Event("change"));
    TestBed.tick();
    expect(cancelFrame.mock.calls.length).toBeGreaterThan(beforeReduced);
    motion.matches = false;
    motion.dispatchEvent(new Event("change"));
    TestBed.tick();

    const beforeHidden = cancelFrame.mock.calls.length;
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    TestBed.tick();
    expect(cancelFrame.mock.calls.length).toBeGreaterThan(beforeHidden);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    TestBed.tick();

    const beforeRemoval = cancelFrame.mock.calls.length;
    fixture.destroy();
    expect(cancelFrame.mock.calls.length).toBeGreaterThan(beforeRemoval);
  });

  it("gives way to the icon of a theme without the lobster, in the same size", async () => {
    const { host, canvas } = mount({ size: 48 });
    setCurrentThemeBranding(neutral);
    TestBed.tick();
    expect(canvas()).toBeNull();
    expect(host.querySelector(".openclaw-mascot--neutral svg")).not.toBeNull();
    expect(host.style.getPropertyValue("--openclaw-mascot-size")).toBe("48px");
    setCurrentThemeBranding(claw);
    await settled(() => expect(canvas()).not.toBeNull());
    expect(lastDrawnSize()).toEqual([48, 48]);
  });

  it("is drawn again in the colours of a new theme", async () => {
    mount();
    const before = context.clearRect.mock.calls.length;
    document.documentElement.dataset["themeMode"] = "light";
    await settled(() => expect(context.clearRect.mock.calls.length).toBeGreaterThan(before));
    delete document.documentElement.dataset["themeMode"];
  });
});
