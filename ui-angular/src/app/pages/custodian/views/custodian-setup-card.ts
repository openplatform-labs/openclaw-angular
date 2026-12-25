import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { nativeSetupCapability } from "@ui/app/native-setup.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type {
  CustodianAutoSetup,
  SetupAutoCandidate,
} from "@ui/pages/custodian/custodian-auto-setup.ts";
import type { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { StepControls } from "../../../shared/step-dialog/step-controls";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import type { CustodianSetupActions } from "../surface/custodian-actions";

/**
 * Connects the first model during onboarding: what the gateway found and uses by itself, what it
 * tried, the other models, and the sign-in to a provider.
 */
@Component({
  selector: "openclaw-custodian-setup-card",
  imports: [CdsButton, IconButton, Spinner, StepControls, TranslatePipe],
  templateUrl: "./custodian-setup-card.html",
  styleUrl: "./styles/setup-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianSetupCard {
  readonly store = input.required<CustodianSessionStore>();
  readonly actions = input.required<CustodianSetupActions>();

  protected readonly close = iconFor("x");
  private readonly context = inject(APPLICATION_CONTEXT);

  protected readonly setup = ownerSignal<CustodianSessionStore, CustodianAutoSetup>(this.store, {
    read: (store) => store.autoSetup,
    subscribe: (store, notify) => store.subscribe(notify),
  });
  protected readonly result = computed(() => this.setup().result);
  protected readonly native = ownerSignal(() => this.context.nativeDeviceSettings, {
    read: () => nativeSetupCapability(this.context),
    subscribe: (settings, notify) => settings?.subscribe(notify),
  });

  /** The gateway checks a model. */
  protected readonly checking = computed(() => this.actions().verifying() || this.setup().pending);
  protected readonly busy = computed(() => {
    const { phase } = this.setup().wizard.state;
    return (
      this.checking() || this.actions().answering() || phase === "starting" || phase === "step"
    );
  });
  protected readonly title = computed(() => {
    if (this.checking()) {
      return t("custodian.autoSetup.connecting");
    }
    const selected = this.result()?.selected;
    if (selected) {
      return t("custodian.autoSetup.using", {
        label: selected.label,
        modelRef: selected.modelRef,
        gateway: this.gatewayLabel(),
      });
    }
    return t(
      this.result()?.status === "needs-sign-in"
        ? "custodian.autoSetup.signInTitle"
        : "custodian.autoSetup.unavailableTitle",
    );
  });

  protected readonly signInProblem = computed(() => {
    const { state } = this.setup().wizard;
    return state.phase === "error" || state.phase === "cancelled" ? state.message : null;
  });
  protected readonly signInStep = computed(() => {
    const { state } = this.setup().wizard;
    return state.phase === "step"
      ? {
          ...state,
          title: state.step.title ? formatUiExternalText(state.step.title) : null,
          value: this.setup().wizardValue,
        }
      : null;
  });

  protected dismiss(): void {
    untracked(this.setup).dismiss();
  }

  protected setAnswer(value: unknown): void {
    untracked(this.setup).setWizardValue(value);
  }

  protected activate(candidate: SetupAutoCandidate): void {
    if (!untracked(this.busy)) {
      untracked(this.actions).activate(candidate);
    }
  }

  private gatewayLabel(): string {
    const gateway = this.native()?.currentGateway;
    if (gateway) {
      return gateway.name;
    }
    return (
      URL.parse(this.context.gateway.connection.gatewayUrl)?.hostname ??
      t("custodian.autoSetup.thisGateway")
    );
  }
}
