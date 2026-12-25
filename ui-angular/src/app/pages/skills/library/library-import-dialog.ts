import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { Button } from "../../../shared/ui/button";
import { SkillLibraryDialogFrame } from "./library-dialog";
import { SkillLibraryFeedback } from "./library-feedback";
import type { SkillLibraryModel } from "./library-state";

registerEnglishCatalog(registerSkillLibraryEnglish);

const NAMES_SHOWN = 2;

/** Brings a skill into the personal library: chosen files, a folder, a ZIP, or one of ClawHub. */
@Component({
  selector: "app-skill-library-import",
  imports: [Button, ModalActions, SkillLibraryDialogFrame, SkillLibraryFeedback, TranslatePipe],
  templateUrl: "./library-import-dialog.html",
  styles: `
    .skill-library-dialog__selection {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      min-height: 32px;
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibraryImport {
  readonly library = input.required<SkillLibraryModel>();

  protected readonly pickers = [
    { name: "library-import-files", label: "skillLibrary.chooseFilesButton", folder: false },
    { name: "library-import-directory", label: "skillLibrary.chooseFolderButton", folder: true },
  ];
  protected readonly busy = computed(() => {
    const library = this.library();
    return library.saving() || library.state.busy;
  });
  protected readonly ready = computed(() => {
    const library = this.library();
    const { importSelection, importSource } = library.state;
    return (
      library.canWrite() &&
      (importSource !== null || (library.uploadsEnabled() && importSelection.length > 0))
    );
  });
  protected readonly selection = computed(() => {
    const files = this.library().state.importSelection;
    if (files.length === 0) {
      return t("skillLibrary.noFilesSelected");
    }
    const names = files
      .slice(0, NAMES_SHOWN)
      .map((file) => file.webkitRelativePath || file.name)
      .join(", ");
    return t(files.length === 1 ? "skillLibrary.selectedFile" : "skillLibrary.selectedFiles", {
      count: String(files.length),
      names: files.length > NAMES_SHOWN ? `${names}, …` : names,
    });
  });

  protected rename(slug: string): void {
    this.library().edit((state) => (state.importSlug = slug));
  }

  /** The field is emptied, so that the same files can be chosen again. */
  protected choose(field: HTMLInputElement): void {
    const library = this.library();
    const files = library.uploadsEnabled() ? Array.from(field.files ?? []) : [];
    library.edit((state) => (state.importSelection = files));
    field.value = "";
  }

  protected clear(): void {
    this.library().edit((state) => (state.importSelection = []));
  }

  protected submit(): void {
    const library = this.library();
    const { importSelection, importSlug, importSource } = library.state;
    void (importSource
      ? library.importClawHub(importSlug, importSource.slug, importSource.version)
      : library.importFiles(importSelection));
  }
}
