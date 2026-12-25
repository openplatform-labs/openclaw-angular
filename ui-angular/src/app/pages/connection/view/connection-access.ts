import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { gatewayCredentialScope } from "@openclaw/gateway-client/browser";
import type { GatewayHelloOk } from "@ui/api/gateway.ts";
import { isRemoteControlUiIngress } from "@ui/app/remote-ingress.ts";
import { formatGatewayHost } from "@ui/lib/gateway-host.ts";
import { classifyGatewaySecret } from "@ui/lib/gateway-secret-shape.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSecretInput } from "../../../shared/settings-kit/settings-secret-input";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { Spinner } from "../../../shared/ui/spinner";
import { ConnectionPageStore } from "../state/connection-page.store";

type GatewayAuthMode = NonNullable<NonNullable<GatewayHelloOk["snapshot"]>["authMode"]>;

const AUTH_MODE_KEYS: Record<GatewayAuthMode, string> = {
  none: "connection.access.auth.none",
  token: "connection.access.auth.token",
  password: "connection.access.auth.password",
  "trusted-proxy": "connection.access.auth.trustedProxy",
};

function formatTick(tickIntervalMs: number | undefined): string | null {
  if (!tickIntervalMs) return null;
  const seconds = tickIntervalMs / 1000;
  return `${seconds.toFixed(tickIntervalMs % 1000 === 0 ? 0 : 1)}s`;
}

/** The state of the connection, and the address and secret it uses. */
@Component({
  selector: "app-connection-access",
  imports: [
    Button,
    SettingsRow,
    SettingsSecretInput,
    SettingsSection,
    SettingsStatus,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./connection-access.html",
  styleUrls: ["../../../shared/config-form/styles/field.css", "../connection.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionAccess {
  protected readonly store = inject(ConnectionPageStore);
  protected readonly view = this.store.view;
  private readonly url = viewChild<ElementRef<HTMLInputElement>>("url");

  protected readonly remoteIngress = isRemoteControlUiIngress();
  private readonly authMode = computed(() => this.view().hello?.snapshot?.authMode);
  /** Unknown as soon as the address points to another gateway. */
  protected readonly draftAuthMode = computed(() => {
    const { settings, liveGatewayUrl } = this.view();
    return gatewayCredentialScope(settings.gatewayUrl) === gatewayCredentialScope(liveGatewayUrl)
      ? this.authMode()
      : undefined;
  });
  protected readonly statusKind = computed(() => {
    if (this.store.connected()) return "ok";
    return this.view().lastError && !this.store.busy() ? "danger" : "warn";
  });
  protected readonly statusLabel = computed(() => {
    const { phase } = this.view();
    return t(`connection.access.status.${phase === "stopped" ? "offline" : phase}`);
  });
  protected readonly statusFacts = computed(() => {
    const { hello, liveGatewayUrl } = this.view();
    const connected = this.store.connected();
    const authMode = this.authMode();
    const tick = connected ? formatTick(hello?.policy?.tickIntervalMs) : null;
    return [
      formatGatewayHost(liveGatewayUrl),
      connected && authMode ? t(AUTH_MODE_KEYS[authMode]) : null,
      tick ? t("connection.access.tick", { tick }) : null,
    ].filter((fact) => fact !== null);
  });
  protected readonly secretHint = computed(() => {
    const authMode = this.draftAuthMode();
    if (authMode === "password") return "connection.access.passwordHint";
    return authMode === "token" ? "connection.access.tokenHint" : "connection.access.secretHint";
  });
  protected readonly setupCode = computed(
    () => classifyGatewaySecret(this.view().secret) === "setup-code",
  );

  protected readonly reloadRequired = computed(() => this.view().phase === "reload-required");
  protected readonly submitting = computed(() => this.store.busy() && !this.view().dirty);
  /** Nothing is waiting to be applied: the button only connects again. */
  protected readonly quiet = computed(
    () => this.reloadRequired() || (this.store.connected() && !this.view().dirty),
  );
  protected readonly actionLabel = computed(() => {
    if (this.quiet()) return t("connection.access.reconnect");
    const { phase, lastError } = this.view();
    if (this.submitting()) {
      return t(
        phase === "reconnecting"
          ? "connection.access.status.reconnecting"
          : "connection.access.status.connecting",
      );
    }
    if (this.store.connected() || this.store.busy()) return t("connection.access.applyReconnect");
    return t(lastError ? "connection.access.retry" : "common.connect");
  });

  /** The button goes away, so the keyboard continues in the field. */
  protected discard(event: MouseEvent): void {
    if (event.detail === 0) this.url()?.nativeElement.focus();
    this.view().onDiscardConnection();
  }

  protected connect(): void {
    if (this.quiet()) this.view().onReconnect();
    else this.view().onConnect();
  }
}
