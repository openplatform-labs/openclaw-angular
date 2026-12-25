import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  untracked,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";
import { Spinner } from "../../../shared/ui/spinner";
import type { ChannelsProps } from "../state/channel-props";
import { WhatsAppStatus } from "./whatsapp-status";

/** The code that the phone has to scan, with how to do that. */
@Component({
  selector: "app-whatsapp-link",
  imports: [Button, ModalActions, Spinner, TranslatePipe, WhatsAppStatus],
  template: `
    <div class="whatsapp-link">
      <div class="whatsapp-link__code">
        @if (code(); as code) {
          <img width="184" height="184" [src]="code" [alt]="'channels.setup.whatsappQrAlt' | t" />
        } @else {
          <div class="whatsapp-link__placeholder" aria-hidden="true">
            @if (!ended()) {
              <app-spinner [size]="24" />
            }
          </div>
        }
      </div>
      <ol class="whatsapp-link__steps">
        <li>{{ "channels.setup.whatsappStepOpen" | t }}</li>
        <li>{{ "channels.setup.whatsappStepLinkedDevices" | t }}</li>
        <li>{{ "channels.setup.whatsappStepScan" | t }}</li>
      </ol>
    </div>
    @if (ended()) {
      <app-whatsapp-status
        [label]="ending().label"
        [detail]="ending().detail"
        [role]="view().channels.whatsappLoginExpired ? 'status' : 'alert'"
      />
    } @else {
      <app-whatsapp-status waiting [label]="waitingLabel()" [detail]="waitingDetail()" />
    }
    <openclaw-modal-actions class="channels-wizard__footer">
      <button
        appButton
        type="button"
        kind="secondary"
        size="md"
        (click)="view().wizardHost.close()"
      >
        {{ "common.cancel" | t }}
      </button>
      @if (ended()) {
        <button
          appButton
          type="button"
          size="md"
          data-modal-primary-focus
          (click)="view().onWhatsAppStart(false)"
        >
          {{ "channels.setup.whatsappNewCode" | t }}
        </button>
      }
    </openclaw-modal-actions>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .whatsapp-link {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: var(--space-5);
      align-items: center;
    }

    img,
    .whatsapp-link__placeholder {
      display: grid;
      box-sizing: border-box;
      width: 184px;
      height: 184px;
      place-items: center;
      border-radius: var(--radius-md);
    }

    /* Phones read only dark codes on white, also in the dark theme and in forced colours. */
    img {
      padding: var(--space-2);
      border: 1px solid var(--border);
      background: var(--qr-bg);
      forced-color-adjust: none;
    }

    .whatsapp-link__placeholder {
      background: var(--bg-hover);
      color: var(--muted);
    }

    .whatsapp-link__steps {
      display: grid;
      gap: var(--space-3);
      margin: 0;
      padding: 0;
      color: var(--text);
      font-size: var(--control-ui-text-md);
      line-height: 1.4;
      list-style: none;
      counter-reset: whatsapp-step;

      > li {
        display: grid;
        grid-template-columns: 22px minmax(0, 1fr);
        gap: var(--space-2);
        counter-increment: whatsapp-step;

        &::before {
          display: grid;
          width: 22px;
          height: 22px;
          place-items: center;
          border-radius: var(--radius-full);
          background: var(--bg-hover);
          color: var(--muted);
          font-size: var(--control-ui-text-xs);
          font-weight: 600;
          content: counter(whatsapp-step);
        }
      }
    }

    @media (max-width: 560px) {
      .whatsapp-link {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
      }

      .whatsapp-link__steps {
        justify-self: stretch;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WhatsAppLink {
  readonly view = input.required<ChannelsProps>();

  protected readonly code = computed(() => this.view().channels.whatsappLoginQrDataUrl);
  /** The login gave up, because the code expired or for the reason that it says. */
  protected readonly ended = computed(() => {
    const { channels, mutationBusy } = this.view();
    const busy = mutationBusy?.whatsapp || channels.whatsappBusy;
    return !this.code() && !busy && Boolean(channels.whatsappLoginMessage);
  });
  protected readonly ending = computed(() => {
    const { whatsappLoginExpired, whatsappLoginMessage } = this.view().channels;
    return whatsappLoginExpired
      ? { label: t("channels.setup.whatsappCodeExpired"), detail: "" }
      : { label: t("channels.setup.whatsappCodeEnded"), detail: whatsappLoginMessage ?? "" };
  });
  protected readonly waitingLabel = computed(() =>
    this.code()
      ? t("channels.setup.whatsappWaitingScan")
      : t("channels.setup.whatsappPreparingCode"),
  );
  protected readonly waitingDetail = computed(() =>
    this.code() ? t("channels.setup.whatsappCodeRefreshes") : "",
  );

  constructor() {
    const dialog = inject(ModalDialog, { optional: true });
    // The button that asks for a new code goes away with the click on it.
    afterRenderEffect(() => {
      this.ended();
      untracked(() => dialog?.focusContent());
    });
  }
}
