import { Component, inject, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished, vi } from "vitest";
import { startApp, type StartupAppOptions } from "../../../core/bootstrap/testing/startup-app";
import { createFrameView } from "../frame-view";
import { ResizableDivider } from "../resizable-divider.directive";
import { ShellPartElement } from "../shell-element.directive";
import { ShellFrame } from "../shell-frame";
import { createSidebarResize } from "../sidebar-resize";

@Component({
  selector: "openclaw-app-shell",
  imports: [ResizableDivider, ShellPartElement],
  providers: [ShellFrame],
  template: `
    <div class="shell" shellPart="shellElement" [class]="shown.shellClasses()">
      <div class="open-drawer" tabindex="0"></div>
      <div shellPart="navBackdropElement"></div>
      <div class="shell-nav" shellPart="navDrawerElement" tabindex="-1">
        <div class="first-link" tabindex="0"></div>
      </div>
      @if (resize.available()) {
        <div
          resizableDivider
          [measureSize]="resize.width"
          [splitRatio]="resize.ratio()"
          [minRatio]="resize.minRatio()"
          [maxRatio]="resize.maxRatio()"
          (resizeStarted)="resize.start()"
          (resized)="resize.resize($event)"
          (resizeEnded)="resize.end()"
        ></div>
      }
      <main class="content" shellPart="contentElement" tabindex="-1"></main>
      <div class="toast" shellPart="toastElement"></div>
    </div>
  `,
})
class TestShell {
  readonly frame = inject(ShellFrame);
  readonly shown = createFrameView(this.frame);
  readonly resize = createSidebarResize(this.frame);
}

@Component({ imports: [TestShell], template: "<openclaw-app-shell />" })
class TestRoot {
  readonly shell = viewChild.required(TestShell);
}

let deliverResize: ResizeObserverCallback | undefined;

class StubResizeObserver implements ResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    deliverResize = callback;
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/** jsdom does not lay out, so nothing would be visible, and it has no transitions. */
export function stubLayout() {
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
  const names = ["checkVisibility", "getAnimations"] as const;
  const before = names.map((name) => Object.getOwnPropertyDescriptor(Element.prototype, name));
  Object.defineProperty(Element.prototype, "checkVisibility", {
    configurable: true,
    value: () => true,
  });
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
  });
  onTestFinished(() => {
    names.forEach((name, index) => {
      const descriptor = before[index];
      if (descriptor) {
        Object.defineProperty(Element.prototype, name, descriptor);
      } else {
        Reflect.deleteProperty(Element.prototype, name);
      }
    });
  });
}

/** Test support only. The frame around an empty page, in the real application. */
export async function mountFrame(
  url: string,
  options: StartupAppOptions & { mobile?: boolean } = {},
) {
  const app = startApp(url, options);
  stubLayout();
  let mobile = options.mobile ?? false;
  const lists = new Set<EventTarget>();
  vi.stubGlobal("matchMedia", (media: string) => {
    const list = Object.assign(new EventTarget(), { media });
    lists.add(list);
    return Object.defineProperty(list, "matches", {
      get: () => mobile && media.includes("max-width: 768px"),
    });
  });
  const fixture = TestBed.createComponent(TestRoot);
  await fixture.whenStable();
  const { frame, shown, resize } = fixture.componentInstance.shell();
  const find = (selector: string) => {
    const element = frame.element.querySelector<HTMLElement>(selector);
    if (!element) {
      throw new Error(`Missing ${selector}`);
    }
    return element;
  };
  return {
    ...app,
    fixture,
    frame,
    shown,
    resize,
    find,
    /** The width of the page, next to panels, in a shell of `shellWidth`. */
    resizeContent(width: number, shellWidth: number) {
      Object.defineProperty(find(".shell"), "clientWidth", {
        configurable: true,
        value: shellWidth,
      });
      const target = find(".content");
      const size = [{ inlineSize: width, blockSize: 0 }];
      const contentRect = new DOMRect(0, 0, width, 0);
      const observer = new StubResizeObserver(deliverResize ?? (() => undefined));
      deliverResize?.(
        [
          {
            target,
            contentRect,
            borderBoxSize: size,
            contentBoxSize: size,
            devicePixelContentBoxSize: size,
          },
        ],
        observer,
      );
    },
    /** Crosses the breakpoint between the drawer and the column. */
    async setMobile(next: boolean) {
      mobile = next;
      for (const list of lists) {
        list.dispatchEvent(new Event("change"));
      }
      await fixture.whenStable();
    },
  };
}

export function press(
  key: string,
  init: KeyboardEventInit = {},
  target: EventTarget = document.body,
) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

const macos = navigator.platform.startsWith("Mac");
/** Command or Control with a letter. */
export const pressMod = (letter: string, target?: EventTarget) =>
  press(letter, { code: `Key${letter.toUpperCase()}`, ctrlKey: !macos, metaKey: macos }, target);
