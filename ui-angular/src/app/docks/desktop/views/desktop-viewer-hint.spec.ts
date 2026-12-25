import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { DesktopViewerHint } from "./desktop-viewer-hint";
import "../testing/register-texts";

@Component({
  imports: [DesktopViewerHint],
  template: `
    @if (shown()) {
      <div #stage class="stage">
        <div class="desktop-surface"><canvas></canvas></div>
        <span
          [appDesktopViewerHint]="stage"
          [active]="active()"
          [fullscreen]="fullscreen()"
        ></span>
      </div>
    }
  `,
})
class Host {
  readonly shown = signal(true);
  readonly active = signal(true);
  readonly fullscreen = signal(true);
}

// From desktop-panel-status.test.tsx of ui/src.
it("retires the fullscreen viewer pointer position when presentation changes", () => {
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  TestBed.tick();
  const root: HTMLElement = fixture.nativeElement;
  const stage = root.querySelector<HTMLElement>(".stage")!;
  const canvas = root.querySelector("canvas")!;
  vi.spyOn(stage, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
  vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
  const hint = stage.querySelector<HTMLElement>(".desktop-viewer-hint")!;
  const positioned = () => hint.dataset["positioned"];
  const move = (clientX = 50) => {
    stage.dispatchEvent(new MouseEvent("pointermove", { clientX, clientY: 50, bubbles: true }));
    TestBed.tick();
  };
  const set = (change: () => void) => {
    change();
    TestBed.tick();
  };

  expect(hint.textContent).toBe("Click to take control");
  move();
  expect(positioned()).toBe("true");
  expect(hint.style.left).not.toBe("");
  set(() => host.active.set(false));
  expect(positioned()).toBe("false");
  move();
  expect(positioned()).toBe("false");
  set(() => host.active.set(true));
  expect(positioned()).toBe("false");
  move();
  expect(positioned()).toBe("true");
  set(() => host.fullscreen.set(false));
  expect(positioned()).toBe("false");
  expect(hint.style.left).toBe("");
  set(() => host.fullscreen.set(true));
  move(150);
  expect(positioned()).toBe("false");
  move();
  stage.dispatchEvent(new Event("pointerleave"));
  TestBed.tick();
  expect(positioned()).toBe("false");

  set(() => host.shown.set(false));
  move();
  expect(positioned()).toBe("false");
});
