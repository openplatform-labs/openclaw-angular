import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import { observeResize } from "@ui/lib/reactive/observers.ts";

/**
 * One line of text that fades out at the end when it is too long, and moves to its end while the
 * mouse or the keyboard focus is on the row around it: `host`, the closest `.session-row-host`, or
 * else the parent. From ui/src/lib/hover-marquee.ts, without its looping and stationary forms.
 */
@Component({
  selector: "app-hover-marquee",
  template: `<span #text class="hover-marquee__text"><ng-content /></span>`,
  styles: `
    .hover-marquee {
      --hover-marquee-fade-width: 12px;
      --hover-marquee-fade-direction: to right;

      display: block;
      overflow: hidden;
      text-align: start;
      white-space: nowrap;
    }

    .hover-marquee:dir(rtl) {
      --hover-marquee-fade-direction: to left;
    }

    .hover-marquee__text {
      display: inline-block;
      width: max-content;
      transform: translateX(0);
      transition: transform 180ms ease-out;
    }

    .hover-marquee--overflowing {
      mask-image: linear-gradient(
        var(--hover-marquee-fade-direction),
        black calc(100% - var(--hover-marquee-fade-width)),
        transparent
      );
    }

    .hover-marquee--scrolling {
      mask-image: linear-gradient(
        to right,
        transparent,
        black var(--hover-marquee-fade-width),
        black calc(100% - var(--hover-marquee-fade-width)),
        transparent
      );
    }

    .hover-marquee--scrolling > .hover-marquee__text {
      transform: translateX(var(--hover-marquee-shift, 0));
      transition-duration: var(--hover-marquee-duration, 600ms);
      transition-timing-function: linear;
    }

    @media (prefers-reduced-motion: reduce) {
      .hover-marquee > .hover-marquee__text {
        transform: none;
        transition: none;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "hover-marquee" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoverMarquee {
  /** The row, when it is neither of the two that are found by themselves. Read once. */
  readonly host = input<HTMLElement>();
  /** How long the mouse rests on the row first, in ms. */
  readonly delay = input(500);
  /** In px per second. */
  readonly speed = input(40);

  private readonly label = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly text = viewChild.required<ElementRef<HTMLElement>>("text");
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const stops: (() => void)[] = [];
    afterNextRender(() => {
      const row =
        this.host() ?? this.label.closest(".session-row-host") ?? this.label.parentElement;
      if (row instanceof HTMLElement) {
        stops.push(
          listen(row, "pointerenter", () => this.start()),
          listen(row, "focusin", () => this.start()),
          listen(row, "pointerleave", () => this.leave(row)),
          listen(row, "focusout", () => this.leave(row)),
        );
      }
      stops.push(observeResize([this.label, this.text().nativeElement], () => this.measure()));
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
      stops.forEach((stop) => stop());
    });
  }

  private measure(): number {
    const { label } = this;
    const overflow = this.text().nativeElement.scrollWidth - label.clientWidth;
    const isClipped =
      label.clientWidth > 0 && overflow > 1 && getComputedStyle(label).whiteSpace === "nowrap";
    label.classList.toggle("hover-marquee--overflowing", isClipped);
    if (!isClipped) {
      this.stop();
    }
    return isClipped ? overflow : 0;
  }

  private start(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const overflow = this.measure();
      if (overflow === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }
      const style = getComputedStyle(this.label);
      const fade = Number.parseFloat(style.getPropertyValue("--hover-marquee-fade-width")) || 0;
      const distance = overflow + fade;
      const shift = style.direction === "rtl" ? distance : -distance;
      this.label.style.setProperty("--hover-marquee-shift", `${shift}px`);
      this.label.style.setProperty(
        "--hover-marquee-duration",
        `${(distance / this.speed()) * 1000}ms`,
      );
      this.label.classList.add("hover-marquee--scrolling");
    }, this.delay());
  }

  private leave(row: HTMLElement): void {
    if (!row.matches(":hover, :focus-within")) {
      this.stop();
    }
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.label.classList.remove("hover-marquee--scrolling");
  }
}
