import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { foldSearchText as fold, matchFoldedQuery } from "@ui/lib/text-match.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../shared/floating/popover";
import { SessionOwnerChip } from "../../shared/identity/session-owner-chip";
import { Checkbox } from "../../shared/ui/checkbox";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { authorName, type DashboardAuthorOption, type GalleryHandlers } from "./gallery-data";

/** Shorter lists are read faster than searched. */
const SEARCHABLE_FROM = 8;

/** The authors of the dashboards, to choose whose are shown: the reader and the chosen ones first. */
@Component({
  selector: "app-dashboard-author-filter",
  imports: [
    Checkbox,
    IconButton,
    IconDirective,
    Popover,
    PopoverBody,
    PopoverTrigger,
    SessionOwnerChip,
    TranslatePipe,
  ],
  template: `
    <button
      appIconButton
      class="dashboards-tools__trigger"
      [class.active]="selected().length > 0"
      [icon]="filterIcon"
      [label]="'dashboardsPage.filterByAuthor' | t"
      [appPopoverTrigger]="popover"
    ></button>
    <app-popover
      #popover
      transient
      panelId="dashboards-author-filter"
      panelClass="dashboards-authors"
      placement="bottom-end"
      [label]="'dashboardsPage.filterByAuthor' | t"
      (afterHide)="query.set('')"
    >
      <ng-template appPopoverBody>
        @if (authors().length > searchableFrom) {
          <div class="dashboards-authors__search">
            <span aria-hidden="true"><svg [appIcon]="searchIcon"></svg></span>
            <input
              type="search"
              autocomplete="off"
              spellcheck="false"
              autofocus
              #search
              [placeholder]="'dashboardsPage.filterAuthors' | t"
              [attr.aria-label]="'dashboardsPage.filterAuthors' | t"
              [value]="query()"
              (input)="query.set(search.value)"
            />
            @if (selected().length > 0) {
              <button type="button" class="dashboards-authors__clear" (click)="clear(search)">
                {{ "dashboardsPage.clearAuthors" | t }}
              </button>
            }
          </div>
        } @else if (selected().length > 0) {
          <div class="dashboards-authors__bar">
            <button type="button" class="dashboards-authors__clear" (click)="clear(list)">
              {{ "dashboardsPage.clearAuthors" | t }}
            </button>
          </div>
        }
        <div
          #list
          class="dashboards-authors__list"
          role="group"
          tabindex="-1"
          [attr.aria-label]="'dashboardsPage.filterByAuthor' | t"
        >
          @for (row of rows(); track row.author.id) {
            <app-checkbox
              #box
              class="dashboards-authors__row"
              [class.dashboards-authors__row--after-pinned]="row.afterPinned"
              [checked]="row.picked"
              (checkedChange)="toggle(row.author.id, box)"
            >
              <span class="dashboards-authors__content">
                <openclaw-session-owner-chip [owner]="row.author.avatar" size="row" />
                <span class="dashboards-authors__name"
                  >{{ row.name[0] }}<b>{{ row.name[1] }}</b
                  >{{ row.name[2] }}</span
                >
                <span class="dashboards-authors__count">{{ row.author.count }}</span>
              </span>
            </app-checkbox>
          } @empty {
            <div class="dashboards-authors__none" role="status">
              {{ "dashboardsPage.noAuthorsMatch" | t: { query: query().trim() } }}
            </div>
          }
        </div>
      </ng-template>
    </app-popover>
  `,
  styleUrl: "./styles/author-filter.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardAuthorFilter {
  readonly authors = input.required<readonly DashboardAuthorOption[]>();
  readonly selected = input.required<readonly string[]>();
  readonly selfId = input<string>();
  readonly handlers = input.required<GalleryHandlers>();

  protected readonly searchableFrom = SEARCHABLE_FROM;
  protected readonly filterIcon = iconFor("listFilter");
  protected readonly searchIcon = iconFor("search");
  protected readonly query = signal("");
  private readonly injector = inject(Injector);

  protected readonly rows = computed(() => {
    const query = fold(this.query().trim());
    const selfId = this.selfId();
    const selected = this.selected();
    const matching = this.authors()
      .filter(
        ({ id, label }) =>
          !query ||
          fold(label).includes(query) ||
          (id === selfId && fold(t("dashboardsPage.you")).startsWith(query)),
      )
      .toSorted((left, right) => right.count - left.count || left.label.localeCompare(right.label));
    const self = matching.filter(({ id }) => id === selfId);
    const others = matching.filter(({ id }) => id !== selfId);
    const pinned = [...self, ...others.filter(({ id }) => selected.includes(id))];
    const rest = others.filter(({ id }) => !selected.includes(id));
    return [...pinned, ...rest].map((author, index) => ({
      author,
      picked: selected.includes(author.id),
      afterPinned: index > 0 && index === pinned.length,
      name: this.nameParts(author),
    }));
  });

  /** The name before, within and after what was searched. */
  private nameParts(author: DashboardAuthorOption): readonly [string, string, string] {
    const name = authorName(author, this.selfId());
    const match = author.id === this.selfId() ? null : matchFoldedQuery(name, this.query());
    return match
      ? [name.slice(0, match.start), name.slice(match.start, match.end), name.slice(match.end)]
      : [name, "", ""];
  }

  protected toggle(id: string, box: Checkbox): void {
    const selected = this.selected();
    this.handlers().onFilterChange({
      ownerIds: selected.includes(id)
        ? selected.filter((owner) => owner !== id)
        : [...selected, id],
    });
    // The row moves to its new place, which takes the focus away.
    afterNextRender(() => box.focus({ preventScroll: true }), { injector: this.injector });
  }

  /** The button goes with the last chosen author. */
  protected clear(next: HTMLElement): void {
    this.handlers().onFilterChange({ ownerIds: [] });
    afterNextRender(() => next.focus({ preventScroll: true }), { injector: this.injector });
  }
}
