import { t } from "@ui/lib/reactive/i18n.ts";
import type { GatewayNetworkAccess } from "@ui/pages/config/security-model.ts";
import type { SettingsStatusKind } from "../../../shared/settings-kit/settings-status";

const AUTH_VALUES = new Set(["none", "token", "password", "trusted-proxy", "unknown"]);

/** A row value. `kind` is null where nothing vouches for it or warns about it. */
export type AccessFact = {
  readonly label: string;
  readonly kind: SettingsStatusKind | null;
  readonly detail?: string;
};

export function gatewayAuthFact(auth: string, reported: boolean): AccessFact {
  return {
    label: AUTH_VALUES.has(auth) ? t(`quickSettings.security.gatewayAuthValue.${auth}`) : auth,
    kind: auth === "none" ? "warn" : reported ? "ok" : null,
  };
}

export function networkAccessFact(access: GatewayNetworkAccess, auth: string): AccessFact {
  return {
    label: t(`quickSettings.security.networkAccessValue.${access.kind}`),
    kind: networkAccessKind(access, auth),
    detail: networkAccessDetail(access),
  };
}

function networkAccessDetail(access: GatewayNetworkAccess): string | undefined {
  const detail = (key: string, values?: Record<string, string>) =>
    t(`quickSettings.security.networkAccessDetail.${key}`, values);
  switch (access.kind) {
    case "unknown":
    case "reportedLoopback":
    case "reportedAllInterfaces":
      return undefined;
    case "custom":
      return detail("configuredHost", { host: access.host });
    case "via":
      return detail("via", { host: access.host });
    case "reportedTailnet":
    case "reportedHost":
      return detail("listening", { host: access.host });
    case "reportedServe":
    case "reportedFunnel":
      return detail(access.kind);
    default:
      return detail("configured");
  }
}

function networkAccessKind(access: GatewayNetworkAccess, auth: string): "ok" | "warn" | null {
  switch (access.kind) {
    case "funnel":
    case "reportedFunnel":
      return "warn";
    case "reportedLoopback":
      return "ok";
    case "unknown":
    case "default":
    case "loopback":
      return null;
    default:
      if (auth === "none") return "warn";
      return access.kind === "reportedServe" || access.kind === "reportedTailnet" ? "ok" : null;
  }
}
