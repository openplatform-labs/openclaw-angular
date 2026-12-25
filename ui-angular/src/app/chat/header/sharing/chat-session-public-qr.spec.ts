import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChatSessionPublicQr } from "./chat-session-public-qr";

// The cases of ui/src/pages/chat/components/chat-session-public-qr.browser.test.tsx.

const URL_VALUE = "https://example.com/chat/openclaw/demo";

@Component({
  imports: [ChatSessionPublicQr],
  template: `<app-chat-session-public-qr [url]="url()" />`,
})
class Host {
  readonly url = signal(URL_VALUE);
}

const decode = vi.fn<() => Promise<void>>();
let observers: { targets: Set<Element>; deliver: ResizeObserverCallback }[];
let pictures: number;
let fixture: ComponentFixture<Host>;
let host: HTMLElement;

const claw = () => host.querySelector("img");
const plain = () => host.querySelector("svg.qr-code");

async function settle() {
  await fixture.whenStable();
  await vi.dynamicImportSettled();
  await fixture.whenStable();
}

/** Gives the place of the code this width, as a panel of another size does. */
async function resize(width: number) {
  for (const { targets, deliver } of observers) {
    const entries = [...targets].map(
      (target) => ({ target, contentRect: { width } }) as unknown as ResizeObserverEntry,
    );
    if (entries.length > 0) {
      deliver(entries, {} as ResizeObserver);
    }
  }
  await settle();
}

beforeEach(async () => {
  observers = [];
  pictures = 0;
  decode.mockReset().mockResolvedValue();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      readonly targets = new Set<Element>();
      constructor(readonly deliver: ResizeObserverCallback) {
        observers.push(this);
      }
      observe = (target: Element) => this.targets.add(target);
      unobserve = (target: Element) => this.targets.delete(target);
      disconnect = () => this.targets.clear();
    },
  );
  // jsdom neither decodes pictures nor draws.
  HTMLImageElement.prototype.decode = decode;
  const context = {
    fillRect: () => undefined,
    drawImage: () => undefined,
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(
    () => `data:image/png;base64,${(pictures += 1)}`,
  );
  fixture = TestBed.createComponent(Host);
  host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  await settle();
});

afterEach(() => {
  fixture.destroy();
  host.remove();
  Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("shows the claw where it fits and a plain code in a narrow panel", async () => {
  expect(host.textContent).toContain("Scan to open the public link on another device.");
  expect(plain()?.getAttribute("aria-label")).toBe("QR code for the public link");
  expect(claw()).toBeNull();

  await resize(240);
  expect(claw()?.getAttribute("src")).toBe("data:image/png;base64,1");
  expect(claw()?.alt).toBe("Claw QR code for the public link");
  expect(plain()).toBeNull();

  await resize(200);
  expect(claw()).toBeNull();
  expect(plain()).not.toBeNull();
  await resize(240);
  expect(claw()?.getAttribute("src")).toBe("data:image/png;base64,2");
});

it("never shows the picture of an earlier link", async () => {
  await resize(240);
  const first = claw()?.src;
  const drawing = Promise.withResolvers<void>();
  decode.mockReturnValueOnce(drawing.promise);
  fixture.componentInstance.url.set(`${URL_VALUE}/new`);
  TestBed.tick();
  expect(claw()).toBeNull();
  expect(plain()).not.toBeNull();
  drawing.resolve();
  await settle();
  expect(claw()?.src).toMatch(/^data:image\/png/u);
  expect(claw()?.src).not.toBe(first);
});

it("keeps the plain code when the claw cannot be drawn, and asks for nothing", async () => {
  decode.mockRejectedValue(new Error("Image unavailable"));
  await resize(300);
  expect(decode).toHaveBeenCalledOnce();
  expect(plain()).not.toBeNull();
  expect(host.querySelector("img, button, a[download]")).toBeNull();
});

it("stops watching its size with the dialog", async () => {
  expect(observers.some(({ targets }) => targets.size > 0)).toBe(true);
  fixture.destroy();
  expect(observers.every(({ targets }) => targets.size === 0)).toBe(true);
});
