import { computed, inject, type Signal } from "@angular/core";
import { gatewayOriginScope } from "@openclaw/gateway-client/browser";
import { registerConnectionRecoveryEnglish } from "@ui/i18n/locales/en-connection-recovery.ts";
import { formatGatewayHost } from "@ui/lib/gateway-host.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { I18nService } from "../../core/i18n/i18n.service";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";

/** A link asked for another gateway. Nothing connects to it before confirm(). */
export type GatewayConfirmation = {
  readonly title: string;
  readonly summary: string;
  readonly currentLabel: string;
  readonly currentUrl: string;
  readonly nextLabel: string;
  readonly nextUrl: string;
  readonly notes: readonly string[];
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  confirm(): void;
  /** Stays on the current gateway and forgets the credentials of the link. */
  cancel(): void;
};

/** Call in an injection context. */
export function injectGatewayConfirmation(): Signal<GatewayConfirmation | null> {
  const runtime = inject(APPLICATION_RUNTIME);
  const gateway = inject(GatewayService);
  const i18n = inject(I18nService);
  i18n.registerEnglish(registerConnectionRecoveryEnglish);
  const t = (key: string, params?: Record<string, string>) =>
    i18n.t(`connection.switchGateway.${key}`, params);
  const confirm = () => runtime.confirmPendingGatewayConnection();
  const cancel = () => runtime.cancelPendingGatewayConnection();

  return computed(() => {
    const pending = runtime.pendingGatewayConnection;
    if (!pending) {
      return null;
    }
    gateway.snapshot();
    const currentUrl = gateway.store.connection.gatewayUrl.trim();
    const nextUrl = pending.gatewayUrl;
    const host = formatGatewayHost(nextUrl);
    const otherOrigin =
      currentUrl !== "" && gatewayOriginScope(currentUrl) !== gatewayOriginScope(nextUrl);
    return {
      title: t("title"),
      summary: t("summary"),
      currentLabel: t("current"),
      currentUrl: currentUrl || i18n.t("common.na"),
      nextLabel: t("next"),
      nextUrl,
      notes: [
        t("note", { host }),
        ...(pending.token ? [t("noteToken")] : []),
        ...(otherOrigin ? [t("noteScoped", { host: formatGatewayHost(currentUrl) })] : []),
      ],
      confirmLabel: t("confirm", { host }),
      cancelLabel: t("cancel"),
      confirm,
      cancel,
    };
  });
}
