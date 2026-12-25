import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { MessageGroup } from "../../../chat/messages/bubble/message-group";
import { ChatDivider } from "../../../chat/messages/notices/chat-divider";
import type { ChatMessageGroupOptions } from "../../../chat/tools/rich-cards/message-views";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { OptionCard } from "../../../shared/settings-kit/option-card";
import { StepControls } from "../../../shared/step-dialog/step-controls";
import type { CustodianTranscriptEntry } from "../surface/custodian-surface";

/** One message of the conversation with the question or the step that it asks. */
@Component({
  selector: "app-custodian-transcript-entry",
  imports: [CdsButton, ChatDivider, MessageGroup, OptionCard, StepControls, TranslatePipe],
  template: `
    @let shown = entry();
    @if (shown.group; as group) {
      <app-message-group [group]="group" [options]="options()" />
    }
    @if (shown.earlierDivider; as divider) {
      <app-chat-divider [item]="divider" />
    }
    @if (shown.question; as question) {
      <app-option-card
        class="custodian__option-card"
        [header]="question.header"
        [question]="question.question"
        [options]="question.options"
        [disabled]="question.disabled"
        (choose)="question.select($event)"
        (skip)="question.skip()"
      />
    }
    @if (shown.wizard; as wizard) {
      <section class="custodian__wizard-step" [attr.aria-label]="wizard.label">
        @if (wizard.title) {
          <strong class="custodian__wizard-title">{{ wizard.title }}</strong>
        }
        <app-step-controls
          [step]="wizard.step"
          [value]="wizard.value"
          [busy]="wizard.busy"
          [inputId]="wizard.inputId"
          [leading]="wizard.cancel ? cancel : undefined"
          (valueChange)="wizard.change($event)"
          (answer)="wizard.answer($event)"
        />
        <ng-template #cancel>
          <cds-button
            class="custodian__wizard-cancel"
            size="md"
            kind="ghost"
            [disabled]="wizard.busy"
            (click)="wizard.cancel?.()"
            >{{ "custodian.cancel" | t }}</cds-button
          >
        </ng-template>
      </section>
    }
  `,
  styleUrl: "./styles/transcript-entry.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianTranscriptEntryView {
  readonly entry = input.required<CustodianTranscriptEntry>();
  readonly options = input.required<ChatMessageGroupOptions>();
}
