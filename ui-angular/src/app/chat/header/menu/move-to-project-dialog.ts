import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerChatMoveToProjectEnglish } from "@ui/i18n/locales/en-chat-move-to-project.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { DIALOG_REF } from "../../../core/dialogs/dialog-ref";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { MoveToProject } from "../../../pages/chat/session-features/substitutes/move-to-project-dialog";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import {
  PickerLeading,
  type PickerOption,
  SelectPicker,
} from "../../../shared/select/select-picker";
import { injectDialogState } from "../../../shared/session-actions/views/dialogs/dialog-state";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";

registerEnglishCatalog(registerChatMoveToProjectEnglish);

let instances = 0;

/**
 * Moves the session, with its files, to a project. For `provideMoveToProjectDialog`, which opens
 * the dialog around it. Source: ui/src/pages/chat/components/move-to-project-dialog.tsx.
 */
@Component({
  selector: "app-move-to-project-dialog",
  imports: [
    CdsButton,
    DialogHeader,
    IconDirective,
    InlineAlert,
    ModalActions,
    PickerLeading,
    SelectPicker,
    TranslatePipe,
  ],
  template: `
    @let options = state.options();
    <form class="oc-dialog" (submit)="move($event)">
      <openclaw-dialog-header
        [title]="'chat.sessionHeader.moveToProject.title' | t"
        [closeDisabled]="state.moving()"
        (closeRequest)="dialog.cancel()"
      />
      @switch (options.status) {
        @case ("loading") {
          <div class="oc-dialog__body" role="status">{{ "common.loading" | t }}</div>
        }
        @case ("ready") {
          <div class="oc-dialog__body">
            <div class="field">
              <label class="muted" [attr.for]="pickerId">{{
                "chat.sessionHeader.moveToProject.project" | t
              }}</label>
              <openclaw-select-picker
                [triggerId]="pickerId"
                [label]="'chat.sessionHeader.moveToProject.project' | t"
                [options]="projects()"
                [value]="state.project()?.id ?? null"
                [describedBy]="state.copySummary() ? summaryId : undefined"
                [disabled]="state.moving()"
                (valueChange)="state.choose($event)"
              >
                <ng-template appPickerLeading><svg [appIcon]="icons.project"></svg></ng-template>
              </openclaw-select-picker>
            </div>
            @if (state.copySummary(); as summary) {
              <p class="summary" [id]="summaryId">
                <svg [appIcon]="icons.files"></svg>
                <span>{{ summary }}</span>
              </p>
            }
            <p class="progress" role="status">
              {{ state.moving() ? ("chat.sessionHeader.moveToProject.moving" | t) : "" }}
            </p>
            @if (!state.moving() && state.error(); as error) {
              <app-inline-alert tone="danger" role="alert">{{ error }}</app-inline-alert>
            }
          </div>
          <openclaw-modal-actions class="oc-dialog__footer">
            <cds-button type="submit" kind="primary" size="md" [disabled]="state.moving()">{{
              "chat.sessionHeader.moveToProject.move" | t
            }}</cds-button>
          </openclaw-modal-actions>
        }
        @default {
          <div class="oc-dialog__body">
            @if (options.status === "failed") {
              <app-inline-alert tone="danger" role="alert">{{ options.message }}</app-inline-alert>
            } @else {
              <p>{{ options.message }}</p>
            }
          </div>
          <openclaw-modal-actions class="oc-dialog__footer">
            <cds-button kind="primary" size="md" (click)="dialog.cancel()">{{
              "common.close" | t
            }}</cds-button>
          </openclaw-modal-actions>
        }
      }
    </form>
  `,
  styles: `
    .field {
      display: grid;
      gap: 6px;
    }

    label,
    .summary {
      color: var(--muted);
    }

    p {
      margin: 0;
    }

    .summary {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    svg {
      flex: none;
      width: 16px;
      height: 16px;
    }

    /* Keeps its line, so that the dialog does not grow when the move starts. */
    .progress {
      min-height: 1lh;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveToProjectDialog {
  protected readonly dialog = inject(DIALOG_REF);
  protected readonly state = injectDialogState(MoveToProject);
  protected readonly icons = { files: iconFor("fileText"), project: iconFor("folder") };
  protected readonly pickerId = `move-to-project-${(instances += 1)}`;
  protected readonly summaryId = `${this.pickerId}-summary`;

  protected readonly projects = computed((): readonly PickerOption[] => {
    const options = this.state.options();
    return options.status === "ready"
      ? options.projects.map(({ id, name, originUrl }) => ({
          value: id,
          label: name,
          description: originUrl,
        }))
      : [];
  });

  protected move(event: Event): void {
    event.preventDefault();
    void this.state.move();
  }
}
