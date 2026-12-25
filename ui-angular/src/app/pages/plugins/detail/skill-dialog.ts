import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { FilePreviewDocument } from "../../../shared/content-views/file-preview-document";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { RetryAction } from "../../../shared/settings-kit/links";
import { IconButton } from "../../../shared/ui/icon-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { PluginSkillPreviewState } from "../state/plugin-preview";
import { PluginPreviewIdentity } from "./preview-identity";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The text of a skill. It comes from a package, so it loads no pictures from elsewhere. */
@Component({
  selector: "app-plugin-skill-dialog",
  imports: [
    FilePreviewDocument,
    IconButton,
    InlineAlert,
    ModalActions,
    ModalDialog,
    PanelLoadingSkeleton,
    PluginPreviewIdentity,
    RetryAction,
    TranslatePipe,
  ],
  template: `
    <openclaw-modal-dialog
      width="680px"
      [label]="skill().request.skillName"
      (modalCancel)="closed.emit()"
    >
      <div class="oc-dialog plugin-skill-dialog">
        <header class="oc-dialog__header">
          <app-plugin-preview-identity
            icon="bookOpenText"
            [title]="skill().request.skillName"
            [publisher]="skill().identity?.publisher"
            [description]="skill().identity?.description"
          />
          <button
            appIconButton
            class="oc-dialog__close"
            [icon]="closeIcon"
            [size]="28"
            [label]="'common.close' | t"
            [tooltip]="false"
            (click)="closed.emit()"
          ></button>
        </header>
        <div
          class="oc-dialog__body plugin-skill-dialog__body"
          tabindex="0"
          [attr.aria-busy]="skill().document.status === 'loading'"
        >
          @switch (skill().document.status) {
            @case ("loading") {
              <app-panel-loading-skeleton
                variant="document"
                compact
                [label]="'common.loading' | t"
              />
            }
            @case ("ready") {
              <app-file-preview-document path="SKILL.md" [content]="content()" />
            }
          }
          @if (failure(); as failure) {
            <app-inline-alert tone="danger">{{ failure.message }}</app-inline-alert>
          }
        </div>
        @if (failure()?.retryable) {
          <openclaw-modal-actions class="oc-dialog__footer">
            <app-retry-action (retry)="retry.emit()" />
          </openclaw-modal-actions>
        }
      </div>
    </openclaw-modal-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSkillDialog {
  readonly skill = input.required<PluginSkillPreviewState>();
  readonly closed = output();
  readonly retry = output();

  protected readonly closeIcon = close;
  protected readonly content = computed(() => {
    const { document } = this.skill();
    return document.status === "ready" ? document.content : "";
  });
  protected readonly failure = computed(() => {
    const { document } = this.skill();
    return document.status === "error" ? document : null;
  });
}
