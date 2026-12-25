import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import {
  Menu,
  MenuBody,
  type MenuEntry,
  type MenuSelectEvent,
} from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { ElapsedTime } from "../../../shared/ui/elapsed-time";
import { iconFor } from "../../../shared/ui/icons";
import { ChatMachineFacts } from "./chat-machine-facts";
import {
  createChatMachinePresentation,
  type ChatMachinePresentation,
  type ChatPanePlacementProps,
} from "./machine-presentation";

/** Another button for the menu, for example a row of the details. */
export type ChatPanePlacementTrigger = {
  readonly content: TemplateRef<{ $implicit: ChatMachinePresentation }>;
  readonly label: (view: ChatMachinePresentation) => string;
  readonly class?: string;
};

/**
 * The computer that the session runs on, with a menu to move, restart or stop it. Draws nothing
 * for a session on the gateway:
 *
 *     <app-chat-pane-placement [placement]="header.placementControl" />
 *
 * Source: ChatPanePlacement in ui/src/pages/chat/components/chat-pane-placement.tsx.
 */
@Component({
  selector: "app-chat-pane-placement",
  imports: [
    ChatMachineFacts,
    ElapsedTime,
    Menu,
    MenuBody,
    MenuTrigger,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  template: `
    @if (shown(); as view) {
      <div class="chat-pane__placement-control">
        <div class="chat-pane__placement-menu">
          <button
            type="button"
            [class]="trigger()?.class ?? 'chat-pane__placement-chip'"
            [appMenuTrigger]="menu"
            [attr.aria-label]="trigger() ? label() : null"
          >
            @if (trigger(); as trigger) {
              <ng-container
                [ngTemplateOutlet]="trigger.content"
                [ngTemplateOutletContext]="{ $implicit: view }"
              />
            } @else {
              {{ label() }}
            }
          </button>
          <app-menu
            #menu
            panelClass="chat-pane__placement-panel"
            placement="bottom-start"
            [label]="label()"
            [items]="items"
            (itemSelect)="select($event)"
          >
            <ng-template appMenuBody>
              @if (view.exceptionState) {
                <div class="chat-pane__placement-state">{{ view.exceptionState }}</div>
              }
              <div class="chat-pane__placement-heading">
                <strong>{{ view.machineName }}</strong>
                @if (view.environmentId) {
                  <span>…{{ view.environmentId.slice(-6) }}</span>
                }
              </div>
              <app-chat-machine-facts [view]="view" />
            </ng-template>
          </app-menu>
        </div>
        @if (view.deviceOffline) {
          <div class="chat-pane__placement-note" role="status">
            {{ "sessionsView.waitingForDevice" | t }}
          </div>
        } @else if (view.workspaceResultReconciling || view.syncElapsed !== undefined) {
          <div class="chat-pane__placement-note" role="status">
            {{ "sessionsView.syncingCloudFilesDetail" | t }}
            @if (!view.workspaceResultReconciling) {
              · <app-elapsed-time [startMs]="view.syncElapsed" />
            }
          </div>
        }
      </div>
    }
  `,
  styleUrl: "./styles/placement.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPanePlacement {
  readonly placement = input.required<ChatPanePlacementProps>();
  readonly trigger = input<ChatPanePlacementTrigger>();

  private readonly machine = createChatMachinePresentation(this.placement);
  protected readonly shown = computed(() => {
    const view = this.machine();
    return view?.showPlacementMenu ? view : null;
  });
  protected readonly label = computed(() => {
    const view = this.shown();
    return view ? (this.trigger()?.label(view) ?? view.label) : "";
  });
  protected readonly items = computed((): readonly MenuEntry[] =>
    (this.shown()?.actions ?? [])
      .filter((action) => action.visible)
      .map((action) => ({
        id: action.id,
        label: action.label,
        class: `session-menu__item ${action.className}`,
        variant: action.destructive ? "danger" : undefined,
        disabled: Boolean(action.disabledReason),
        title: action.disabledReason,
        icon: iconFor(action.icon),
      })),
  );

  protected select(event: MenuSelectEvent): void {
    this.shown()
      ?.actions.find((action) => action.id === event.detail.id)
      ?.onClick?.();
  }
}
