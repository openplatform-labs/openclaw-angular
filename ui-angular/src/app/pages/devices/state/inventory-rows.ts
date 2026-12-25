import { GATEWAY_CLIENT_IDS } from "@openclaw/gateway-protocol/client-info";
import type { EnvironmentSummary, SystemInfoResult } from "@openclaw/gateway-protocol";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import type { NodeListNode } from "@openclaw-src/shared/node-list-types.ts";
import type { PresenceEntry } from "@ui/api/types.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { formatList, formatRelativeTimestamp, formatTimeAgo } from "@ui/lib/format.ts";
import { macFamilyLabel } from "@ui/lib/mac-form-factor.ts";
import type { DeviceTokenSummary, PairedDevice } from "@ui/lib/nodes/index.ts";
import {
  buildDeviceInventory,
  findGatewayPresence,
  listStaleInventoryEntries,
  listUnpairedPresence,
  resolveInventoryRemoval,
  type DeviceInventoryEntry,
} from "@ui/lib/nodes/inventory.ts";
import type { InventoryRemovalRequest } from "@ui/lib/nodes/page-operations.ts";
import { prettifyPlatform } from "@ui/lib/platform-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { cappedList, describeCapabilities, type LabelledText } from "./device-facts";
import type { DeviceRef } from "./devices-dialogs";
import {
  hostPressure,
  hostResources,
  workerCapacity,
  type HostResourceView,
  type WorkerCapacity,
} from "./host-resources";
import { isPendingNode } from "./pending-requests";
import { findSshMachine, sshMachineAddress, type SshMachine } from "./ssh-machines";

registerEnglishCatalog(registerDevicesEnglish);

export type EntryWarning = {
  kind: "version" | "worker" | "background-stop" | "wake" | "approval";
  label: string;
  detail: string | null;
  recovery: { instructions: string; docsUrl: string } | null;
};

export type DeviceTokenRow = {
  role: string;
  label: string;
  /** Revoked, and when it was last issued or used. */
  detail: string[];
  /** The role and its scopes. */
  access: string[];
  revocable: boolean;
};

export type DeviceRow = {
  id: string;
  name: string;
  connected: boolean;
  meta: string[];
  warnings: readonly EntryWarning[];
  pressure: ReturnType<typeof hostPressure>;
  /** Environment to open for its desktop. */
  desktopEnvironmentId: string | null;
  /** The device has a desktop, but streaming is not enabled on it. */
  desktopUnavailable: boolean;
  /** Set for paired devices, whose alias can be changed. */
  alias: DeviceRef | null;
  /** Null for a device managed by OpenClaw ID, which is removed there. */
  removal: InventoryRemovalRequest | null;
  managedByOpenClawId: boolean;
  resources: HostResourceView;
  capacity: WorkerCapacity | null;
  tokens: readonly DeviceTokenRow[];
  /** Null when the tokens already show them. */
  roles: string | null;
  scopes: string | null;
  capabilities: readonly LabelledText[];
  commands: string | null;
  model: string | null;
  versions: string[];
  lastInput: string | null;
  approval: string[];
  remoteIp: string | null;
};

export type SshRow = {
  kind: "ssh";
  id: string;
  name: string;
  /** The saved settings. Null while they are unknown or hidden. */
  machine: SshMachine | null;
  address: string | null;
};

export type InventoryRow =
  | (DeviceRow & {
      kind: "device";
      /** Older pairings of the same device. */
      duplicates: readonly DeviceRow[];
      duplicatesLabel: string | null;
    })
  | SshRow;

export type GatewayRow = {
  name: string;
  meta: string[];
  pressure: ReturnType<typeof hostPressure>;
  desktopEnvironmentId: string | null;
  resources: HostResourceView;
  model: string | null;
  versions: string[];
  lastInput: string | null;
  deviceId: string | null;
};

export type UnpairedRow = { key: string; name: string; meta: string[]; deviceId: string | null };

export type DeviceInventoryView = {
  title: string;
  gateway: GatewayRow | null;
  rows: readonly InventoryRow[];
  /** Connected clients that are not paired. */
  unpaired: readonly UnpairedRow[];
  /** Pairings that can be cleaned up together. */
  stale: InventoryRemovalRequest[];
};

