import {
  afterNextRender,
  booleanAttribute,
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

/** The part of a loop in which the text goes to its end, as in the keyframes. */
const LOOP_TRAVEL = 0.4;

/**
 * One line of text that fades out at the end when it is too long, and moves to its end while the
 * mouse or the keyboard focus is on the row around it: `host`, the closest `.session-row-host`, or
 * else the parent. With `loop` it goes back and forth until then, and `stationary` text only fades
 * out. From ui/src/lib/hover-marquee.ts.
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

    .hover-marquee--loop {
      --hover-marquee-fade-width: 20px;
    }

    .hover-marquee--loop > .hover-marquee__text {
      transition: none;
    }

    .hover-marquee--loop.hover-marquee--scrolling {
      animation: hover-marquee-loop-fade var(--hover-marquee-duration) linear infinite;
    }

    .hover-marquee--loop.hover-marquee--scrolling > .hover-marquee__text {
      animation: hover-marquee-loop var(--hover-marquee-duration) linear infinite;
    }

    @keyframes hover-marquee-loop {
      0%,
      90%,
      100% {
        transform: translateX(0);
      }

      40%,
      50% {
        transform: translateX(var(--hover-marquee-shift));
      }
    }

    @keyframes hover-marquee-loop-fade {
      0%,
      90%,
      100% {
        mask-image: linear-gradient(
          var(--hover-marquee-fade-direction),
          black calc(100% - var(--hover-marquee-fade-width)),
          transparent
        );
      }

      1%,
      39%,
      51%,
      89% {
        mask-image: linear-gradient(
          var(--hover-marquee-fade-direction),
          transparent,
          black var(--hover-marquee-fade-width),
          black calc(100% - var(--hover-marquee-fade-width)),
          transparent
        );
      }

      40%,
      50% {
        mask-image: linear-gradient(
          var(--hover-marquee-fade-direction),
          transparent,
          black var(--hover-marquee-fade-width)
        );
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .hover-marquee.hover-marquee,
      .hover-marquee.hover-marquee > .hover-marquee__text {
        transform: none;
        transition: none;
        animation: none;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "hover-marquee",
    "[class.hover-marquee--loop]": "loop()",
    "[attr.dir]": 'loop() ? "auto" : null',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoverMarquee {
  /** The row, when it is neither of the two that are found by themselves. Read once. */
  readonly host = input<HTMLElement>();
  /** How long the mouse rests on the row first, in ms. */
  readonly delay = input(500);
  /** In px per second. */
  readonly speed = input(40);
  /** Goes to the end and back again and again. Read as text on its own, in its own direction. */
  readonly loop = input(false, { transform: booleanAttribute });
  /** Never moves. Read once. */
  readonly stationary = input(false, { transform: booleanAttribute });

  private readonly label = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly text = viewChild.required<ElementRef<HTMLElement>>("text");
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const stops: (() => void)[] = [];
    afterNextRender(() => {
      const row =
        this.host() ?? this.label.closest(".session-row-host") ?? this.label.parentElement;
      if (row instanceof HTMLElement && !this.stationary()) {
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
      label.clientWidth > 0 &&
      overflow > (this.loop() ? 0 : 1) &&
      getComputedStyle(label).whiteSpace === "nowrap";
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
      const distance = this.loop() ? overflow : overflow + fade;
      const travel = this.loop() ? distance / LOOP_TRAVEL : distance;
      const shift = style.direction === "rtl" ? distance : -distance;
      this.label.style.setProperty("--hover-marquee-shift", `${shift}px`);
      this.label.style.setProperty(
        "--hover-marquee-duration",
        `${(travel / this.speed()) * 1000}ms`,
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
