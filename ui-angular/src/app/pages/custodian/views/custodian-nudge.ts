import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { CustodianEventNudge } from "@ui/pages/custodian/event-nudge.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";

const TEXTS = {
  "channel-auth": "custodian.nudge.channelAuth",
  "channel-disconnected": "custodian.nudge.channelDisconnected",
  "channel-degraded": "custodian.nudge.channelDegraded",
} as const;

/** Something went wrong on the gateway. A click asks the custodian about it. */
@Component({
  selector: "app-custodian-event-nudge-view",
  imports: [IconButton, TranslatePipe],
  template: `
    <button
      class="custodian__nudge-action"
      type="button"
      [disabled]="disabled()"
      (click)="send.emit()"
    >
      {{ text() }}
    </button>
    <button
      appIconButton
      class="custodian__nudge-dismiss"
      [size]="28"
      [icon]="close"
      [label]="'custodian.nudge.dismiss' | t"
      (click)="dismiss.emit()"
    ></button>
  `,
  styleUrl: "./styles/nudge.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "custodian__nudge", role: "status" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianEventNudgeView {
  readonly nudge = input.required<CustodianEventNudge>();
  readonly disabled = input(false, { transform: flag });
  readonly send = output<void>();
  readonly dismiss = output<void>();

  protected readonly close = iconFor("x");
  protected readonly text = computed(() => {
    const { kind, channelLabel } = this.nudge();
    return kind === "config-reload"
      ? t("custodian.nudge.configReload")
      : t(TEXTS[kind], { channel: channelLabel ?? t("custodian.nudge.channelFallback") });
  });
}

/** After the first model: connect a messaging app, or say that the state of them is not known. */
@Component({
  selector: "app-custodian-channel-onboarding-nudge",
  imports: [CdsButton, IconButton, TranslatePipe],
  template: `
    <div class="custodian__nudge-copy">
      <strong>{{
        (error() ? "custodian.nudge.channelStatusErrorTitle" : "custodian.nudge.channelSetupTitle")
          | t
      }}</strong>
      <span>{{
        (error() ? "custodian.nudge.channelStatusErrorBody" : "custodian.nudge.channelSetupBody")
          | t
      }}</span>
    </div>
    <cds-button
      class="custodian__nudge-cta"
      size="sm"
      [disabled]="error() && retrying()"
      (click)="run()"
      >{{
        (!error()
          ? "custodian.nudge.channelSetupAction"
          : retrying()
            ? "common.loading"
            : "common.retry"
        ) | t
      }}</cds-button
    >
    <button
      appIconButton
      class="custodian__nudge-dismiss"
      [size]="28"
      [icon]="close"
      [label]="'custodian.nudge.channelSetupDismiss' | t"
      (click)="dismiss.emit()"
    ></button>
  `,
  styleUrl: "./styles/nudge.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "custodian__nudge custodian__nudge--channel-onboarding",
    "[attr.role]": "error() ? 'alert' : 'status'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianChannelOnboardingNudge {
  readonly error = input(false, { transform: flag });
  readonly retrying = input(false, { transform: flag });
  readonly action = output<void>();
  readonly dismiss = output<void>();

  protected readonly close = iconFor("x");

  protected run(): void {
    if (!this.error() || !this.retrying()) {
      this.action.emit();
    }
  }
}
