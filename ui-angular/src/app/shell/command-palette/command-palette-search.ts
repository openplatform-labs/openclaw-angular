import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { CommandPaletteItem } from "@ui/components/command-palette-catalog-search.ts";
import { matchesFilter, type PaletteFilter } from "@ui/components/command-palette-contract.ts";
import { selectItem } from "@ui/components/command-palette-navigation.ts";
import { registerCommandPaletteEnglish } from "@ui/i18n/locales/en-command-palette.ts";
import { isMobileBrowserPlatform } from "@ui/lib/browser-platform.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { createReadState } from "../../pages/new-session/places/read-state";
import { PanelEmptyState } from "../../shared/panel/empty-state";
import { iconFor } from "../../shared/ui/icons";
import { CommandPaletteResult } from "./command-palette-result";
import type { PaletteProps } from "./palette-props";
import { paletteGroups, type PaletteResults } from "./palette-rows";

registerCommandPaletteEnglish();

const FILTERS: readonly PaletteFilter[] = ["all", "sessions", "messages"];

/** What the search found, with what is missing from it and why. */
@Component({
  selector: "app-command-palette-search",
  imports: [CommandPaletteResult, PanelEmptyState, TranslatePipe],
  templateUrl: "./command-palette-search.html",
  styleUrls: ["./styles/command-palette-search.css", "./styles/command-palette-result.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteSearch {
  /** What the list shows. It stays as it was while a task is written. */
  readonly props = input.required<PaletteProps>();
  /** What is true now, for the handlers. */
  readonly palette = input.required<() => PaletteProps>();
  readonly results = input.required<PaletteResults>();
  readonly activeIndex = input.required<number>();

  protected readonly searchIcon = iconFor("search");
  protected readonly mobile = isMobileBrowserPlatform();
  private readonly list = viewChild.required<ElementRef<HTMLElement>>("list");

  protected readonly query = computed(() => this.props().searchQuery.trim());
  protected readonly groups = computed(() => paletteGroups(this.results(), this.props()));
  protected readonly filters = computed(() => {
    const { filter } = this.props();
    const { matches } = this.results();
    return FILTERS.map((id) => ({
      id,
      pressed: id === filter,
      count: matches.filter((item) => matchesFilter(item, id)).length,
    }));
  });
  protected readonly disabled = computed(() => {
    const { draft, searchDebouncing } = this.props();
    return draft.submitting || searchDebouncing;
  });

  private readonly sessionRead = createReadState(() => this.props().sessionSearchRead?.promise);
  private readonly modelRead = createReadState(() => this.props().modelSearchRead?.promise);
  private readonly catalogRead = createReadState(() => this.props().catalogSearchRead?.promise);
  private readonly reading = computed(() => {
    const { catalogSearchPending } = this.props();
    return this.sessionRead().kind === "pending" || (this.query() !== "" && catalogSearchPending);
  });
  protected readonly searching = computed(() => this.props().searchDebouncing || this.reading());

  /** Skills and plugins are missing from the results. Only of interest where they would be. */
  private readonly failedCatalogs = computed(() => {
    const { filter, skillSearchFailed, pluginSearchFailed } = this.props();
    const expected = filter === "all" && this.query() !== "";
    return { skills: expected && skillSearchFailed, plugins: expected && pluginSearchFailed };
  });
  private readonly readFailed = computed(() =>
    [this.sessionRead, this.modelRead, this.catalogRead].some((read) => read().kind === "failed"),
  );
  protected readonly notices = computed(() => {
    const props = this.props();
    const failed = this.failedCatalogs();
    return [
      props.modelSearchError,
      props.remoteSearchOffline && t("palette.searchOffline"),
      failed.skills && t("palette.skillSearchFailed"),
      failed.plugins && t("palette.pluginSearchFailed"),
      this.readFailed() || props.sessionSearchFailed
        ? t("palette.searchFailed")
        : props.sessionSearchPartial
          ? t("palette.searchPartial")
          : props.sessionSearchTruncation === "more"
            ? t("palette.searchMore")
            : props.sessionSearchTruncation === "none-recent" && t("palette.searchNoneRecent"),
    ].filter((notice) => typeof notice === "string");
  });
  /** Everything was searched, so that an empty list means that there is nothing. */
  protected readonly settled = computed(() => {
    const props = this.props();
    const failed = this.failedCatalogs();
    return (
      this.query() !== "" &&
      !this.reading() &&
      this.modelRead().kind !== "pending" &&
      !this.readFailed() &&
      !props.remoteSearchOffline &&
      !props.modelSearchError &&
      !failed.skills &&
      !failed.plugins &&
      !props.sessionSearchFailed &&
      !props.sessionSearchPartial &&
      !props.sessionSearchIndexing
    );
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      // A native listener: the pointer moves far more often than the choice changes.
      destroyRef.onDestroy(
        listen(this.list().nativeElement, "pointermove", (event) => this.follow(event)),
      );
    });
  }

  protected choose(event: MouseEvent, item: CommandPaletteItem): void {
    event.stopPropagation();
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    selectItem(item, this.palette()());
  }

  private follow(event: PointerEvent): void {
    const row = event.target instanceof Element && event.target.closest("[data-result]");
    if (!row || event.pointerType === "touch") {
      return;
    }
    untracked(() => {
      const item = this.results().items[Number(row.getAttribute("data-result"))];
      const props = this.palette()();
      if (item && props.activeId !== item.id) {
        props.onActiveIdChange(item.id);
      }
    });
  }
}
