import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CatalogPageSentinel } from "../../../shared/cards/catalog-page-sentinel";
import { categoryIcon } from "../../../shared/cards/category-icons";
import {
  CatalogChip,
  CatalogChips,
  CatalogSection,
} from "../../../shared/settings-kit/catalog-discovery";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SearchField } from "../../../shared/ui/search-field";
import {
  CatalogCardTemplate,
  CatalogShelf,
  PluginCatalogGrid,
} from "../../plugins/discovery/catalog-grid";
import { outlines, PluginCatalogSkeleton } from "../../plugins/discovery/catalog-skeleton";
import type { SkillCategory, SkillsPageModel } from "../state/skills-page-state";
import { InstalledShelf } from "./installed-shelf";
import { SkillCard } from "./skill-card";
import {
  groupByCategory,
  searchInstalled,
  skillCatalog,
  type SkillDiscoveryEntry,
  type SkillShelves,
} from "./skill-catalog";

registerEnglishCatalog(registerSkillsBrowserEnglish);
registerEnglishCatalog(registerSkillLibraryEnglish);

const NONE: readonly SkillDiscoveryEntry[] = [];

/** Finds skills: on ClawHub, by category or by search, together with what is installed. */
@Component({
  selector: "app-skill-discovery",
  imports: [
    CatalogCardTemplate,
    CatalogChip,
    CatalogChips,
    CatalogPageSentinel,
    CatalogSection,
    CatalogShelf,
    InlineAlert,
    InstalledShelf,
    PluginCatalogGrid,
    PluginCatalogSkeleton,
    RetryAction,
    SearchField,
    SettingsEmpty,
    SettingsGroup,
    SkillCard,
    TranslatePipe,
  ],
  templateUrl: "./skill-discovery.html",
  styleUrl: "./skill-discovery.css",
  host: {
    role: "region",
    class: "plugin-catalog-results plugin-catalog-results--rows skill-discovery",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillDiscovery {
  readonly page = input.required<SkillsPageModel>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly icons = { all: iconFor("layoutGrid"), installed: iconFor("bookOpenText") };
  protected readonly categoryIcon = categoryIcon;
  protected readonly chipOutlines = outlines(1);
  protected readonly label = computed(() => t("skillsPage.title"));

  protected readonly scope = signal<"all" | "installed">("all");
  protected readonly query = computed(() => this.page().state().clawhubSearchQuery);
  protected readonly category = computed(() => this.page().state().clawhubCategory);
  protected readonly connected = computed(() => this.page().state().connected);
  protected readonly directory = computed(() => this.page().discovery.categories());
  protected readonly pending = computed(() => this.page().discovery.read().pending);
  protected readonly searchError = computed(() => {
    const { error, pending } = this.page().discovery.read();
    return error && !pending ? formatUiError(error) : null;
  });

  private readonly results = computed(() => this.page().state().clawhubSearchResults);
  private readonly libraryEntries = computed(() => this.page().libraryEntries());
  protected readonly catalog = computed(() =>
    skillCatalog(this.page().inventory.skills(), this.libraryEntries() ?? [], this.results() ?? []),
  );
  protected readonly installed = computed(() =>
    searchInstalled(this.catalog().installed, this.query()),
  );
  /** The overview, as opposed to a search, a category or the installed skills. */
  private readonly overview = computed(
    () => this.scope() === "all" && !this.category() && !this.query().trim(),
  );
  protected readonly shelf = computed(() => this.overview() && this.installed().length > 0);
  protected readonly installedSection = computed(() => {
    if (this.scope() === "installed") {
      return this.category() ? NONE : this.installed();
    }
    // Those with a listing on ClawHub are among its results.
    return !this.category() && this.query().trim()
      ? this.installed().filter((entry) => !entry.remote)
      : NONE;
  });
  private readonly remote = computed(() => (this.scope() === "all" ? this.catalog().remote : NONE));
  protected readonly remoteTitle = computed(
    () => this.category()?.label ?? t("skillsPage.clawHub"),
  );
  /** Null until the categories are known. */
  private readonly grouped = computed((): SkillShelves | null => {
    if (!this.overview()) {
      return { shelves: [], ungrouped: this.remote() };
    }
    const directory = this.directory();
    return directory && groupByCategory(this.remote(), directory.categories);
  });
  protected readonly sections = computed(
    (): SkillShelves => this.grouped() ?? { shelves: [], ungrouped: NONE },
  );
  protected readonly loadingResults = computed(() => {
    if (!this.connected() || this.scope() !== "all") {
      return false;
    }
    return this.remote().length === 0 ? this.pending() : this.grouped() === null;
  });
  protected readonly nextPage = computed(() => {
    const { discovery } = this.page();
    const { error, pending } = discovery.read();
    const next = discovery.nextPage();
    const ready = this.connected() && this.scope() === "all" && this.grouped() !== null;
    // While the next page loads, its marker stays: it asks only once.
    return ready && !error && (!pending || next) ? next : null;
  });
  protected readonly emptyText = computed(() => {
    const page = this.page();
    const { error, pending } = page.discovery.read();
    const { connected, skillsReport } = page.state();
    const inventoryKnown =
      this.libraryEntries() !== undefined &&
      !page.loading() &&
      (!page.error() || skillsReport !== null);
    if (
      pending ||
      error ||
      !connected ||
      !(this.category() || inventoryKnown) ||
      page.discovery.nextPage() ||
      this.shelf() ||
      this.installedSection().length + this.remote().length > 0
    ) {
      return null;
    }
    return t(
      this.category()
        ? "skillsPage.noFilteredSkills"
        : this.query().trim()
          ? "skillsPage.noMatches"
          : "skillsPage.empty",
    );
  });

  protected show(scope: "all" | "installed"): void {
    this.scope.set(scope);
    this.page().discovery.selectCategory(null);
  }

  protected showCategory(category: SkillCategory): void {
    this.scope.set("all");
    this.page().discovery.selectCategory(category);
  }

  /** The button leaves with its section, so the chip of the category takes the focus. */
  protected viewAll(category: SkillCategory): void {
    this.host.querySelector<HTMLElement>(`[data-category="${CSS.escape(category.slug)}"]`)?.focus();
    this.showCategory(category);
  }

  /** Pasted text is complete: the search does not wait for more. */
  protected submitPaste(event: Event): void {
    if (event instanceof InputEvent && event.inputType === "insertFromPaste") {
      this.page().discovery.submitQuery();
    }
  }

  protected submitOnEnter(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.isComposing) {
      this.page().discovery.submitQuery();
    }
  }
}
