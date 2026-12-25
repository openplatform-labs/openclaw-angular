import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  type TemplateRef,
} from "@angular/core";
import {
  defaultRangeExtractor,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
  type VirtualItem,
} from "@tanstack/virtual-core";
import { revealInScrollRegion } from "@ui/components/scroll-state.ts";
import type { PickerList } from "./picker-list.directive";
import type { PickerOption, PickerRowContext } from "./picker-types";

/** A line of text below the label. */
const EXTRA_LINE = 16;

/**
 * Only the options in view, of a list with many. The option that is highlighted is always in the
 * document, because the focused element names it. `row` has to set `data-index` and the offset.
 */
@Component({
  selector: "app-picker-window",
  imports: [NgTemplateOutlet],
  template: `
    @for (item of rows(); track item.$implicit.value) {
      <ng-container [ngTemplateOutlet]="row()" [ngTemplateOutletContext]="item" />
    }
  `,
  host: { class: "picker-select__window", "[style.height.px]": "height()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickerWindow<Option extends PickerOption> {
  readonly options = input.required<readonly Option[]>();
  readonly active = input.required<string | null>();
  /** The list around it, which scrolls. */
  readonly list = input.required<PickerList>();
  readonly row = input.required<TemplateRef<PickerRowContext<Option>>>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly measured = signal<{
    readonly options: readonly Option[];
    readonly items: readonly VirtualItem[];
    readonly height: number;
  }>({ options: [], items: [], height: 0 });
  private current: readonly Option[] = [];
  private readonly virtualizer = new Virtualizer<HTMLElement, HTMLElement>({
    count: 0,
    getScrollElement: () => this.list().element,
    estimateSize: () => 0,
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    overscan: 5,
    useAnimationFrameWithResizeObserver: true,
    onChange: () => this.publish(),
  });

  protected readonly height = computed(() => this.measured().height);
  protected readonly rows = computed((): PickerRowContext<Option>[] => {
    const { options, items } = this.measured();
    return items.flatMap(({ index, start }) => {
      const option = options[index];
      return option ? [{ $implicit: option, window: { index, count: options.length, start } }] : [];
    });
  });

  constructor() {
    afterRenderEffect(() => this.layOut(this.options(), this.active()));
    let revealed: readonly unknown[] = [];
    afterRenderEffect(() => {
      this.rows();
      const active = this.active();
      const { options } = this.measured();
      const elements = [...this.host.querySelectorAll<HTMLElement>("[data-index]")];
      elements.forEach((element) => this.virtualizer.measureElement(element));
      const target = elements.find((element) => element.dataset["value"] === active);
      if (!target || (revealed[0] === options && revealed[1] === active)) {
        return;
      }
      revealed = [options, active];
      if (!this.list().pointing()) {
        revealInScrollRegion(this.list().element, target);
      }
    });
    const unmount = this.virtualizer._didMount();
    inject(DestroyRef).onDestroy(unmount);
  }

  private layOut(options: readonly Option[], active: string | null): void {
    const style = getComputedStyle(this.list().element);
    const px = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
    const line = px("--menu-item-height") || 32;
    const activeIndex = options.findIndex((option) => option.value === active);
    this.current = options;
    this.virtualizer.setOptions({
      ...this.virtualizer.options,
      count: options.length,
      gap: px("--menu-item-gap"),
      estimateSize: (index) => {
        const option = options[index];
        return line + (option?.description ? EXTRA_LINE : 0);
      },
      getItemKey: (index) => options[index]?.value ?? index,
      rangeExtractor: (range) =>
        [
          ...new Set([...defaultRangeExtractor(range), ...(activeIndex < 0 ? [] : [activeIndex])]),
        ].toSorted((a, b) => a - b),
    });
    this.virtualizer._willUpdate();
    this.publish();
  }

  private publish(): void {
    this.measured.set({
      options: this.current,
      items: this.virtualizer.getVirtualItems(),
      height: this.virtualizer.getTotalSize(),
    });
  }
}
