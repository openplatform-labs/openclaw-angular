import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import copy from "@carbon/icons/es/copy/16.js";
import help from "@carbon/icons/es/help/16.js";
import renew from "@carbon/icons/es/renew/16.js";
import { isDevicePairGatewayLoopbackOnlyError } from "@openclaw/gateway-protocol/device-pair-error-details";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { registerDevicePairSecureAccessEnglish } from "@ui/i18n/locales/en-device-pair-secure-access.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import type { DevicePairSetupAccess } from "@ui/lib/device-pair-setup.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import {
  SettingsSegmentedButtons,
  type SettingsSegmentedButton,
} from "../../../shared/settings-kit/settings-segmented-buttons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RadioGroup, type RadioOption } from "../../../shared/ui/radio-group";
import { Spinner } from "../../../shared/ui/spinner";
import type { DevicePairing, DevicePairingView } from "../../../shell/pairing/device-pairing";
import { SSH_HELP_URL } from "../state/ssh-machines";
import { PairingCode } from "./pairing-code";
import { PairingOutcome, type PairingEnd } from "./pairing-outcome";
import { PairingRequests } from "./pairing-request";
import { SecureAccess } from "./secure-access";
import { SshConnection } from "./ssh-connection";

registerEnglishCatalog(registerDevicesEnglish);
registerEnglishCatalog(registerDevicePairSecureAccessEnglish);

const PHONE_HELP_URL =
  "https://docs.openclaw.ai/channels/pairing#pair-from-the-control-ui-recommended";
const NODE_HELP_URL = "https://docs.openclaw.ai/gateway/pairing#one-paste-node-pairing";

const MESSAGES: Partial<Record<DevicePairing["lifecycle"]["phase"], string>> = {
  success: "devices.pairing.pairedTitle",
  "delivery-uncertain": "devices.pairing.deliveryUncertainTitle",
  expired: "devices.pairing.expiredTitle",
};

/**
 * Connects a new device with a setup code, or a machine over SSH. The shell supplies it through
 * DEVICE_PAIRING_VIEW and keeps its state, so it can be opened on every page.
 */
@Component({
  selector: "app-device-pairing-dialog",
  imports: [
    CdsButton,
    DialogHeader,
    IconDirective,
    InlineAlert,
    ModalActions,
    ModalDialog,
    PairingCode,
    PairingOutcome,
    RadioGroup,
    SecureAccess,
    SettingsSegmentedButtons,
    Spinner,
    SshConnection,
    TranslatePipe,
  ],
  templateUrl: "./device-pairing-dialog.html",
  styleUrl: "./device-pairing-dialog.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevicePairingDialog implements DevicePairingView {
  readonly pairing = input.required<DevicePairing>();

  protected readonly requests = new PairingRequests(this.pairing);
  protected readonly sshSelected = signal(false);
  protected readonly verifying = signal(false);
  protected readonly linkTarget = EXTERNAL_LINK_TARGET;
  protected readonly linkRel = buildExternalLinkRel();
  protected readonly copyIcon = copy;
  protected readonly helpIcon = help;
  protected readonly renewIcon = renew;

  private readonly lifecycle = computed(() => this.pairing().lifecycle);
  /** Only before a code exists, a machine can be added over SSH instead. */
  protected readonly sshConfig = computed(() =>
    this.lifecycle().phase === "selection" ? this.pairing().sshConfig : undefined,
  );
  protected readonly ssh = computed(() => this.sshConfig() !== undefined && this.sshSelected());
  protected readonly methods = computed<SettingsSegmentedButton<"pair" | "ssh">[]>(() => [
    { value: "pair", label: t("devices.ssh.pair") },
    { value: "ssh", label: t("devices.ssh.use") },
  ]);
  protected readonly accessOptions = computed<RadioOption<DevicePairSetupAccess>[]>(() =>
    (["full", "limited", "node"] as const).map((access) => ({
      value: access,
      label: t(`devices.pairing.${access}Access`),
      description: t(`devices.pairing.${access}AccessHint`),
    })),
  );
  protected readonly message = computed(() =>
    t(
      this.ssh()
        ? "devices.ssh.description"
        : (MESSAGES[this.lifecycle().phase] ?? "devices.pairing.subtitle"),
    ),
  );
  protected readonly helpUrl = computed(() => {
    if (this.ssh()) {
      return SSH_HELP_URL;
    }
    return this.lifecycle().access === "node" ? NODE_HELP_URL : PHONE_HELP_URL;
  });

  protected readonly setup = computed(() => {
    const lifecycle = this.lifecycle();
    return lifecycle.phase === "waiting" ? lifecycle.setup : undefined;
  });
  protected readonly end = computed<PairingEnd | undefined>(() => {
    const lifecycle = this.lifecycle();
    return lifecycle.phase === "success" ||
      lifecycle.phase === "delivery-uncertain" ||
      lifecycle.phase === "expired"
      ? lifecycle
      : undefined;
  });
  /** As a list, so that another end is a new message and a new button. */
  protected readonly ends = computed(() => {
    const end = this.end();
    return end ? [end] : [];
  });

  protected readonly choosing = computed(() => {
    const lifecycle = this.lifecycle();
    return (
      lifecycle.phase === "selection" ||
      (lifecycle.phase === "error" && lifecycle.source === "create")
    );
  });
  protected readonly canChoose = computed(
    () => !this.pairing().disconnected && !this.requests.running(),
  );
  protected readonly needsSecureAccess = computed(() => {
    const lifecycle = this.lifecycle();
    return (
      lifecycle.phase === "error" &&
      lifecycle.source === "create" &&
      lifecycle.access !== "node" &&
      isDevicePairGatewayLoopbackOnlyError(lifecycle.error)
    );
  });
  protected readonly failure = computed(() => {
    const lifecycle = this.lifecycle();
    if (lifecycle.phase !== "error" || this.needsSecureAccess()) {
      return null;
    }
    return lifecycle.source === "status"
      ? { title: "devices.pairing.statusFailed", message: lifecycle.message }
      : { title: "devices.pairing.failed", message: formatUiError(lifecycle.error) };
  });
  protected readonly retryLabel = computed(() => {
    const lifecycle = this.lifecycle();
    if (lifecycle.phase === "error" && lifecycle.source === "status") {
      return "devices.pairing.checkConnectionStatus";
    }
    return this.needsSecureAccess() ? "common.retry" : "devices.pairing.generateCode";
  });

  protected async refresh(): Promise<void> {
    if (this.requests.running()) {
      return;
    }
    if (await this.requests.run()) {
      showToast({ message: t("devices.pairing.failed"), severity: "error" });
    }
  }

  protected async copy(event: Event, code: string, label: HTMLElement): Promise<void> {
    const copied = await handleCopyButton(event, code, t("devices.pairing.copySetupCode"), {
      label,
    });
    if (!copied && this.requests.isOpen()) {
      showToast({ message: t("devices.pairing.copyFailed"), severity: "error" });
    }
  }
}
