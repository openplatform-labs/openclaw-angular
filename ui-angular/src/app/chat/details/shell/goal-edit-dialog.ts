import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from "@angular/core";
import { registerChatGoalsOptionalEnglish } from "@ui/i18n/locales/en-chat-goals-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { DIALOG_REF } from "../../../core/dialogs/dialog-ref";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextarea } from "../../../shared/carbon/elements/textarea";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { GoalEdit } from "./goal-edit";

registerEnglishCatalog(registerChatGoalsOptionalEnglish);

/** Changes the text of a goal. It stays open, with the text, until the goal is saved. */
@Component({
  selector: "app-goal-edit-dialog",
  imports: [CdsButton, CdsTextarea, DialogHeader, ModalActions, TranslatePipe],
  template: `
    <section class="oc-dialog" [attr.aria-busy]="edit.pending() ? 'true' : null">
      <openclaw-dialog-header
        [title]="'chat.goals.edit' | t"
        [closeDisabled]="edit.pending()"
        (closeRequest)="dialog.cancel()"
      />
      <div class="oc-dialog__body">
        <cds-textarea
          #objective
          data-modal-primary-focus
          name="objective"
          [label]="'chat.goals.objectivePlaceholder' | t"
          [rows]="5"
          [value]="draft()"
          [disabled]="edit.pending()"
          [invalid]="edit.failure()?.invalid === true"
          (valueChange)="draft.set($event)"
        ></cds-textarea>
        @if (edit.failure(); as failure) {
          <p class="failure" role="alert">{{ failure.message }}</p>
        }
      </div>
      <openclaw-modal-actions class="oc-dialog__footer">
        <cds-button
          kind="secondary"
          size="md"
          [disabled]="edit.pending()"
          (click)="dialog.cancel()"
          >{{ "common.cancel" | t }}</cds-button
        >
        <cds-button size="md" [disabled]="edit.pending() || !changed()" (click)="save()">{{
          "chat.goals.save" | t
        }}</cds-button>
      </openclaw-modal-actions>
    </section>
  `,
  styles: `
    .failure {
      margin: 10px 0 0;
      color: var(--danger);
      font-size: 13px;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GoalEditDialog {
  protected readonly dialog = inject(DIALOG_REF);
  protected readonly edit = goalEdit(this.dialog.data);
  protected readonly draft = signal(this.edit.objective);
  protected readonly changed = computed(() => this.edit.changes(this.draft()));
  private readonly injector = inject(Injector);
  private readonly objective = viewChild.required<
    string,
    ElementRef<HTMLElementTagNameMap["cds-textarea"]>
  >("objective", {
    read: ElementRef,
  });

  protected async save(): Promise<void> {
    if (await this.edit.submit(this.draft())) {
      this.dialog.finish(undefined);
    } else if (!this.dialog.settled()) {
      afterNextRender(
        async () => {
          const field = this.objective().nativeElement;
          // It is still disabled until it has rendered.
          await field.updateComplete;
          field.focus();
        },
        { injector: this.injector },
      );
    }
  }
}

function goalEdit(data: unknown): GoalEdit {
  if (!(data instanceof GoalEdit)) {
    throw new Error("This dialog needs a goal.");
  }
  return data;
}
