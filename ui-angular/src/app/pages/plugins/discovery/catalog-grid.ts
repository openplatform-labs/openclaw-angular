import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  contentChild,
  Directive,
  ElementRef,
  inject,
  input,
  TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import { CatalogMeasure } from "./catalog-measure.directive";
import { createCatalogWindow } from "./catalog-window";

/** One card of a PluginCatalogGrid, with the item as `$implicit`. */
@Directive({ selector: "ng-template[appCatalogCard]" })
export class CatalogCardTemplate<T> {
  /** Only gives `let-` its type. */
  readonly items = input<readonly T[]>([], { alias: "appCatalogCard" });
  readonly template = inject<TemplateRef<{ $implicit: T }>>(TemplateRef);

  static ngTemplateContextGuard<T>(
    _directive: CatalogCardTemplate<T>,
    context: unknown,
  ): context is { $implicit: T } {
    return true;
  }
}

/** The first cards of a category: whole rows, and less of them on a phone. */
@Component({
  selector: "div[appCatalogShelf]",
  template: "<ng-content />",
  styleUrls: ["./catalog-grid.css", "./catalog-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-catalog-grid plugin-catalog-shelf" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogShelf {}

/**
 * A list of catalog cards in columns:
 *
 *     <app-plugin-catalog-grid [items]="plugins()">
 *       <ng-template [appCatalogCard]="plugins()" let-plugin>
 *         <article appPluginCatalogCard [plugin]="plugin" …></article>
 *       </ng-template>
 *     </app-plugin-catalog-grid>
 *
 * More than 60 items are drawn as they scroll into view, if the card marks its content with
 * `.plugin-catalog-card__content`. `--catalog-row-columns` is the number of columns.
 */
@Component({
  selector: "app-plugin-catalog-grid",
  imports: [CatalogMeasure, NgTemplateOutlet],
  template: `
    @for (entry of window.items(); track entry.item.id) {
      <div
        class="plugin-catalog-window-item"
        role="listitem"
        [appCatalogMeasure]="entry.item.id"
        [appCatalogMeasureIn]="window"
        [attr.aria-posinset]="entry.position"
        [attr.aria-setsize]="items().length"
        [style.position]="entry.place ? 'absolute' : null"
        [style.top]="entry.place?.top"
        [style.inset-inline-start]="entry.place?.start"
        [style.width]="entry.place?.width"
        [style.height]="entry.place?.height"
        (focusin)="focusItem(entry.item.id)"
      >
        <ng-container
          [ngTemplateOutlet]="card().template"
          [ngTemplateOutletContext]="{ $implicit: entry.item }"
        />
      </div>
    }
  `,
  styleUrls: ["./catalog-grid.css", "./catalog-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "plugin-catalog-grid",
    role: "list",
    "[class.plugin-catalog-grid--windowed]": "window.windowed()",
    "[style.height.px]": "window.windowed() ? window.height() : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCatalogGrid<T extends { readonly id: string }> {
  readonly items = input.required<readonly T[]>();
  protected readonly card = contentChild.required<CatalogCardTemplate<T>>(CatalogCardTemplate);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly window = createCatalogWindow(() => this.items(), {
    grid: () => this.element,
    around: () => this.element.closest(".plugin-catalog-results__body, .plugin-catalog-results"),
  });
  private readonly view = inject(ChangeDetectorRef);

  /** The neighbours are drawn at once, before a quick second Tab looks for them. */
  protected focusItem(id: string): void {
    this.window.focusItem(id);
    if (this.window.windowed()) {
      this.view.detectChanges();
    }
  }
}
