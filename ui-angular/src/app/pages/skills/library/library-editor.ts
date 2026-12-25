import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { Button } from "../../../shared/ui/button";
import { Checkbox } from "../../../shared/ui/checkbox";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SkillLibraryDetails } from "./library-details";
import { SkillLibraryDialogFrame } from "./library-dialog";
import {
  addTextFile,
  changeSelectedFile,
  libraryDraftText,
  removeSelectedFile,
  restoreRemovedFile,
  selectedSupportFile,
  SKILL_FILE,
  writeSelectedFile,
} from "./library-draft";
import { SkillLibraryFeedback } from "./library-feedback";
import type { LibraryAction, SkillLibraryModel } from "./library-state";

registerEnglishCatalog(registerSkillLibraryEnglish);

/** A skill of the library with its files. Who may not change it can read it here. */
@Component({
  selector: "app-skill-library-editor",
  imports: [
    Button,
    CdsButton,
    Checkbox,
    InlineAlert,
    ModalActions,
    SettingsSelect,
    SkillLibraryDetails,
    SkillLibraryDialogFrame,
    SkillLibraryFeedback,
    TranslatePipe,
  ],
  templateUrl: "./library-editor.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibraryEditor {
  readonly library = input.required<SkillLibraryModel>();

  private readonly filePicker = viewChild<SettingsSelect<string>>("filePicker");

  protected readonly heading = computed(
    () => this.library().entry()?.slug ?? t("skillLibrary.create"),
  );
  protected readonly busy = computed(() => {
    const library = this.library();
    return library.saving() || library.state.busy;
  });
  protected readonly disabled = computed(
    () => this.busy() || !this.library().canEdit() || this.library().state.loading,
  );
  /** Changes besides the text wait until it is saved. */
  protected readonly actionsLocked = computed(() => this.disabled() || this.library().isDirty());
  protected readonly actions = computed((): LibraryAction[] => {
    const entry = this.library().entry();
    if (!entry) {
      return [];
    }
    const owned = Boolean(entry.ownerProfileId);
    return [
      "remove",
      entry.enabled ? "disable" : "enable",
      ...(owned ? [entry.shared ? ("unshare" as const) : ("share" as const)] : []),
      ...(owned && this.library().canTransfer() ? ["transfer" as const] : []),
    ];
  });
  protected readonly saveDisabled = computed(() => {
    const library = this.library();
    const { draft } = library.state;
    return (
      this.disabled() ||
      !draft ||
      (draft.importedFiles === true && !library.uploadsEnabled()) ||
      !library.isDirty() ||
      !draft.content.trim()
    );
  });
  protected readonly files = computed(() => [
    { value: SKILL_FILE, label: SKILL_FILE },
    ...(this.library().state.draft?.files ?? []).map((file) => ({
      value: file.path,
      label: `${file.path}${file.executable ? " *" : ""}`,
    })),
  ]);
  protected readonly support = computed(() => {
    const { draft } = this.library().state;
    return draft ? selectedSupportFile(draft) : undefined;
  });
  protected readonly text = computed(() => {
    const { draft } = this.library().state;
    return draft ? libraryDraftText(draft) : null;
  });
  protected readonly revisions = computed(() => {
    const { draft } = this.library().state;
    const current = this.library().entry()?.revision;
    return draft && current && draft.revisions.length > 1
      ? [
          { value: "", label: t("skillLibrary.selectRevision") },
          ...draft.revisions
            .filter(({ revision }) => revision !== current)
            .map(({ revision, createdAt }) => ({
              value: revision,
              label: `${new Date(createdAt).toLocaleString()} · ${revision.slice(0, 8)}`,
            })),
        ]
      : null;
  });

  protected rename(slug: string): void {
    this.library().editDraft((draft) => (draft.slug = slug));
  }

  protected selectFile(path: string): void {
    this.library().editDraft((draft) => (draft.selectedFile = path));
  }

  protected write(content: string): void {
    if (!this.disabled()) {
      this.library().editDraft((draft) => writeSelectedFile(draft, content));
    }
  }

  protected setExecutable(executable: boolean): void {
    this.library().editDraft((draft) => changeSelectedFile(draft, { executable }));
  }

  protected deleteFile(): void {
    this.library().editDraft(removeSelectedFile);
    this.filePicker()?.focus();
  }

  protected undoDeletion(): void {
    this.library().editDraft(restoreRemovedFile);
    this.filePicker()?.focus();
  }

  protected addFile(): void {
    const library = this.library();
    const path = library.local().newFilePath.trim();
    let added = false;
    library.editDraft((draft) => (added = addTextFile(draft, path)));
    if (added) {
      library.setLocal({ newFilePath: "" });
    } else {
      library.edit((state) => (state.error = t("skillLibrary.fileExists")));
    }
  }

  protected selectRevision(revision: string): void {
    this.library().editDraft((draft) => (draft.rollbackRevision = revision));
  }
}
