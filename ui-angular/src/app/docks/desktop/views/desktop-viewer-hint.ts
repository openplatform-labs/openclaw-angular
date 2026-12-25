import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  type OnInit,
} from "@angular/core";
import { desktopCanvas } from "@ui/components/desktop/desktop-client.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

type Point = { readonly x: number; readonly y: number };

/**
 * Says that a click takes control. In the panel it stands in a corner, over the whole screen it
 * follows the pointer inside of the picture. Decoration: the button below has the same name.
 */
@Component({
  selector: "span[appDesktopViewerHint]",
  imports: [TranslatePipe],
  template: `{{ "desktop.clickToTakeControl" | t }}`,
  host: {
    class: "desktop-viewer-hint",
    "aria-hidden": "true",
    "[attr.data-active]": "active()",
    "[attr.data-fullscreen]": "fullscreen()",
    "[attr.data-positioned]": "point() !== null",
    "[style.left.px]": "position()?.x",
    "[style.top.px]": "position()?.y",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopViewerHint implements OnInit {
  readonly stage = input.required<HTMLElement>({ alias: "appDesktopViewerHint" });
  readonly active = input.required<boolean>();
  readonly fullscreen = input.required<boolean>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly followsPointer = computed(() => this.active() && this.fullscreen());
  protected readonly point = linkedSignal<boolean, Point | null>({
    source: this.followsPointer,
    computation: () => null,
  });
  protected readonly position = computed(() => (this.fullscreen() ? this.point() : null));

  ngOnInit(): void {
    const stage = this.stage();
    const stops = [
      listen(stage, "pointermove", (event) => this.follow(event, stage)),
      listen(stage, "pointerleave", () => this.point.set(null)),
    ];
    this.destroyRef.onDestroy(() => stops.forEach((stop) => stop()));
  }

  private follow(event: PointerEvent, stage: HTMLElement): void {
    if (!this.followsPointer()) {
      return;
    }
    const canvas = desktopCanvas(stage);
    if (!canvas) {
      this.point.set(null);
      return;
    }
    const remote = canvas.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    const left = Math.max(remote.left, frame.left);
    const right = Math.min(remote.right, frame.right);
    const top = Math.max(remote.top, frame.top);
    const bottom = Math.min(remote.bottom, frame.bottom);
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) {
      this.point.set(null);
      return;
    }
    const { offsetWidth, offsetHeight } = this.element;
    this.point.set({
      x: Math.max(left + 8, Math.min(x + 16, right - offsetWidth - 8)) - frame.left,
      y: Math.max(top + 8, Math.min(y + 18, bottom - offsetHeight - 8)) - frame.top,
    });
  }
}
