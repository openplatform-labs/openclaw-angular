import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** Why the session is still open although no answer is being written. */
@Component({
  selector: "app-chat-transcript-status",
  imports: [IconDirective, NgTemplateOutlet, TranslatePipe],
  template: `
    <ng-template #status>
      <div class="chat-working-indicator" role="status" aria-live="off">
        <span class="chat-working-indicator__status">
          @if (reason() === "background-command") {
            <svg class="chat-working-indicator__icon" [appIcon]="terminal"></svg>
            {{ "sessionsView.waitingForBackgroundProcess" | t }}
          } @else {
            {{ "chat.waitingForMessage" | t }}
          }
        </span>
      </div>
    </ng-template>
    @if (reason() === "background-command") {
      <div class="chat-group assistant chat-group--working">
        <div class="chat-group-messages"><ng-container [ngTemplateOutlet]="status" /></div>
      </div>
    } @else {
      <ng-container [ngTemplateOutlet]="status" />
    }
  `,
  styleUrl: "./styles/working-indicator.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatTranscriptStatus {
  readonly reason = input.required<"background-command" | "message">();
  protected readonly terminal = iconFor("terminal");
}