type InventoryInput = {
  paired: readonly PairedDevice[];
  nodes: readonly NodeListNode[];
  presence: readonly PresenceEntry[];
  gatewayVersion: string | null;
  systemInfo: SystemInfoResult | null;
  desktopEnvironments: readonly EnvironmentSummary[] | undefined;
  /** Null hides the SSH settings. */
  savedConfig: Readonly<Record<string, unknown>> | null;
};

export function describeInventory(input: InventoryInput): DeviceInventoryView {
  const presence = [...input.presence];
  const groups = buildDeviceInventory({
    paired: [...input.paired],
    nodes: [...input.nodes],
    presence,
  });
  const gateway = findGatewayPresence(presence);
  return {
    title: t(
      input.nodes.some((node) => node.nodeId.startsWith("ssh:"))
        ? "devices.inventory.withSsh"
        : "devices.inventory.title",
    ),
    gateway: gateway ? gatewayRow(gateway, input) : null,
    rows: groups.map(({ name, primary, duplicates }): InventoryRow => {
      if (primary.id.startsWith("ssh:")) {
        const machine = findSshMachine(input.savedConfig, primary.name) ?? null;
        return {
          kind: "ssh",
          id: primary.id,
          name: primary.name,
          machine,
          address: machine && sshMachineAddress(machine),
        };
      }
      return {
        kind: "device",
        ...deviceRow(primary, input),
        duplicates: duplicates.map((entry) => deviceRow(entry, input)),
        duplicatesLabel:
          duplicates.length > 0
            ? t(
                duplicates.length === 1
                  ? "devices.inventory.olderPairing"
                  : "devices.inventory.olderPairings",
                { count: String(duplicates.length), name },
              )
            : null,
      };
    }),
    unpaired: listUnpairedPresence(presence, groups).map(unpairedRow),
    stale: listStaleInventoryEntries(groups).map(removalRequest),
  };
}

function deviceRow(entry: DeviceInventoryEntry, input: InventoryInput): DeviceRow {
  const { device, node } = entry;
  const connected = node?.connected ?? entry.connected;
  const managed = device?.managedBy === "openclaw-id";
  const tokens = device?.tokens ?? [];
  const tokenRoles = new Set(tokens.map((token) => token.role));
  const tokenScopes = new Set(tokens.flatMap((token) => token.scopes ?? []));
  const desktopEnvironmentId = findDesktop(input.desktopEnvironments, `node:${entry.id}`);
  const lastInputSeconds = connected ? entry.presence?.lastInputSeconds : undefined;
  return {
    id: entry.id,
    name: entry.name,
    connected,
    meta: entryMeta(entry, connected),
    warnings: entryWarnings(entry, input.gatewayVersion),
    pressure: connected ? hostPressure(node?.hostStats) : null,
    desktopEnvironmentId,
    desktopUnavailable:
      input.desktopEnvironments !== undefined &&
      desktopEnvironmentId === null &&
      node?.commands?.includes("desktop.stream") === true,
    alias: device ? { id: entry.id, name: entry.name, operatorLabel: device.operatorLabel } : null,
    removal: managed ? null : removalRequest(entry),
    managedByOpenClawId: managed,
    resources: hostResources(node?.hostStats, connected ? undefined : node?.hostStats?.updatedAtMs),
    capacity: workerCapacity({
      workerSlots: node?.workerSlots,
      capabilities: node?.caps,
      commands: node?.commands,
      unavailable: node?.connected !== true || !isApprovedNode(entry),
    }),
    tokens: tokens.map((token) => tokenRow(token, !managed)),
    roles: entry.roles.some((role) => !tokenRoles.has(role)) ? formatList(entry.roles) : null,
    scopes: entry.scopes.some((scope) => !tokenScopes.has(scope)) ? formatList(entry.scopes) : null,
    capabilities: describeCapabilities(node?.caps),
    commands: cappedList(node?.commands),
    model: entry.modelIdentifier || null,
    versions: versionParts(
      entry.version,
      node?.workerBundle?.status === "installed" ? node.workerBundle.version : undefined,
    ),
    lastInput: inputRecency(lastInputSeconds),
    approval: [
      ...(entry.approvedAtMs ? [formatRelativeTimestamp(entry.approvedAtMs)] : []),
      ...(entry.autoApproved ? [t("devices.inventory.autoPaired")] : []),
    ],
    remoteIp: entry.remoteIp ?? null,
  };
}

