import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerSessionMachineDetailsEnglish } from "@ui/i18n/locales/en-session-machine-details.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ElapsedTime } from "../../../shared/ui/elapsed-time";
import { iconFor } from "../../../shared/ui/icons";
import { ChatMachineFacts } from "../../header/menu/chat-machine-facts";
import {
  type ChatPanePlacementProps,
  createChatMachinePresentation,
} from "../../header/menu/machine-presentation";

registerEnglishCatalog(registerSessionMachineDetailsEnglish);

/** The page about the computer of a session on a phone, with what can be done with it. */
@Component({
  selector: "app-chat-machine",
  imports: [ChatMachineFacts, ElapsedTime, IconDirective, NgTemplateOutlet, TranslatePipe],
  template: `
    <ng-template #actions>
      <div class="chat-machine__actions">
        @for (action of shownActions(); track action.id) {
          <div>
            <button
              type="button"
              class="chat-machine__action"
              [class.chat-machine__action--stop]="action.id === 'reclaim'"
              [class.chat-machine__action--continue]="view()?.deviceOffline"
              [disabled]="!!action.disabledReason || !action.onClick"
              [attr.title]="action.disabledReason"
              (click)="action.onClick?.()"
            >
              <svg [appIcon]="iconFor(action.icon)"></svg>
              {{
                action.id === "reclaim"
                  ? ("sessionsView.stopWorkerConfirmAction" | t)
                  : withoutEllipsis(action.label)
              }}
            </button>
            @if (action.disabledReason) {
              <p class="chat-machine__note">{{ action.disabledReason }}</p>
            }
          </div>
        }
      </div>
    </ng-template>
    @if (view(); as view) {
      <section class="chat-machine" [class.chat-machine--offline]="view.deviceOffline">
        <header class="chat-machine__identity">
          <svg [appIcon]="iconFor(view.machineIcon)"></svg>
          <strong>{{ view.machineName }}</strong>
          <span class="chat-machine__connection">
            @if (view.deviceOffline) {
              {{ "sessionsView.machineOffline" | t }}
            } @else if (view.placementState === "active") {
              <i></i>
              {{ "sessionsView.machineConnected" | t }}
            } @else if (view.placementState === "local") {
              {{ "sessionsView.machineLocal" | t }}
            } @else {
              {{ view.label }}
            }
          </span>
        </header>
        @if (view.exceptionState; as message) {
          <p class="chat-machine__note" role="status">{{ message }}</p>
        }
        @if (view.deviceOffline) {
          <section class="chat-machine__recovery">
            <h3>{{ "sessionsView.machineKeepGoing" | t }}</h3>
            <p>{{ "sessionsView.machineRecoveryDescription" | t }}</p>
            <ng-container [ngTemplateOutlet]="actions" />
          </section>
          <section class="chat-machine__facts-group">
            <h3>{{ "sessionsView.machineConfiguration" | t }}</h3>
            <app-chat-machine-facts group="configuration" includeId [view]="view" />
          </section>
          <section class="chat-machine__facts-group">
            <h3>{{ "sessionsView.machineLastKnownState" | t }}</h3>
            <app-chat-machine-facts group="state" [view]="view" />
          </section>
        } @else {
          <app-chat-machine-facts includeId [view]="view" />
        }
        @if (view.workspaceResultReconciling || view.syncElapsed !== undefined) {
          <p class="chat-machine__note" role="status">
            {{ "sessionsView.syncingCloudFilesDetail" | t }}
            @if (view.syncElapsed !== undefined) {
              · <app-elapsed-time [startMs]="view.syncElapsed" />
            }
          </p>
        }
        @if (!view.deviceOffline) {
          <ng-container [ngTemplateOutlet]="actions" />
        }
      </section>
    }
  `,
  styleUrl: "./styles/chat-machine.css",
  // Its rules also lay out the facts, whose classes belong to the header.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatMachine {
  readonly placement = input.required<ChatPanePlacementProps>();

  protected readonly iconFor = iconFor;
  protected readonly view = createChatMachinePresentation(this.placement);
  protected readonly shownActions = computed(() => {
    const view = this.view();
    // An unreachable computer cannot be stopped.
    return (view?.actions ?? []).filter(
      (action) => action.visible && (!view?.deviceOffline || action.id !== "reclaim"),
    );
  });

  protected readonly withoutEllipsis = (label: string) => label.replace(/…$/, "");
}
