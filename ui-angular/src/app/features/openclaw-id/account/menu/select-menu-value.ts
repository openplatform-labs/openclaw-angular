import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { openExternalUrlSafe } from "@ui/lib/open-external-url.ts";
import { usesMembership } from "@ui/lib/openclaw-id/membership.ts";
import { signOutOfRemoteOpenClawId } from "@ui/lib/openclaw-id/remote-sign-out.ts";
import type { OpenClawIdSignedIn, OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { openClawIdUiError, type OpenClawIdErrorContext } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { accessPageHref } from "@ui/pages/access/access-location.ts";
import { showConfirmDialog } from "../../../../core/dialogs/ui-dialogs";
import {
  openClawIdAccount,
  signInWithOpenClawId,
  signOutOfOpenClawId,
} from "../substitutes/account";
import { isTunnelMember, makeReachableBlocker, MENU_VALUE_PREFIX, MenuValue } from "./account-menu";

registerEnglishCatalog(registerOpenClawIdEnglish);

export type OpenClawIdMenuContext = {
  readonly status: OpenClawIdStatusResult | null;
  readonly client: GatewayBrowserClient | null | undefined;
  readonly basePath: string;
  /** Only while this connection may approve devices and reset the remote access. */
  readonly deviceGateway?: ApplicationGateway;
  /** The keys or the link of the Claw are not what they were. */
  readonly onKeysChanged?: () => void;
  readonly onLinkCopied?: () => void;
};

const ERROR_DURATION_MS = 12_000;
const OFFER_DURATION_MS = 30_000;

function showFailure(error: unknown, context: OpenClawIdErrorContext): void {
  showToast({
    severity: "error",
    message: openClawIdUiError(error, context).message,
    durationMs: ERROR_DURATION_MS,
  });
}

function open(action: () => Promise<unknown>, context: OpenClawIdErrorContext = "open"): void {
  action().catch((error: unknown) => showFailure(error, context));
}

function startMakeReachable(
  client: GatewayBrowserClient,
  loaderDomain: string,
  status: OpenClawIdStatusResult,
): void {
  open(async () => {
    const { showMakeReachableDialog } = await retryControlUiImport(
      () => import("../../setup/make-reachable/make-reachable-dialog"),
    );
    return showMakeReachableDialog({
      client,
      loaderDomain,
      signedIn: openClawIdAccount(),
      linkProfile: status.remoteAccessSetup === "personal_admin",
    });
  });
}

/** After a sign-in: the way to the remote access, for a Claw that has none. */
function offerMakeReachable(
  client: GatewayBrowserClient,
  status: OpenClawIdStatusResult,
  account: string,
): void {
  const { loaderDomain } = status.services;
  if (
    status.protocol?.offered === "v2" ||
    status.protocol?.active === "v2" ||
    status.pendingSetup ||
    status.link.linked ||
    !loaderDomain ||
    makeReachableBlocker(status)
  ) {
    showToast({ severity: "success", message: t("openclawId.signedIn", { account }) });
    return;
  }
  showToast({
    severity: "info",
    message: t("openclawId.reachOffer", { account }),
    actionLabel: t("openclawId.makeReachable"),
    onAction: () => startMakeReachable(client, loaderDomain, status),
    durationMs: OFFER_DURATION_MS,
  });
}

function signIn(
  client: GatewayBrowserClient,
  status: OpenClawIdStatusResult,
  basePath: string,
): void {
  if (status.accountSignIn === "device") {
    open(async () => {
      const { showDeviceSignInDialog } = await retryControlUiImport(
        () => import("../device-sign-in/device-sign-in-dialog"),
      );
      return showDeviceSignInDialog({ client, basePath });
    }, "signIn");
  } else if (status.accountSignIn === "popup") {
    // Without a wait before it: the browser only opens the window during the click.
    signInWithOpenClawId({ client, basePath }).then(
      ({ email }) => offerMakeReachable(client, status, email ?? t("openclawId.accountFallback")),
      (error: unknown) => showFailure(error, "signIn"),
    );
  }
}

function signOut(status: OpenClawIdStatusResult): void {
  if (status.channel === "tunnel") {
    open(signOutOfRemoteOpenClawId, "signOut");
    return;
  }
  open(async () => {
    const confirmed = await showConfirmDialog({
      title: t("openclawId.signOut"),
      message: t("openclawId.signOutReachability"),
      confirmLabel: t("openclawId.signOut"),
    });
    if (confirmed) {
      signOutOfOpenClawId();
    }
  }, "signOut");
}

function openDevices(
  value: string,
  status: OpenClawIdStatusResult,
  client: OpenClawIdMenuContext["client"],
  basePath: string,
): void {
  if (value === MenuValue.devices && usesMembership(status.link)) {
    window.location.assign(accessPageHref(basePath));
  } else if (isTunnelMember(status)) {
    const view = value === MenuValue.approveDevice ? "approve" : "devices";
    window.location.assign(`/_loader/?stay=1&view=${view}`);
  } else if (value === MenuValue.devices && client && status.owner && status.link.version !== 2) {
    open(async () => {
      const { showOwnerDevicesDialog } = await retryControlUiImport(
        () => import("../../people/owner-devices-dialog"),
      );
      return showOwnerDevicesDialog({ client });
    });
  }
}

async function copyLink(hostname: string, onCopied?: () => void): Promise<void> {
  const copied = await copyToClipboard(`https://${hostname}`);
  if (copied) {
    onCopied?.();
  }
  showToast({
    severity: copied ? "success" : "error",
    message: t(copied ? "openclawId.remoteLinkCopied" : "openclawId.remoteLinkCopyFailed"),
  });
}

function unlink(
  client: GatewayBrowserClient,
  status: OpenClawIdStatusResult,
  onKeysChanged?: () => void,
): void {
  const { linked, hostname, version, accountUnlinkUrl } = status.link;
  if (status.channel !== "local_operator" || !linked || !hostname) {
    return;
  }
  if (version === 2) {
    // The account confirms it at OpenClaw ID.
    if (accountUnlinkUrl) {
      openExternalUrlSafe(accountUnlinkUrl);
    }
    return;
  }
  open(async () => {
    const { showUnlinkDialog } = await retryControlUiImport(
      () => import("../../people/unlink-dialog"),
    );
    if (await showUnlinkDialog({ client, hostname })) {
      onKeysChanged?.();
    }
  });
}

function moveKeys(
  client: GatewayBrowserClient,
  signedIn: OpenClawIdSignedIn,
  hostname: string,
  onKeysChanged?: () => void,
): void {
  open(async () => {
    const { showMoveKeysDialog } = await retryControlUiImport(
      () => import("../../setup/move-keys/move-keys-dialog"),
    );
    if (await showMoveKeysDialog({ client, signedIn, hostname })) {
      onKeysChanged?.();
    }
  });
}

function publishKeys(
  client: GatewayBrowserClient,
  signedIn: OpenClawIdSignedIn,
  onKeysChanged?: () => void,
): void {
  open(async () => {
    const { publishWithLinkCode } = await retryControlUiImport(
      () => import("@ui/lib/openclaw-id/rebind.ts"),
    );
    const { publication } = await publishWithLinkCode(client, signedIn);
    if (publication?.state === "failed") {
      throw Object.assign(new Error("OpenClaw ID publication failed"), publication);
    }
    onKeysChanged?.();
    showToast({ severity: "success", message: t("openclawId.newKeysPublished") });
  }, "linkCode");
}

/** Does what an entry of `openClawIdMenuEntries` says. Returns whether the value was one of them. */
export function selectOpenClawIdMenuValue(value: string, context: OpenClawIdMenuContext): boolean {
  const { client, status, basePath, deviceGateway: gateway, onKeysChanged } = context;
  if (!value.startsWith(MENU_VALUE_PREFIX) || !status || status.status.state === "off") {
    return false;
  }
  const { hostname } = status.link;
  switch (value) {
    case MenuValue.approveDevice:
    case MenuValue.devices:
      openDevices(value, status, client, basePath);
      return true;
    case MenuValue.copyLink:
      if (status.channel === "local_operator" && hostname) {
        void copyLink(hostname, context.onLinkCopied);
      }
      return true;
    case MenuValue.signOut:
      signOut(status);
      return true;
  }
  if (!client) {
    return true;
  }
  switch (value) {
    case MenuValue.signIn:
      signIn(client, status, basePath);
      break;
    case MenuValue.enroll:
      if (gateway) {
        const revision = gateway.connectionRevision;
        open(async () => {
          const { showEnrollmentDialog } = await retryControlUiImport(
            () => import("../../people/enrollment-dialog"),
          );
          return showEnrollmentDialog({ client, gateway, revision });
        });
      }
      break;
    case MenuValue.reset:
      if (gateway && status.channel === "local_operator") {
        const revision = gateway.connectionRevision;
        open(async () => {
          const { showResetDialog } = await retryControlUiImport(
            () => import("../reset/reset-dialog"),
          );
          if (await showResetDialog({ client, gateway, revision })) {
            onKeysChanged?.();
          }
        });
      }
      break;
    case MenuValue.makeReachable:
      if (status.services.loaderDomain) {
        startMakeReachable(client, status.services.loaderDomain, status);
      }
      break;
    case MenuValue.moveKeys: {
      const signedIn = status.channel === "local_operator" ? openClawIdAccount() : null;
      if (signedIn && hostname) {
        moveKeys(client, signedIn, hostname, onKeysChanged);
      }
      break;
    }
    case MenuValue.unlink:
      unlink(client, status, onKeysChanged);
      break;
    case MenuValue.publishKeys: {
      const signedIn = status.remoteAccessSetup ? openClawIdAccount() : null;
      if (signedIn) {
        publishKeys(client, signedIn, onKeysChanged);
      }
      break;
    }
  }
  return true;
}
