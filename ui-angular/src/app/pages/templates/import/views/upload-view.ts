import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  linkedSignal,
  viewChild,
} from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ChatImportBoundary } from "../../../../chat/tools/cards/chat-import-boundary";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { FloatingHeaderActions } from "../../../../shared/settings-kit/floating-header-actions";
import { Button } from "../../../../shared/ui/button";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";
import { importDialog } from "../../templates-mounts";
import { createTemplateUpload, TEMPLATE_ARCHIVE_ACCEPT } from "../template-upload";

registerEnglishCatalog(registerTemplatesEnglish);

/** Imports the archive of a template from this computer. Draws nothing without permission. */
@Component({
  selector: "app-template-upload",
  imports: [Button, ChatImportBoundary, FloatingHeaderActions, IconButton, TranslatePipe],
  template: `
    @if (upload.canUpload()) {
      <app-floating-header-actions>
        <button
          appButton
          data-header-fallback
          type="button"
          kind="ghost"
          [icon]="plus"
          [disabled]="upload.locked()"
          (click)="chooseFile()"
        >
          {{ "templatesCatalog.importButton" | t }}
        </button>
        <button
          appIconButton
          [icon]="plus"
          [label]="'templatesCatalog.importButton' | t"
          [disabled]="upload.locked()"
          (click)="chooseFile()"
        ></button>
      </app-floating-header-actions>
      <input
        #file
        hidden
        type="file"
        [accept]="accept"
        [disabled]="upload.locked()"
        [attr.aria-label]="'templatesCatalog.archiveLabel' | t"
        (change)="read(file)"
      />
      @if (wantsDialog()) {
        <app-chat-import-boundary inline [source]="dialog" [inputs]="inputs" />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateUploadView {
  protected readonly upload = createTemplateUpload();
  protected readonly accept = TEMPLATE_ARCHIVE_ACCEPT;
  protected readonly plus = iconFor("plus");
  protected readonly dialog = importDialog;
  private readonly file = viewChild<ElementRef<HTMLInputElement>>("file");
  protected readonly chooseFile = () => this.file()?.nativeElement.click();
  protected readonly inputs = { upload: this.upload, chooseFile: this.chooseFile };
  private readonly open = computed(() => this.upload.filename() !== null);
  protected readonly wantsDialog = linkedSignal<boolean, boolean>({
    source: this.open,
    computation: (open, previous) => open || previous?.value === true,
  }).asReadonly();

  protected read(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = "";
    if (file) {
      void this.upload.select(file);
    }
  }
}
