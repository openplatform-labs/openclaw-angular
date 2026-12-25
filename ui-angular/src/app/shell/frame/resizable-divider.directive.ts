import {
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  numberAttribute,
  output,
  signal,
  type OnDestroy,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createPointerDrag } from "../../core/adapters/pointer-drag";

const percent = (ratio: number) => Math.round(ratio * 100);

/**
 * Moves the border between two areas with the pointer or the arrow keys. Ratios are the share of
 * the area before the divider.
 */
@Directive({
  selector: "[resizableDivider]",
  exportAs: "resizableDivider",
  host: {
    role: "separator",
    tabindex: "0",
    "[attr.aria-valuemin]": "percent(minRatio())",
    "[attr.aria-valuemax]": "percent(maxRatio())",
    "[attr.aria-valuenow]": "percent(shownRatio())",
    "[attr.aria-label]": "ariaLabel()",
    "[attr.aria-orientation]": "orientation()",
    "[class.dragging]": "dragging()",
    "(pointerdown)": "startDrag($event)",
    "(keydown)": "resizeByKey($event)",
  },
})
export class ResizableDivider implements OnDestroy {
  readonly splitRatio = input(0.6, { transform: numberAttribute });
  readonly minRatio = input(0.4, { transform: numberAttribute });
  readonly maxRatio = input(0.7, { transform: numberAttribute });
  readonly label = input("");
  readonly orientation = input<"vertical" | "horizontal">("vertical");
  /** The ratio on screen, where the layout may differ from `splitRatio`. */
  readonly measureRatio = input<(() => number) | undefined>();
  /** The size that a ratio of 1 stands for. By default that of both neighbours together. */
  readonly measureSize = input<(() => number) | undefined>();

  /** Only for the pointer. The keyboard sends `resized` and `resizeEnded`. */
  readonly resizeStarted = output();
  readonly resized = output<number>();
  readonly resizeEnded = output<number>();

  readonly dragging = signal(false);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #drag = createPointerDrag();
  readonly #preview = signal<{ for: number; ratio: number } | null>(null);
  protected readonly percent = percent;
  protected readonly ariaLabel = computed(() => this.label() || t("common.resizeSplitView"));
  protected readonly shownRatio = computed(() => {
    const preview = this.#preview();
    return preview && preview.for === this.splitRatio() ? preview.ratio : this.splitRatio();
  });

  #startPosition = 0;
  #startRatio = 0;
  #size = 0;
  #ratio = 0;
  #position: number | null = null;
  #frame = 0;

  /** Before the listeners of the outputs are gone, so that the last width is kept. */
  ngOnDestroy(): void {
    this.#drag.cancel();
  }

  protected startDrag(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    const size = this.#measureSize();
    const finish = () => this.#finishDrag();
    if (
      size <= 0 ||
      !this.#drag.start(event, this.#host, {
        move: (move) => this.#follow(move),
        end: finish,
        cancel: finish,
      })
    ) {
      return;
    }
    this.#startPosition = this.#positionOf(event);
    this.#startRatio = this.#ratio = this.#currentRatio();
    this.#size = size;
    this.dragging.set(true);
    event.preventDefault();
    this.resizeStarted.emit();
  }

  protected resizeByKey(event: KeyboardEvent): void {
    const horizontal = this.orientation() === "horizontal";
    const step = event.shiftKey ? 0.05 : 0.02;
    let ratio: number;
    switch (event.key) {
      case horizontal ? "ArrowUp" : "ArrowLeft":
        ratio = this.#currentRatio() - step;
        break;
      case horizontal ? "ArrowDown" : "ArrowRight":
        ratio = this.#currentRatio() + step;
        break;
      case "Home":
        ratio = this.minRatio();
        break;
      case "End":
        ratio = this.maxRatio();
        break;
      default:
        return;
    }
    event.preventDefault();
    this.resizeEnded.emit(this.#resize(ratio));
  }

  #follow(event: PointerEvent): void {
    this.#position = this.#positionOf(event);
    this.#frame ||= requestAnimationFrame(() => this.#flush());
  }

  #flush(): void {
    this.#frame = 0;
    const position = this.#position;
    this.#position = null;
    if (position !== null) {
      this.#ratio = this.#resize(this.#startRatio + (position - this.#startPosition) / this.#size);
    }
  }

  #finishDrag(): void {
    cancelAnimationFrame(this.#frame);
    this.#flush();
    this.dragging.set(false);
    this.resizeEnded.emit(this.#clamp(this.#ratio));
  }

  #resize(ratio: number): number {
    const next = this.#clamp(ratio);
    this.#preview.set({ for: this.splitRatio(), ratio: next });
    this.resized.emit(next);
    return next;
  }

  #clamp(ratio: number): number {
    return Math.max(this.minRatio(), Math.min(this.maxRatio(), ratio));
  }

  #currentRatio(): number {
    const measured = this.measureRatio()?.();
    return measured !== undefined && Number.isFinite(measured)
      ? this.#clamp(measured)
      : this.splitRatio();
  }

  #measureSize(): number {
    const measured = this.measureSize()?.() ?? 0;
    if (measured > 0) {
      return measured;
    }
    const dimension = this.orientation() === "horizontal" ? "height" : "width";
    const sizeOf = (element: Element | null) => element?.getBoundingClientRect()[dimension] ?? 0;
    const { previousElementSibling, nextElementSibling, parentElement } = this.#host;
    return sizeOf(previousElementSibling) + sizeOf(nextElementSibling) || sizeOf(parentElement);
  }

  #positionOf(event: PointerEvent): number {
    return this.orientation() === "horizontal" ? event.clientY : event.clientX;
  }
}
