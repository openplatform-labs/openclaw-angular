import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/20.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ChannelsProps } from "../state/channel-props";
import { createWhatsAppFirstMessage, formatPhone } from "../state/whatsapp-setup";
import { WhatsAppStatus } from "./whatsapp-status";

/** The phone is linked. Says how to write to the agent and shows when the message arrived. */
@Component({
  selector: "app-whatsapp-first-message",
  imports: [Button, IconDirective, InlineAlert, ModalActions, TranslatePipe, WhatsAppStatus],
  template: `
    <div class="whatsapp-setup__linked">
      <span class="whatsapp-setup__check"><svg [appIcon]="checkmark"></svg></span>
      <div class="whatsapp-setup__linked-text">
        <span class="channels-wizard__message">{{ "channels.setup.whatsappConnected" | t }}</span>
        @if (setup.phone(); as phone) {
          <span class="whatsapp-setup__detail">{{ phone }}</span>
        }
      </div>
    </div>
    @if (setup.received()) {
      <app-whatsapp-status [label]="'channels.setup.whatsappReceived' | t" [detail]="replies()" />
    } @else if (!setup.disabled()) {
      <p class="channels-wizard__note">{{ instruction() }}</p>
      @for (request of requests(); track request.requestId) {
        <div class="whatsapp-setup__request">
          <span class="whatsapp-setup__request-text">{{
            "channels.setup.whatsappRequest" | t: { sender: request.sender }
          }}</span>
          <button
            appButton
            type="button"
            [disabled]="!!view().channels.pairingBusy || !view().canManagePairing"
            (click)="setup.allow(request.request)"
          >
            {{ "channels.setup.whatsappAllow" | t }}
          </button>
        </div>
      }
      @if (setup.failure(); as failure) {
        <app-inline-alert tone="danger">{{ failure }}</app-inline-alert>
      }
      @if (setup.allowed(); as sender) {
        <p class="channels-wizard__note" role="status">
          {{ "channels.setup.whatsappAllowed" | t: { sender } }}
        </p>
      }
      <app-whatsapp-status waiting [label]="'channels.setup.whatsappWaitingMessage' | t" />
    }
    <openclaw-modal-actions class="channels-wizard__footer">
      <button
        appButton
        type="button"
        size="md"
        [kind]="closing() ? 'primary' : 'secondary'"
        [attr.data-modal-primary-focus]="closing() ? '' : null"
        (click)="view().wizardHost.close()"
      >
        {{ "channels.setup.done" | t }}
      </button>
      @if (setup.received() && setup.chat(); as chat) {
        <button
          appButton
          type="button"
          size="md"
          data-modal-primary-focus
          (click)="view().wizardHost.openWhatsAppChat(chat.agentId)"
        >
          {{ "channels.setup.whatsappOpenChat" | t }}
        </button>
      }
    </openclaw-modal-actions>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .whatsapp-setup__linked,
    .whatsapp-setup__request {
      display: flex;
      gap: var(--space-3);
      align-items: center;
    }

    .whatsapp-setup__check {
      display: grid;
      flex: none;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: var(--radius-full);
      background: var(--ok-subtle);
      color: var(--ok);
    }

    .whatsapp-setup__linked-text {
      display: grid;
      gap: 2px;
    }

    .whatsapp-setup__detail {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    .whatsapp-setup__request {
      justify-content: space-between;
      padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
      border-radius: var(--menu-item-radius);
      background: var(--bg-hover);
      color: var(--text);
      font-size: var(--control-ui-text-sm);
    }

    .whatsapp-setup__request-text {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WhatsAppFirstMessage {
  readonly view = input.required<ChannelsProps>();
  readonly accountId = input.required<string>();

  protected readonly checkmark = checkmark;
  protected readonly setup = createWhatsAppFirstMessage({
    controls: () => this.view(),
    accountId: () => this.accountId(),
  });
  /** Nothing is left to do here but to close. */
  protected readonly closing = computed(
    () => this.setup.disabled() || (this.setup.received() && !this.setup.chat()),
  );
  protected readonly replies = computed(() =>
    this.setup.chat()
      ? t("channels.setup.whatsappReceivedChat")
      : t("channels.setup.whatsappReceivedWhatsApp"),
  );
  protected readonly instruction = computed(() =>
    this.setup.separate()
      ? t("channels.setup.whatsappSayHiSeparate", {
          phone: this.setup.phone() ?? t("channels.setup.whatsappThisNumber"),
        })
      : t("channels.setup.whatsappSayHiPersonal"),
  );
  protected readonly requests = computed(() =>
    this.setup.requests().map((request) => ({
      requestId: request.requestId,
      request,
      sender: formatPhone(request.senderId) ?? request.senderId,
    })),
  );
}
