import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { DebugOverlayFrame } from "./debug-overlay-frame";

prepareJsdomForCarbon();

const KEY = "openclaw.debug-overlay.position";
const animate = vi.fn(() => ({ cancel: vi.fn(), onfinish: null }));
let reducedMotion = false;

@Component({
  imports: [DebugOverlayFrame],
  template: `<app-debug-overlay-frame [mode]="mode()" (toggleMode)="toggled()" (dismiss)="closed()"
    >Body</app-debug-overlay-frame
  >`,
})
class Host {
  readonly mode = signal<"expanded" | "minimized">("minimized");
  readonly toggled = vi.fn();
  readonly closed = vi.fn();
}

const place = (value: string, fallback: number) => Number.parseFloat(value) || fallback;

/** jsdom does not lay out, so the box follows the position that is set. */
function mount() {
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement);
  TestBed.tick();
  const panel: HTMLElement = fixture.nativeElement.querySelector("aside")!;
  panel.getBoundingClientRect = () =>
    new DOMRect(place(panel.style.left, 800), place(panel.style.top, 600), 210, 90);
  panel.setPointerCapture = () => {};
  panel.hasPointerCapture = () => false;
  Object.defineProperty(panel, "animate", { configurable: true, value: animate });
  return {
    fixture,
    panel,
    host: fixture.componentInstance,
    header: panel.querySelector("header")!,
    async settle() {
      await vi.dynamicImportSettled();
      TestBed.tick();
      vi.advanceTimersToNextFrame();
    },
  };
}

function pointer(target: EventTarget, type: string, options: PointerEventInit = {}) {
  return target.dispatchEvent(
    new PointerEvent(type, {
      cancelable: true,
      bubbles: true,
      isPrimary: true,
      clientX: 810,
      clientY: 610,
      ...options,
    }),
  );
}

beforeEach(() => {
  vi.stubGlobal("localStorage", createStorageMock());
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  reducedMotion = false;
  animate.mockClear();
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("starts no controls when it closed before their code arrived", async () => {
  const { fixture } = mount();
  fixture.destroy();
  await vi.dynamicImportSettled();
  expect(vi.getTimerCount()).toBe(0);
});

it("goes back where it was when a drag is taken away, and ignores other pointers", async () => {
  localStorage.setItem(KEY, JSON.stringify({ x: 200, y: 150 }));
  const { panel, header, settle } = mount();
  await settle();
  expect(pointer(header, "pointerdown")).toBe(false);
  pointer(panel, "pointermove", { pointerId: 2, clientX: 100, clientY: 100 });
  expect(panel.style.left).toBe("200px");
  pointer(panel, "pointermove", { clientX: 900, clientY: 700 });
  pointer(panel, "pointercancel");
  expect(panel.style.left).toBe("200px");
  expect(panel.style.top).toBe("150px");
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ x: 200, y: 150 });
  expect(panel.classList.contains("debug-overlay--dragging")).toBe(false);
});

it("moves with the arrow keys and keeps the place", async () => {
  localStorage.setItem(KEY, JSON.stringify({ x: 200, y: 150 }));
  const { panel, header, settle } = mount();
  await settle();
  header.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  header.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true, bubbles: true }),
  );
  expect([panel.style.left, panel.style.top]).toEqual(["210px", "190px"]);
  expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ x: 210, y: 190 });
});

it("leaves its buttons and the other mouse button alone, and stops when it closes", async () => {
  const { fixture, panel, header, host, settle } = mount();
  await settle();
  const [toggle, close] = panel.querySelectorAll("button");
  expect(toggle?.getAttribute("aria-label")).toBe("Expand system busyness");
  expect(pointer(toggle!, "pointerdown")).toBe(true);
  expect(pointer(header, "pointerdown", { button: 2 })).toBe(true);
  toggle?.click();
  close?.click();
  expect(host.toggled).toHaveBeenCalledOnce();
  expect(host.closed).toHaveBeenCalledOnce();
  pointer(header, "pointerdown");
  host.mode.set("expanded");
  TestBed.tick();
  expect(vi.getTimerCount()).toBe(1);
  fixture.destroy();
  expect(vi.getTimerCount()).toBe(0);
  const style = panel.style.cssText;
  pointer(panel, "pointermove", { clientX: 200 });
  window.dispatchEvent(new Event("resize"));
  expect(panel.style.cssText).toBe(style);
  expect(localStorage.getItem(KEY)).toBeNull();
});

it("moves into its new size once, except with reduced motion", async () => {
  const { host, settle } = mount();
  await settle();
  expect(animate).not.toHaveBeenCalled();
  host.mode.set("expanded");
  await settle();
  expect(animate).toHaveBeenCalledOnce();
  animate.mockClear();
  reducedMotion = true;
  host.mode.set("minimized");
  await settle();
  expect(animate).not.toHaveBeenCalled();
});
