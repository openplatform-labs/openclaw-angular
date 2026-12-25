import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { SkillsLibraryReadResult } from "@openclaw/gateway-protocol";
import { registerSessionSkillLibraryEnglish } from "@ui/i18n/locales/en-session-skill-library.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { libraryFileText } from "@ui/pages/skills/library-file-text.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SkillLibraryDetails } from "./library-details";
import { SKILL_FILE } from "./library-draft";

registerEnglishCatalog(registerSessionSkillLibraryEnglish);

/**
 * The revision of a library skill that a session uses, to read only:
 *
 *     <app-library-pin-read [read]="read" [(file)]="file" (closed)="read.set(null)" />
 *
 * `read` is the answer to `skills.library.read`. For the composer of a chat, which loads it on demand.
 */
@Component({
  selector: "app-library-pin-read",
  imports: [DialogHeader, ModalDialog, SettingsSelect, SkillLibraryDetails, TranslatePipe],
  template: `
    <openclaw-modal-dialog width="960px" [label]="read().entry.slug" (modalCancel)="closed.emit()">
      <div class="oc-dialog skill-library-dialog">
        <openclaw-dialog-header [title]="read().entry.slug" (closeRequest)="closed.emit()" />
        <div class="oc-dialog__body">
          <p>
            {{
              "skillLibrary.ownerRevision"
                | t
                  : {
                      owner: read().entry.ownerLabel,
                      revision: read().entry.revision.slice(0, 8),
                    }
            }}
          </p>
          <p>{{ "skillLibrary.session.readOnly" | t }}</p>
          <div class="skill-library-dialog__field">
            <span aria-hidden="true">{{ "skillLibrary.file" | t }}</span>
            <app-settings-select
              [label]="'skillLibrary.file' | t"
              [options]="files()"
              [(value)]="file"
            />
          </div>
          @if (text() !== null) {
            <label class="skill-library-dialog__field">
              <span>{{ file() }}</span>
              <textarea
                class="settings-input skill-library-dialog__source"
                readonly
                spellcheck="false"
                rows="16"
                [value]="text()"
              ></textarea>
            </label>
          } @else {
            <p>{{ "skillLibrary.binaryRead" | t }}</p>
          }
          <app-skill-library-details [entry]="read().entry" />
        </div>
      </div>
    </openclaw-modal-dialog>
  `,
  styleUrls: ["../../../shared/config-form/styles/field.css", "./library-dialog.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryPinRead {
  readonly read = input.required<SkillsLibraryReadResult>();
  readonly file = model(SKILL_FILE);
  readonly closed = output();

  protected readonly files = computed(() => [
    { value: SKILL_FILE, label: SKILL_FILE },
    ...this.read().files.map(({ path }) => ({ value: path, label: path })),
  ]);
  protected readonly text = computed(() => {
    const path = this.file();
    if (path === SKILL_FILE) {
      return this.read().content;
    }
    const file = this.read().files.find((candidate) => candidate.path === path);
    return file ? libraryFileText(file) : null;
  });
}
