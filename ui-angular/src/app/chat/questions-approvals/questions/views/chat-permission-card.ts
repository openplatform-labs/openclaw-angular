import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { NodePermissionRequest } from "@openclaw/gateway-protocol/node-permissions";
import { Button } from "../../../../shared/ui/button";
import { ChatActionCard } from "../../../tools/cards/action-card";
import { createPermissionCard } from "../permission-card";

/** A device has to allow something before the agent can go on. */
@Component({
  selector: "openclaw-chat-permission-card",
  imports: [Button, ChatActionCard],
  template: `
    @let view = card.view();
    <app-chat-action-card icon="shieldCheck" [heading]="view.title">
      <p>{{ view.neededOn }}</p>
      <p>{{ view.guidance }}</p>
      @if (view.following) {
        <p>{{ view.following }}</p>
      }
      @if (view.action; as action) {
        <button appButton type="button" size="md" [disabled]="action.disabled" (click)="card.run()">
          {{ action.label }}
        </button>
      }
      @if (view.error) {
        <p class="chat-permission-card__alert" role="alert">{{ view.error }}</p>
      }
    </app-chat-action-card>
  `,
  styleUrl: "./styles/action-cards.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPermissionCard {
  readonly request = input.required<NodePermissionRequest>();
  /** Sends a message that asks the agent to go on. A function, because without it the button is off. */
  readonly onRetry = input<(message: string) => void>();

  protected readonly card = createPermissionCard({
    props: computed(() => ({ request: this.request(), onRetry: this.onRetry() })),
  });
}