function gatewayRow(entry: PresenceEntry, input: InventoryInput): GatewayRow {
  const { systemInfo } = input;
  const name = entry.host ?? t("devices.execApprovals.gateway");
  return {
    name,
    meta: [
      t("devices.inventory.gateway"),
      ...identityParts(entry, name),
      ...(systemInfo
        ? [
            t("devices.inventory.uptime", {
              time: formatDurationCompact(systemInfo.uptimeMs) ?? "",
            }),
          ]
        : []),
    ],
    pressure: hostPressure(systemInfo),
    desktopEnvironmentId: findDesktop(input.desktopEnvironments, "gateway"),
    resources: hostResources(systemInfo),
    model: entry.modelIdentifier || null,
    versions: versionParts(entry.version),
    lastInput: inputRecency(entry.lastInputSeconds),
    deviceId: entry.deviceId || null,
  };
}

function unpairedRow(entry: PresenceEntry, index: number): UnpairedRow {
  const family = entry.modelIdentifier ? macFamilyLabel(entry.modelIdentifier) : undefined;
  return {
    key: entry.instanceId ?? entry.deviceId ?? entry.host ?? String(index),
    name: entry.host ?? entry.mode ?? t("devices.inventory.unknownClient"),
    meta: [
      ...(entry.platform ? [prettifyPlatform(entry.platform, entry.deviceFamily)] : []),
      ...(family ? [family] : []),
      ...(entry.modelIdentifier ? [entry.modelIdentifier] : []),
      ...(entry.version ? [entry.version] : []),
      ...(entry.lastInputSeconds == null
        ? []
        : [
            t("devices.inventory.inputAgo", {
              time: formatTimeAgo(entry.lastInputSeconds * 1000, { suffix: false }),
            }),
          ]),
      ...(Array.isArray(entry.roles) ? entry.roles.filter(Boolean) : []),
    ],
    deviceId: entry.deviceId || null,
  };
}

function removalRequest(entry: DeviceInventoryEntry): InventoryRemovalRequest {
  return { id: entry.id, name: entry.name, ...resolveInventoryRemoval(entry) };
}

function findDesktop(
  environments: readonly EnvironmentSummary[] | undefined,
  id: string,
): string | null {
  return environments?.find((entry) => entry.id === id && entry.desktop === true)?.id ?? null;
}

function tokenRow(token: DeviceTokenSummary, revocable: boolean): DeviceTokenRow {
  return {
    role: token.role,
    label: t(
      token.role === "node"
        ? "devices.inventory.deviceToken"
        : token.role === "operator"
          ? "devices.inventory.accessToken"
          : "devices.inventory.token",
    ),
    detail: [
      token.revokedAtMs ? t("devices.inventory.revoked") : "",
      formatRelativeTimestamp(token.rotatedAtMs ?? token.createdAtMs ?? token.lastUsedAtMs ?? null),
    ].filter(Boolean),
    access: [token.role, formatList(token.scopes ?? [])],
    revocable: revocable && !token.revokedAtMs,
  };
}

function versionParts(version: string | null | undefined, workerVersion?: string): string[] {
  return [
    ...(version ? [version] : []),
    ...(workerVersion ? [t("devices.inventory.workerVersion", { version: workerVersion })] : []),
  ];
}

const inputRecency = (seconds: number | null | undefined) =>
  seconds == null ? null : formatTimeAgo(seconds * 1000);

function identityParts(
  entry: Pick<PresenceEntry, "platform" | "deviceFamily" | "modelIdentifier">,
  name: string,
): string[] {
  const family = entry.modelIdentifier ? macFamilyLabel(entry.modelIdentifier) : undefined;
  return [
    ...(entry.platform ? [prettifyPlatform(entry.platform, entry.deviceFamily)] : []),
    ...(family && family !== name ? [family] : []),
  ];
}

