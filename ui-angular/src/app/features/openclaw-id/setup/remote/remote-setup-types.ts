import { asNullableObjectRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { openClawIdErrorCode } from "@ui/lib/openclaw-id/ui-error.ts";

export type RemoteSetupStep =
  | "changes"
  | "sign"
  | "address"
  | "kit"
  | "confirm"
  | "expired"
  | "progress"
  | "failed"
  | "cancel"
  | "people"
  | "done"
  | "unsupported";

/** Whether the setup came to its end, or the page Access has to go on with a request. */
export type RemoteSetupOutcome = boolean | { readonly search: string };

export type RemoteSetupOptions = {
  readonly client: GatewayBrowserClient;
  readonly gateway: ApplicationGateway;
  /** `gateway.connectionRevision` when the person opened the setup. */
  readonly revision: number;
  readonly basePath: string;
  readonly status: OpenClawIdStatusResult;
  /** An upgrade from this tab was cut off, so that its outcome has to be told. */
  readonly interrupted: boolean;
  /** Remembers whether an upgrade is under way in this tab. */
  readonly attempt: (underWay: boolean) => void;
};

export type RemoteUpgrade = NonNullable<OpenClawIdStatusResult["upgrade"]>;

const REFUSALS = {
  linked_elsewhere: "openclawId.remoteAccountElsewhere",
  profile_linked: "openclawId.remoteAccountLinked",
  wrong_domain: "openclawId.errorAddressMismatch",
  setup_account_mismatch: "openclawId.remoteResumeAccount",
  profile_links_changed: "openclawId.remoteProfilesChanged",
  upgrade_requires_https: "openclawId.remoteRequiresHttps",
  upgrade_members_changed: "openclawId.remoteMembersChanged",
  upgrade_binding_changed: "openclawId.remoteBindingChanged",
  upgrade_work_unconfirmed: "openclawId.remoteWorkUnconfirmed",
  upgrade_inventory_unavailable: "openclawId.remoteInventoryUnavailable",
  upgrade_gateway_key_unavailable: "openclawId.remoteGatewayKeyUnavailable",
} as const;

export type RemoteRefusal =
  | (typeof REFUSALS)[keyof typeof REFUSALS]
  | "openclawId.remoteDiscoveryUnsupported"
  | "openclawId.remoteDiscoveryRefused";

/** The text for a refusal that the person can act on. The message of the server stays out. */
export function remoteRefusal(error: unknown): RemoteRefusal | undefined {
  const code = openClawIdErrorCode(error);
  if (code === "setup_refused") {
    const { step, httpStatus } =
      asNullableObjectRecord(asNullableObjectRecord(error)?.["details"]) ?? {};
    if (step === "discovery_confirm" && httpStatus === 404) {
      return "openclawId.remoteDiscoveryUnsupported";
    }
    return step === "account_session" || step === "discovery_confirm"
      ? "openclawId.remoteDiscoveryRefused"
      : undefined;
  }
  return code !== undefined && Object.hasOwn(REFUSALS, code)
    ? REFUSALS[code as keyof typeof REFUSALS]
    : undefined;
}

/** The upgrade can still be cancelled. */
export function isPreparation({ upgrade }: OpenClawIdStatusResult): boolean {
  return upgrade?.state === "preparing" || upgrade?.state === "confirmed";
}

export function hasInsecureDiscovery({ services }: OpenClawIdStatusResult): boolean {
  const address = services.discoveryUrl;
  return !address || !URL.canParse(address) || new URL(address).protocol !== "https:";
}

/** Why an address that is set up cannot be reached yet, or null when it can. */
export function notReachableYet({ status }: OpenClawIdStatusResult) {
  const { tunnel } = status;
  if (
    status.state === "on" &&
    (!tunnel || (tunnel.state === "running" && tunnel.relayOnline !== false))
  ) {
    return null;
  }
  switch (status.reason) {
    case "held_elsewhere":
      return "openclawId.standbyHeldElsewhere";
    case "stale":
      return "openclawId.standbyStale";
    case "unreachable":
      return "openclawId.standbyUnreachable";
    case "checking":
      return "openclawId.standbyChecking";
    default:
      return "openclawId.remoteNotReady";
  }
}
