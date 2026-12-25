import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { usesMembership } from "@ui/lib/openclaw-id/membership.ts";
import type { OpenClawIdPublication, OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { clawNameFromHostname } from "@ui/components/openclaw-id/claw-name.ts";
import type { MenuEntry, MenuItem } from "../../../../shared/floating/menu-types";
import type { IconName } from "../../../../shared/ui/icons";
import { sidebarMenuAction } from "../../../../shell/sidebar/menus/sidebar-dropdown";
import { openClawIdAccount } from "../substitutes/account";
import { ArrowDetail, LinkedRow, SIGN_OUT_ICON, SignInRow, StatusRow } from "./menu-rows";

registerEnglishCatalog(registerOpenClawIdEnglish);

/** What the OpenClaw ID adds to the identity menu. Port of openclaw-id/account-menu.tsx. */

export const MENU_VALUE_PREFIX = "openclaw-id:";
/** The ids of the entries, which `selectOpenClawIdMenuValue` answers. */
export const MenuValue = {
  signIn: `${MENU_VALUE_PREFIX}sign-in`,
  makeReachable: `${MENU_VALUE_PREFIX}make-reachable`,
  approveDevice: `${MENU_VALUE_PREFIX}approve-device`,
  enroll: `${MENU_VALUE_PREFIX}enroll`,
  devices: `${MENU_VALUE_PREFIX}devices`,
  signOut: `${MENU_VALUE_PREFIX}sign-out`,
  copyLink: `${MENU_VALUE_PREFIX}copy-link`,
  moveKeys: `${MENU_VALUE_PREFIX}move-keys`,
  publishKeys: `${MENU_VALUE_PREFIX}publish-keys`,
  reset: `${MENU_VALUE_PREFIX}reset`,
  unlink: `${MENU_VALUE_PREFIX}unlink`,
  remoteSetup: `${MENU_VALUE_PREFIX}remote-setup`,
} as const;

const CARD = "sidebar-openclaw-id__card";

export type OpenClawIdIdentityLabel = { readonly name: string; readonly detail: string };

/** Who the person is to the Claw, instead of their profile on this Gateway. */
export function openClawIdMenuIdentity(
  status: OpenClawIdStatusResult,
): OpenClawIdIdentityLabel | null {
  const identity = status.connection;
  if (status.channel === "tunnel") {
    if (identity?.kind === "member") {
      const role =
        identity.role === "operator"
          ? t("openclawId.roleOperator")
          : identity.role === "viewer"
            ? t("openclawId.roleViewer")
            : identity.role;
      return {
        name: identity.email || t("openclawId.accountFallback"),
        detail: t("openclawId.memberRoleOnClaw", {
          role,
          claw: status.link.hostname
            ? clawNameFromHostname(status.link.hostname)
            : t("openclawId.thisClaw"),
        }),
      };
    }
    if (identity?.kind !== "owner") {
      return { name: t("openclawId.accountFallback"), detail: t("openclawId.encryptedConnection") };
    }
    const { accountEmail: email, accountName: name } = identity;
    return {
      name: name || email || t("openclawId.accountFallback"),
      detail: email ? `${email} · ${t("openclawId.ownerRole")}` : t("openclawId.ownerRole"),
    };
  }
  const account = openClawIdAccount();
  if (status.accountSignIn === "device") {
    return (
      account && {
        name: account.name || account.email || t("openclawId.accountFallback"),
        detail: account.email
          ? `${account.email} · ${t("openclawId.menuTitle")}`
          : t("openclawId.menuTitle"),
      }
    );
  }
  if (account) {
    const unlinkedV2 = status.protocol?.active === null && status.protocol.offered === "v2";
    const local = identity?.kind === "local" ? identity : null;
    const email = unlinkedV2 ? account.email : local?.accountEmail;
    const name = unlinkedV2 ? account.name : local?.accountName;
    return {
      name: name || email || t("openclawId.accountFallback"),
      detail: email ? `${email} · ${t("openclawId.localOperator")}` : t("openclawId.localOperator"),
    };
  }
  return { name: t("openclawId.localOperator"), detail: t("openclawId.thisComputer") };
}

function statusRow(
  id: string,
  inputs: {
    label: string;
    icon: IconName;
    detail?: string | null;
    online?: boolean;
    attention?: boolean;
  },
): MenuEntry {
  return { kind: "content", id: `openclaw-id-${id}`, content: { component: StatusRow, inputs } };
}

const card = (id: string, items: readonly MenuEntry[], framed = true): MenuEntry => ({
  kind: "group",
  id: `openclaw-id-${id}`,
  class: framed ? CARD : undefined,
  items,
});

/** Why this connection cannot turn on the remote access. */
export function makeReachableBlocker(status: OpenClawIdStatusResult): string | undefined {
  if (!status.remoteAccessSetup) {
    return t(
      status.accountSignIn === "device"
        ? "openclawId.makeReachableAdminOnly"
        : "openclawId.makeReachableLocalOnly",
    );
  }
  return status.services.loaderDomain ? undefined : t("openclawId.needsLoaderDomain");
}

const SETUP_SETTINGS: Readonly<Record<string, string>> = {
  issuerUrl: "openclawId.settingIssuerUrl",
  discoveryUrl: "openclawId.settingDiscoveryUrl",
  loaderDomain: "openclawId.settingLoaderDomain",
  relayUrl: "openclawId.settingRelayUrl",
};

function missingSettings(status: OpenClawIdStatusResult): string {
  const names = (status.status.missing ?? []).flatMap((key) => SETUP_SETTINGS[key] ?? []);
  return names.length > 0
    ? t("openclawId.needsSettings", { settings: names.map((name) => t(name)).join(", ") })
    : t("openclawId.needsLoaderDomain");
}

function remoteSetupBlocker(status: OpenClawIdStatusResult): string | undefined {
  if (status.status.state === "unconfigured") {
    return missingSettings(status);
  }
  const failure = status.status.state === "failed" ? status.status.reason : undefined;
  return failure ?? makeReachableBlocker(status);
}

function remoteSetupEntries(status: OpenClawIdStatusResult): MenuEntry[] {
  const offered =
    status.protocol?.active === null &&
    status.protocol.offered === "v2" &&
    !status.link.linked &&
    !status.pendingSetup;
  const blocker = offered ? remoteSetupBlocker(status) : undefined;
  return blocker
    ? [
        statusRow("remote-setup", {
          label: t("openclawId.remoteSetup"),
          icon: "radio",
          detail: blocker,
        }),
      ]
    : [];
}

function keyAttentionEntries(
  status: OpenClawIdStatusResult,
  publication: OpenClawIdPublication | null | undefined,
): MenuEntry[] {
  const warning = (id: string, label: string, detail: string) =>
    statusRow(id, {
      label: t(`openclawId.${label}`),
      icon: "alertTriangle",
      detail: t(`openclawId.${detail}`),
      attention: true,
    });
  if (status.status.state === "keys_refused") {
    const label = status.status.reason === "key_mismatch" ? "keysMismatch" : "keysMissing";
    return [warning("keys-refused", label, "keysRefusedDetail")];
  }
  switch (publication?.state === "failed" ? publication.code : undefined) {
    case "binding_superseded":
      return [warning("binding-superseded", "bindingSuperseded", "bindingSupersededDetail")];
    case "needs_link_code":
      return [
        warning("needs-link-code", "needsLinkCode", "needsLinkCodeDetail"),
        sidebarMenuAction(MenuValue.publishKeys, t("openclawId.publishNewKeys"), "radio"),
      ];
    default:
      return [];
  }
}

const STANDBY_LABELS: Readonly<Record<string, string>> = {
  held_elsewhere: "standbyHeldElsewhere",
  stale: "standbyStale",
  unreachable: "standbyUnreachable",
};

function standbyRow(status: OpenClawIdStatusResult): MenuEntry | null {
  if (status.status.state !== "standby" || (status.link.version === 2 && !status.link.linked)) {
    return null;
  }
  const { reason } = status.status;
  const problem =
    reason && Object.hasOwn(STANDBY_LABELS, reason) ? STANDBY_LABELS[reason] : undefined;
  const label = problem ?? "standbyChecking";
  return statusRow("standby", {
    label: t(`openclawId.${label}`),
    icon: problem ? "alertTriangle" : "radio",
    detail: t(`openclawId.${label}Detail`, {
      hostname: status.status.hostname ?? status.link.hostname ?? t("openclawId.thisClaw"),
    }),
    attention: problem !== undefined,
  });
}

function unlinkEntries(status: OpenClawIdStatusResult): MenuEntry[] {
  if (status.link.version === 2 && !status.link.accountUnlinkUrl) {
    return [];
  }
  const gatewayKeyRefused =
    status.status.state === "keys_refused" && status.status.key !== "endpoint";
  return status.channel === "local_operator" && status.link.linked && !gatewayKeyRefused
    ? [sidebarMenuAction(MenuValue.unlink, t("openclawId.unlinkFromOpenClawId"), "circleX")]
    : [];
}

export function isTunnelMember(status: OpenClawIdStatusResult): boolean {
  return status.channel === "tunnel" && status.connection?.kind === "member" && !status.owner;
}

function signInEntry(status: OpenClawIdStatusResult): MenuItem {
  const blocker = !status.accountSignIn
    ? t("openclawId.signInLocalOnly")
    : !status.services.clientId
      ? t("openclawId.signInUnconfigured")
      : undefined;
  return {
    id: MenuValue.signIn,
    label: t("openclawId.signIn"),
    class: `${CARD} sidebar-openclaw-id__status sidebar-openclaw-id__sign-in`,
    disabled: Boolean(blocker),
    attributes: { "aria-description": blocker },
    content: { component: SignInRow, inputs: { blocker } },
  };
}

function connectionDetail({ connection }: OpenClawIdStatusResult): string | null {
  if (connection?.kind === "owner") {
    return t("openclawId.thisDevice", {
      label: connection.deviceLabel || t("openclawId.unnamedDevice"),
    });
  }
  return connection?.kind === "member" && connection.invitedBy
    ? t("openclawId.invitedBy", {
        owner:
          connection.invitedBy.name ||
          connection.invitedBy.email ||
          t("openclawId.accountFallback"),
      })
    : null;
}

/** The address of a linked Claw. On the computer that runs it, the row copies the link. */
function linkedEntries(
  status: OpenClawIdStatusResult,
  hostname: string,
  copied: () => boolean,
): MenuEntry[] {
  const local = status.channel === "local_operator";
  const online = status.status.tunnel?.relayOnline === true;
  if (status.status.state === "keys_refused") {
    return local
      ? [sidebarMenuAction(MenuValue.copyLink, t("openclawId.copyRemoteLink"), "link")]
      : [];
  }
  if (!local) {
    return [
      statusRow("reachable", {
        label: t("openclawId.remoteAccessOn"),
        icon: "radio",
        detail: hostname,
        online,
      }),
    ];
  }
  return [
    {
      id: MenuValue.copyLink,
      label: t("openclawId.copyRemoteLink"),
      closeOnSelect: false,
      class: `${CARD} sidebar-openclaw-id__linked`,
      attributes: {
        "aria-description": hostname,
        "data-copied": copied() ? "true" : undefined,
      },
      content: { component: LinkedRow, inputs: { hostname, online } },
    },
  ];
}

function makeReachableEntry(status: OpenClawIdStatusResult): MenuItem {
  const blocker = makeReachableBlocker(status);
  return sidebarMenuAction(MenuValue.makeReachable, t("openclawId.makeReachable"), "radio", {
    disabled: Boolean(blocker),
    // Its title says why.
    focusableWhenDisabled: true,
    title: blocker,
    details: { component: ArrowDetail },
  });
}

/** The state of the remote access and what this connection may do about it. */
export function openClawIdMenuEntries(
  status: OpenClawIdStatusResult | null,
  publication?: OpenClawIdPublication | null,
  copied: () => boolean = () => false,
  canManageDevices = false,
): MenuEntry[] {
  if (!status || status.status.state === "off") {
    return [];
  }
  const local = status.channel === "local_operator";
  const reset =
    canManageDevices && local
      ? [sidebarMenuAction(MenuValue.reset, t("openclawId.resetRemoteAccess"), "key")]
      : [];
  const enrollment =
    canManageDevices && status.channel
      ? [sidebarMenuAction(MenuValue.enroll, t("openclawId.approveAnotherDevice"), "plus")]
      : [];
  const devices = sidebarMenuAction(MenuValue.devices, t("openclawId.yourDevices"), "monitor");
  const membershipDevices =
    usesMembership(status.link) &&
    (isTunnelMember(status) ||
      (status.channel === "tunnel" && status.owner) ||
      (local && canManageDevices))
      ? [devices]
      : [];
  const standby = local ? standbyRow(status) : null;
  if (status.channel !== "tunnel" && !openClawIdAccount()) {
    const setup = remoteSetupEntries(status);
    const entries: MenuEntry[] = setup.length > 0 ? [card("setup", setup)] : [];
    if (setup.length > 0 && !status.accountSignIn) {
      return entries;
    }
    return [
      ...entries,
      ...(standby ? [card("standby", [standby])] : []),
      signInEntry(status),
      ...enrollment,
      ...membershipDevices,
      ...reset,
      ...unlinkEntries(status),
    ];
  }
  if (reset.length > 0 && !status.link.linked && !standby) {
    return [...enrollment, ...reset];
  }
  const details: MenuEntry[] = [];
  if (standby) {
    details.push(standby);
  } else if (status.channel === "tunnel") {
    details.push(
      statusRow("encrypted", {
        label: t("openclawId.encryptedConnection"),
        icon: "lock",
        detail: connectionDetail(status),
      }),
    );
  } else if (status.link.linked && status.link.hostname && openClawIdAccount()) {
    details.push(...linkedEntries(status, status.link.hostname, copied));
  } else if (
    status.protocol?.offered !== "v2" &&
    status.protocol?.active !== "v2" &&
    !status.pendingSetup
  ) {
    details.push(makeReachableEntry(status));
  } else {
    details.push(...remoteSetupEntries(status));
  }
  // The row that copies the link is a card itself.
  const ownCard =
    local &&
    status.link.linked &&
    status.status.state !== "keys_refused" &&
    status.status.state !== "standby";
  const entries = [card("card", details, !ownCard), ...enrollment];
  if (reset.length > 0 || status.link.version === 2) {
    entries.push(...reset, ...unlinkEntries(status));
  } else if (local && status.link.linked && openClawIdAccount()) {
    entries.push(
      ...keyAttentionEntries(status, publication),
      sidebarMenuAction(MenuValue.moveKeys, t("openclawId.moveToNewKeys"), "key"),
      ...unlinkEntries(status),
    );
  } else if (
    status.remoteAccessSetup === "personal_admin" &&
    status.link.linked &&
    openClawIdAccount()
  ) {
    entries.push(...keyAttentionEntries(status, publication ?? status.publication));
  }
  if (usesMembership(status.link)) {
    entries.push(...membershipDevices);
  } else if (isTunnelMember(status)) {
    entries.push(
      sidebarMenuAction(MenuValue.approveDevice, t("openclawId.approveNewDevice"), "plus"),
      devices,
    );
  } else if (
    status.owner &&
    status.link.version !== 2 &&
    status.link.linked &&
    (status.channel === "tunnel" || openClawIdAccount())
  ) {
    entries.push(devices);
  }
  return entries;
}

/** The entry at the end of the menu that signs out, where there is something to sign out of. */
export function openClawIdSignOutEntries(status: OpenClawIdStatusResult | null): MenuEntry[] {
  if (!status || status.status.state === "off") {
    return [];
  }
  const available =
    status.channel === "tunnel"
      ? Boolean(navigator.serviceWorker?.controller)
      : Boolean(status.accountSignIn && openClawIdAccount());
  return available
    ? [
        sidebarMenuAction(MenuValue.signOut, t("openclawId.signOut"), undefined, {
          icon: SIGN_OUT_ICON,
        }),
      ]
    : [];
}
