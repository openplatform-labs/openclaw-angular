import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
  type TemplateRef,
} from "@angular/core";
import { registerModelSetupEnglish } from "@ui/i18n/locales/en-model-setup.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createInterval, createTimeout } from "../../core/adapters/timers";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { InlineAlert } from "../ui/inline-alert";
import { CopyText } from "./copy-text";
import { SignInBadge } from "./sign-in-badge";
import { SignInLink } from "./sign-in-link";
import type { WizardStep } from "./step-context";

registerEnglishCatalog(registerModelSetupEnglish);

const SLOW_MS = 45_000;
const EXPIRY_TICK_MS = 15_000;
const EXPIRY_VISIBLE_MINUTES = 5;
const MINUTE_MS = 60_000;

/**
 * A sign-in that goes on in another tab, with or without a code to compare. It follows how long the
 * gateway has waited and how long the code is valid. What is wrong stands at the end, so that
 * nothing above it moves.
 */
@Component({
  selector: "app-browser-sign-in",
  imports: [CopyText, InlineAlert, SignInBadge, SignInLink, TranslatePipe],
  templateUrl: "./browser-sign-in.html",
  styleUrl: "./browser-sign-in.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserSignIn {
  /** Undefined until the gateway has started the sign-in. */
  readonly step = input<WizardStep>();
  /** The tab opens by itself as soon as the gateway knows the address. */
  readonly browserHandoff = input(false);
  /** The gateway waits for the browser, and not for an answer in this window. */
  readonly waiting = input(false);
  readonly brandId = input<string>();
  readonly providerLabel = input<string>();
  readonly icon = input<TemplateRef<unknown>>();

  protected readonly url = computed(() => this.step()?.externalUrl);
  protected readonly code = computed(() => this.step()?.deviceCode);
  protected readonly preparing = computed(
    () => this.browserHandoff() && !this.url() && !this.code(),
  );

  private readonly slow = signal(false);
  private readonly validity = computed(
    () => ({ step: this.step()?.id, minutes: this.code()?.expiresInMinutes }),
    {
      equal: (previous, next) => previous.step === next.step && previous.minutes === next.minutes,
    },
  );
  private readonly deadline = computed(() => {
    const { minutes } = this.validity();
    return minutes === undefined ? undefined : Date.now() + minutes * MINUTE_MS;
  });
  private readonly now = linkedSignal({ source: this.deadline, computation: () => Date.now() });
  protected readonly minutesLeft = computed(() => {
    const deadline = this.deadline();
    return deadline === undefined ? undefined : Math.ceil((deadline - this.now()) / MINUTE_MS);
  });
  protected readonly expired = computed(() => (this.minutesLeft() ?? 1) <= 0);
  protected readonly expiry = computed(() => {
    const minutes = this.minutesLeft();
    if (minutes === undefined || minutes <= 0 || minutes > EXPIRY_VISIBLE_MINUTES) return "";
    return minutes > 1
      ? t("modelSetup.wizard.expires", { count: String(minutes) })
      : t("modelSetup.wizard.expiresSoon");
  });

  protected readonly refusal = computed(() => {
    const step = this.step();
    return step?.reason && step.progressMessage ? formatUiExternalText(step.progressMessage) : "";
  });
  protected readonly stillWaiting = computed(
    () => this.waiting() && this.slow() && !this.code() && !this.refusal(),
  );
  protected readonly lead = computed(() => {
    const step = this.step();
    const code = this.code();
    const provider = this.providerLabel() || t("modelSetup.wizard.signInPage");
    if (!this.waiting() && step?.message) {
      return formatUiExternalText(step.message);
    }
    if (code) {
      return this.url()
        ? t("modelSetup.wizard.deviceCodeOpened", { provider })
        : (code.message ?? t("modelSetup.wizard.deviceCodeEnter"));
    }
    if (this.browserHandoff()) {
      return t("modelSetup.wizard.browserInstructions");
    }
    return t(
      this.waiting()
        ? "modelSetup.wizard.browserOpened"
        : "modelSetup.wizard.browserOpenedContinue",
      { provider },
    );
  });
  /** For screen readers. The turning ring says it to the others. */
  protected readonly status = computed(() => {
    if (this.preparing()) return t("modelSetup.wizard.starting");
    if (!this.waiting()) return "";
    if (this.stillWaiting()) return t("modelSetup.wizard.stillWaiting");
    const provider = this.providerLabel();
    return (
      this.step()?.progressMessage ??
      (provider
        ? t("modelSetup.wizard.waitingForProvider", { provider })
        : t("modelSetup.wizard.waiting"))
    );
  });

  constructor() {
    createTimeout(
      () => this.slow.set(true),
      () => (this.preparing() ? undefined : SLOW_MS),
    );
    createInterval(
      () => this.now.set(Date.now()),
      () => (this.deadline() === undefined ? undefined : EXPIRY_TICK_MS),
    );
  }
}
