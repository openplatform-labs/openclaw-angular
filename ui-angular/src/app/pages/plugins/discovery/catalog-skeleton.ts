import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { observeResize } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

/** The outline of one card, as a child of a `.plugin-catalog-grid`. */
@Component({
  selector: "div[appCatalogSkeletonCard]",
  template: `
    <div class="plugin-catalog-row__main">
      <span class="skeleton plugin-catalog-card__skeleton-art"></span>
      <span class="plugin-catalog-row__text">
        <span class="skeleton plugin-catalog-card__skeleton-title"></span>
        <span class="skeleton plugin-catalog-card__skeleton-line"></span>
      </span>
      <span class="skeleton plugin-catalog-card__skeleton-action"></span>
    </div>
  `,
  styleUrls: ["./catalog-row.css", "./catalog-skeleton.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-catalog-card plugin-catalog-card--skeleton", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogSkeletonCard {}

/** For `@for`: as many entries as there are outlines. */
export const outlines = (count: number) => Array.from({ length: count }, (_, at) => at);

/** A catalog that is on its way: `cards` outlines, or as many as fill the window. */
@Component({
  selector: "app-plugin-catalog-skeleton",
  imports: [CatalogSkeletonCard, TranslatePipe],
  template: `
    <div
      #grid
      class="plugin-catalog-grid plugin-catalog-grid--skeleton"
      role="status"
      aria-busy="true"
      [attr.aria-label]="label() ?? ('common.loading' | t)"
    >
      @for (card of shown(); track card) {
        <div appCatalogSkeletonCard></div>
      }
    </div>
  `,
  styleUrl: "./catalog-grid.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCatalogSkeleton {
  readonly label = input<string>();
  readonly cards = input<number>();

  private readonly grid = viewChild.required<ElementRef<HTMLElement>>("grid");
  private readonly filling = signal(8);
  protected readonly shown = computed(() => outlines(this.cards() ?? this.filling()));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const window = inject(DOCUMENT).defaultView;
    const destroyRef = inject(DestroyRef);
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => this.fill());
    };
    afterRenderEffect({ read: () => (this.cards() === undefined ? this.fill() : undefined) });
    afterNextRender(() => {
      if (this.cards() !== undefined) {
        return;
      }
      const stop = observeResize([host.closest(".plugin-catalog-results") ?? host], schedule);
      window?.addEventListener("resize", schedule);
      destroyRef.onDestroy(() => {
        cancelAnimationFrame(frame);
        stop();
        window?.removeEventListener("resize", schedule);
      });
    });
  }

  private fill(): void {
    const grid = this.grid().nativeElement;
    const height = grid.querySelector(".plugin-catalog-card")?.getBoundingClientRect().height;
    if (!height) {
      return;
    }
    const style = getComputedStyle(grid);
    const columns = style.gridTemplateColumns.split(" ").length;
    const gap = Number.parseFloat(style.rowGap) || 0;
    const remaining = innerHeight - Math.max(0, grid.getBoundingClientRect().top);
    this.filling.set(Math.max(1, Math.ceil((remaining + gap) / (height + gap))) * columns);
  }
}
