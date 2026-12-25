import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { iconFor } from "../../../shared/ui/icons";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { libraryViews } from "./library-list";
import { openLibraryImport } from "./library-page-menu";
import type { SkillLibraryModel } from "./library-state";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Leads to other skills, starts a new one, and chooses whose skills are listed. */
@Component({
  selector: "app-skill-library-toolbar",
  imports: [CdsButton, IconDirective, RefreshButton, SettingsSegmentedButtons, TranslatePipe],
  template: `
    <div class="actions">
      <cds-button data-action="search" kind="tertiary" size="sm" (click)="search.emit()"
        ><span>{{ "skillDiscovery.search" | t }}</span
        ><svg slot="icon" [appIcon]="searchIcon"></svg
      ></cds-button>
      <cds-button data-action="workshop" kind="tertiary" size="sm" (click)="workshop.emit()">{{
        "pluginsPage.workshopTab" | t
      }}</cds-button>
      <cds-button
        data-action="create"
        kind="tertiary"
        size="sm"
        [disabled]="locked()"
        (click)="library().create()"
        >{{ "skillLibrary.create" | t }}</cds-button
      >
      @if (library().uploadsEnabled()) {
        <cds-button
          data-action="import"
          kind="tertiary"
          size="sm"
          [disabled]="locked()"
          (click)="openImport()"
          >{{ "skillLibrary.import" | t }}</cds-button
        >
      }
    </div>
    @if (views().length > 0 || !library().showWorkspace()) {
      <div class="views">
        @if (views().length > 0) {
          <app-settings-segmented-buttons
            [label]="'skillLibrary.library' | t"
            [options]="views()"
            [value]="library().state.view ?? 'workspace'"
            (valueChange)="library().selectView($event)"
          />
        }
        @if (!library().showWorkspace()) {
          <app-refresh-button
            [label]="'common.refresh' | t"
            [busy]="library().state.loading"
            [disabled]="busy()"
            (refresh)="library().load()"
          />
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-4);
      min-width: 0;
    }

    .actions,
    .views {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      min-width: 0;
    }

    @media (max-width: 640px) {
      :host:not(:has(.views)) {
        display: none;
      }

      /* The menu of the header has them. */
      .actions,
      app-refresh-button {
        display: none;
      }

      app-settings-segmented-buttons {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibraryToolbar {
  readonly library = input.required<SkillLibraryModel>();
  readonly search = output();
  readonly workshop = output();

  protected readonly searchIcon = iconFor("search");
  protected readonly busy = computed(() => {
    const library = this.library();
    return library.saving() || library.state.busy;
  });
  protected readonly locked = computed(() => this.busy() || !this.library().canCreate());
  protected readonly views = computed(() => libraryViews(this.library().state.list));

  protected openImport(): void {
    openLibraryImport(this.library());
  }
}
