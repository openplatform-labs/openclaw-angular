import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsGroup, SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsEmpty,
  SettingsSkeleton,
  SettingsStatus,
} from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { SearchField } from "../../../shared/ui/search-field";
import { SkillLibraryDialogs } from "./library-dialogs";
import { SkillLibraryFeedback } from "./library-feedback";
import { filterLibraryEntries } from "./library-list";
import { SkillLibraryPageMenu } from "./library-page-menu";
import type { SkillLibraryModel } from "./library-state";
import { SkillLibraryToolbar } from "./library-toolbar";

registerEnglishCatalog(registerSkillLibraryEnglish);
registerEnglishCatalog(registerSkillsBrowserEnglish);

/** The skill library in the settings: its actions, whose skills to see, the list and the dialogs. */
@Component({
  selector: "app-skill-library",
  imports: [
    IconDirective,
    InlineAlert,
    RefreshButton,
    SearchField,
    SettingsEmpty,
    SettingsGroup,
    SettingsSection,
    SettingsSkeleton,
    SettingsStatus,
    SkillLibraryDialogs,
    SkillLibraryFeedback,
    SkillLibraryPageMenu,
    SkillLibraryToolbar,
    TranslatePipe,
  ],
  templateUrl: "./library-section.html",
  styleUrls: ["../../../shared/settings-kit/styles/row.css", "./library-section.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibrary {
  readonly library = input.required<SkillLibraryModel>();
  /** False while the page of a skill is open: the header has no menu then. */
  readonly menu = input(true);
  readonly search = output();
  readonly workshop = output();

  protected readonly chevron = chevronRight;
  protected readonly busy = computed(() => {
    const library = this.library();
    return library.saving() || library.state.busy;
  });
  protected readonly locked = computed(() => this.busy() || this.library().state.loading);
  /** Null while the skills of the workspace are shown instead. */
  protected readonly entries = computed(() => {
    const library = this.library();
    const { list, view } = library.state;
    return library.showWorkspace()
      ? null
      : filterLibraryEntries(library.entries(), {
          view,
          profileId: list?.profileId ?? null,
          query: library.local().query,
        });
  });
  protected readonly heading = computed(() =>
    t(`skillLibrary.${this.library().state.view ?? "workspace"}`),
  );

  /** A row keeps the focus while the skill loads, so that the dialog gives it back on closing. */
  protected open(skillId: string): void {
    if (!this.locked()) {
      void this.library().open(skillId);
    }
  }
}
