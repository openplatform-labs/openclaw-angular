import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import server from "@carbon/icons/es/bare-metal-server/16.js";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import inProgress from "@carbon/icons/es/in-progress/20.js";
import shieldAlert from "@carbon/icons/es/shield--alert/20.js";
import time from "@carbon/icons/es/time/20.js";
import type { LoginFailureFeedback } from "@ui/components/login-gate-feedback.ts";
import { formatGatewayHost } from "@ui/lib/gateway-host.ts";
import { createVisiblePoll } from "../../core/adapters/visible-poll";
import { I18nService } from "../../core/i18n/i18n.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective, type CarbonIcon } from "../../shared/carbon/icon.directive";
import { CdsButton } from "../../shared/carbon/elements/button";
import { Spinner } from "../../shared/ui/spinner";
import type { LoginConnection } from "../root/login-connection";
import { ConnectCommand } from "./connect-command";
import { FailureFooter, FailureSteps } from "./failure-steps";
import { LoginForm } from "./login-form";
import type { LoginRefresh } from "./login-refresh";
import { returnFocusAfter } from "./lost-focus";

/** The login page while something else than address and secret is needed, such as an approval. */
@Component({
  selector: "app-login-status",
  imports: [
    CdsButton,
    ConnectCommand,
    FailureFooter,
    FailureSteps,
    IconDirective,
    LoginForm,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./login-status.html",
  styleUrls: ["./login-body.css", "./login-status.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginStatus {
  private readonly i18n = inject(I18nService);

  readonly connection = input.required<LoginConnection>();
  readonly feedback = input.required<LoginFailureFeedback>();
  readonly refresh = input.required<LoginRefresh>();
  readonly canPair = input(false);
  /** The person wants to pair this browser with a code. */
  readonly pair = output();

  private readonly refreshButton = viewChild("refreshButton", {
    read: ElementRef<HTMLElement>,
  });
  protected readonly chevronRight = chevronRight;
  protected readonly server = server;
  protected readonly icon = computed(
    (): CarbonIcon =>
      ({ pending: inProgress, warn: time, danger: shieldAlert })[this.feedback().tone],
  );
  protected readonly state = computed(() => this.connection().state());
  protected readonly host = computed(() => formatGatewayHost(this.state().gatewayUrl));
  protected readonly waiting = computed(
    () => this.feedback().kind === "pairing-required" && this.state().reconnectPending,
  );
  protected readonly connectLabel = computed(() => {
    const { kind } = this.feedback();
    if (kind === "pairing-rejected" || kind === "pairing-expired") {
      return this.i18n.t("login.failure.pairing.requestAgain");
    }
    return this.i18n.t(this.waiting() ? "login.failure.pairing.checkNow" : "common.connect");
  });
  protected readonly refreshLabel = computed(() => {
    const status = this.refresh().status();
    return status === "idle"
      ? this.feedback().refreshAction?.label
      : this.i18n.t(status === "running" ? "common.refreshing" : "common.retry");
  });

  private readonly now = signal(Date.now());
  protected readonly retryLabel = computed(() => {
    const seconds = Math.ceil(((this.state().reconnectAt ?? 0) - this.now()) / 1000);
    return seconds > 0
      ? this.i18n.t("login.failure.busy.countdown", { seconds: String(seconds) })
      : this.i18n.t("login.failure.busy.retrying");
  });

  constructor() {
    returnFocusAfter(() => this.refresh().status() === "running", this.refreshButton);
    createVisiblePoll(1_000, () => this.now.set(Date.now()), {
      enabled: () => {
        const { reconnectPending, reconnectAt, lastErrorCode } = this.state();
        return (
          reconnectPending && lastErrorCode === "GATEWAY_BUSY" && (reconnectAt ?? 0) > this.now()
        );
      },
      immediate: true,
    });
  }
}