function entryMeta(entry: DeviceInventoryEntry, connected: boolean): string[] {
  const parts = identityParts(entry, entry.name);
  if (!connected && entry.lastSeenAtMs) {
    parts.push(t("devices.inventory.seen", { time: formatRelativeTimestamp(entry.lastSeenAtMs) }));
  } else if (!connected && entry.approvedAtMs) {
    parts.push(
      t("devices.inventory.approved", { time: formatRelativeTimestamp(entry.approvedAtMs) }),
    );
  }
  return parts;
}

function isApprovedNode({ node }: DeviceInventoryEntry): boolean {
  return (
    node?.paired === true && (node.approvalState === undefined || node.approvalState === "approved")
  );
}

function entryWarnings(entry: DeviceInventoryEntry, gatewayVersion: string | null): EntryWarning[] {
  const { node } = entry;
  const approved = isApprovedNode(entry);
  const nodeVersion = nodeCoreVersion(node);
  const warnings: EntryWarning[] = [];
  if (approved && nodeVersion && gatewayVersion && nodeVersion !== gatewayVersion) {
    warnings.push({
      kind: "version",
      label: t("devices.inventory.versionDrift"),
      detail: t("devices.inventory.versionDriftTitle", { nodeVersion, gatewayVersion }),
      recovery: null,
    });
  }
  if (node?.workerBundle?.status === "missing") {
    warnings.push({
      kind: "worker",
      label: t("devices.inventory.workerMissing"),
      detail: t("devices.inventory.workerMissingTitle"),
      recovery: null,
    });
  }
  if (node?.connected && node.workerHost?.requesterProcessStop === false) {
    warnings.push({
      kind: "background-stop",
      label: t("devices.inventory.backgroundStopUnavailable"),
      detail: t("devices.inventory.backgroundStopUnavailableTitle"),
      recovery: backgroundStopRecovery(node.clientId),
    });
  }
  if (approved && node?.connected === false && isWindows(entry.platform)) {
    warnings.push({
      kind: "wake",
      label: t("devices.inventory.manualWake"),
      detail: t("devices.inventory.manualWakeTitle"),
      recovery: null,
    });
  }
  if (isPendingNode(node)) {
    warnings.push({
      kind: "approval",
      label: t("devices.inventory.approvalNeeded"),
      detail: null,
      recovery: null,
    });
  }
  return warnings;
}

function isWindows(platform: string | undefined): boolean {
  const name = normalizeOptionalString(platform)?.toLowerCase();
  return name === "win32" || name === "windows" || name?.startsWith("windows ") === true;
}

/** Undefined when the node reports only the version of its app, which may differ. */
function nodeCoreVersion(node: NodeListNode | undefined): string | undefined {
  const coreVersion = normalizeOptionalString(node?.coreVersion);
  if (coreVersion || normalizeOptionalString(node?.uiVersion)) {
    return coreVersion;
  }
  const platform = normalizeOptionalString(node?.platform)?.toLowerCase();
  return platform && ["darwin", "linux", "win32", "windows"].includes(platform)
    ? normalizeOptionalString(node?.version)
    : undefined;
}

function backgroundStopRecovery(clientId: string | undefined) {
  switch (clientId) {
    case GATEWAY_CLIENT_IDS.NODE_HOST:
      return {
        instructions: t("devices.inventory.backgroundStopUpdateCli"),
        docsUrl:
          "https://docs.openclaw.ai/install/updating/automatic-updates#update-a-node-by-hand",
      };
    case GATEWAY_CLIENT_IDS.MACOS_APP:
      return {
        instructions: t("devices.inventory.backgroundStopUpdateMac"),
        docsUrl: "https://docs.openclaw.ai/platforms/macos#updates",
      };
    default:
      return {
        instructions: t("devices.inventory.backgroundStopUpdateOther"),
        docsUrl: "https://docs.openclaw.ai/install/updating",
      };
  }
}
