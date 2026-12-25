import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type TemplateRef,
  untracked,
  viewChild,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/24.js";
import close from "@carbon/icons/es/close/16.js";
import {
  isProviderAuthFailureReason,
  resolveProviderAuthRecovery,
} from "@openclaw-src/plugins/provider-auth-failure.ts";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { registerModelSetupEnglish } from "@ui/i18n/locales/en-model-setup.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { WIZARD_COPY } from "@ui/pages/model-setup/wizard-copy.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { WizardViewProps } from "../../pages/model-providers/state/wizard-login";
import { flag } from "../carbon/carbon-element";
import { CdsButton } from "../carbon/elements/button";
import { IconDirective } from "../carbon/icon.directive";
import { ModalActions } from "../dialogs/modal-actions";
import { ModalDialog } from "../dialogs/modal-dialog";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { IconButton } from "../ui/icon-button";
import { InlineAlert } from "../ui/inline-alert";
import { BrowserSignIn } from "./browser-sign-in";
import { StepControls } from "./step-controls";
import { StepProgress } from "./step-progress";

export type { WizardViewProps };

registerEnglishCatalog(registerModelSetupEnglish);

const RECOVERY_LABELS = {
  retry: "modelSetup.wizard.retryStep",
  restart: "modelSetup.wizard.startAgain",
  "fix-paste": "modelSetup.wizard.startAgain",
  "open-settings": "modelSetup.wizard.openSettings",
  wait: null,
  admin: null,
} as const;
const RECOVERY_ADVICE = {
  wait: "modelSetup.wizard.waitThenRetry",
  admin: "modelSetup.wizard.askAdmin",
} as const;

/**
 * The dialog of a sign-in or setup that the gateway runs, from the start to the result:
 *
 *     <app-wizard-dialog [wizard]="view()" [signInIcon]="picture">
 *       <p>Shown under the message when it is done</p>
 *     </app-wizard-dialog>
 *
 * It is open while `wizard.state.phase` is not "idle", and closes only when the owner says so.
 */
@Component({
  selector: "app-wizard-dialog",
  imports: [
    BrowserSignIn,
    Button,
    CdsButton,
    CopyButton,
    IconButton,
    IconDirective,
    InlineAlert,
    ModalActions,
    ModalDialog,
    StepControls,
    StepProgress,
    TranslatePipe,
  ],
  templateUrl: "./wizard-dialog.html",
  styleUrl: "./wizard-dialog.css",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WizardDialog {
  readonly wizard = input.required<WizardViewProps>();
  /** The sign-in page opens by itself, so the dialog waits for the browser from the start. */
  readonly browserSignIn = input(false, { transform: flag });
  /** In place of the icon of the provider. */
  readonly signInIcon = input<TemplateRef<unknown>>();
  /** Gets the focus on closing when nothing had it on opening. */
  readonly returnFocusFallback = input<HTMLElement | null>(null);

  protected readonly checkmark = checkmark;
  protected readonly close = close;

  private readonly dialog = viewChild(ModalDialog);

  protected readonly state = computed(() => this.wizard().state);
  protected readonly phase = computed(() => {
    const { admissionPending, state } = this.wizard();
    return admissionPending && state.phase === "idle" ? "starting" : state.phase;
  });
  protected readonly copy = computed(() => WIZARD_COPY[this.wizard().mode]);
  protected readonly current = computed(() => {
    const state = this.state();
    return state.phase === "step" ? state : null;
  });
  protected readonly busy = computed(() => Boolean(this.wizard().busy || this.current()?.busy));
  protected readonly cancelable = computed(
    () => this.phase() === "starting" || this.phase() === "step",
  );
  protected readonly notices = computed(() => {
    const { refreshWarning, cancellationNotice, state } = this.wizard();
    const starting = state.phase === "starting" ? state.notice : null;
    return [refreshWarning, cancellationNotice, starting].filter((notice) => Boolean(notice));
  });

  protected readonly handoff = computed(() => {
    const step = this.current()?.step;
    return (
      this.browserSignIn() &&
      (this.phase() === "starting" || (step?.type === "progress" && step.executor === "gateway"))
    );
  });
  /** The person goes on in the browser, so the dialog has a close button instead of a header. */
  protected readonly signIn = computed(() => {
    const step = this.current()?.step;
    return this.handoff() || Boolean(step?.externalUrl || step?.deviceCode);
  });
  protected readonly title = computed(
    () => this.state().authLabel || this.current()?.step.title || t(this.copy().titleKey),
  );
  protected readonly fieldError = computed(() => {
    const current = this.current();
    if (!current) return null;
    const { externalAuthInput, step, validationError } = current;
    if (validationError) return validationError;
    return step.reason && step.progressMessage && (externalAuthInput || !this.signIn())
      ? formatUiExternalText(step.progressMessage)
      : null;
  });
  /** Not without other buttons: then the one in the corner is enough. */
  protected readonly offersCancel = computed(() => {
    const current = this.current();
    if (!current || (this.signIn() && !current.externalAuthInput)) return false;
    const { type, options = [] } = current.step;
    return type === "select" ? options.length <= 2 : type !== "progress";
  });

  protected readonly failure = computed(() => {
    const state = this.state();
    return state.phase === "error" || state.phase === "cancelled" ? state : null;
  });
  private readonly recovery = computed(() => {
    const state = this.state();
    return this.wizard().recovery &&
      state.phase === "error" &&
      isProviderAuthFailureReason(state.reason)
      ? resolveProviderAuthRecovery(state.reason)
      : null;
  });
  protected readonly recoveryLabel = computed(() => {
    const recovery = this.recovery();
    return recovery && RECOVERY_LABELS[recovery];
  });
  protected readonly advice = computed(() => {
    const recovery = this.recovery();
    return recovery === "wait" || recovery === "admin" ? RECOVERY_ADVICE[recovery] : null;
  });

  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    // Each phase brings other controls. The step controls ask for the focus themselves.
    afterRenderEffect(() => {
      const dialog = this.dialog();
      if (this.phase() !== "step") untracked(() => dialog?.focusContent());
    });
  }

  protected dismiss(event?: Event): void {
    event?.preventDefault();
    const { onCancel, onClose } = this.wizard();
    if (this.cancelable()) {
      onCancel();
    } else {
      onClose();
    }
  }

  protected recover(): void {
    const { recovery } = this.wizard();
    if (this.recovery() === "open-settings") {
      recovery?.onOpenSettings();
    } else {
      recovery?.onRetry();
    }
  }

  protected reload(): void {
    void retryStaleChunkReloadWhenReachable({ canReload: () => !this.destroyed });
  }
}
