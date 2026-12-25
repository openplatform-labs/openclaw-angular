import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import {
  resolvePendingDeviceApprovalState,
  type DevicePairingAccessSummary,
  type PendingDeviceApprovalKind,
} from "@openclaw-src/shared/device-pairing-access.ts";
import type { NodeListNode } from "@openclaw-src/shared/node-list-types.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { formatList, formatRelativeTimestamp } from "@ui/lib/format.ts";
import type { PairedDevice, PendingDevice } from "@ui/lib/nodes/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  cappedList,
  describeCapabilities,
  grantedPermissions,
  type LabelledText,
} from "./device-facts";

registerEnglishCatalog(registerDevicesEnglish);

const APPROVAL_LABELS: Record<PendingDeviceApprovalKind, string> = {
  "scope-upgrade": "devices.inventory.scopeUpgrade",
  "role-upgrade": "devices.inventory.roleUpgrade",
  "re-approval": "devices.inventory.reapproval",
  "new-pairing": "devices.inventory.newPairing",
};

export type PendingRequestRow = {
  kind: "device" | "node";
  requestId: string;
  /** Device or node id. */
  id: string;
  name: string;
  note: string[];
  /** Roles and scopes, a line each. Devices only. */
  requestedAccess: string[] | null;
  approvedAccess: string[] | null;
  capabilities: readonly LabelledText[];
  commands: string | null;
  permissions: string | null;
  /** A decision for this request is running. */
  deciding: boolean;
};

export function listPendingRequests(input: {
  devicesList: { pending: readonly PendingDevice[]; paired: readonly PairedDevice[] } | null;
  nodes: readonly NodeListNode[];
  decidingRequestIds: ReadonlySet<string>;
}): PendingRequestRow[] {
  const { decidingRequestIds: deciding } = input;
  const paired = new Map(
    (input.devicesList?.paired ?? []).flatMap((device) => {
      const id = normalizeOptionalString(device.deviceId);
      return id ? [[id, device] as const] : [];
    }),
  );
  return [
    ...(input.devicesList?.pending ?? []).map((request) =>
      deviceRow(request, matchPairedDevice(paired, request), deciding.has(request.requestId)),
    ),
    ...input.nodes.flatMap((node) =>
      isPendingNode(node) && node.pendingRequestId
        ? [nodeRow(node, node.pendingRequestId, deciding.has(node.pendingRequestId))]
        : [],
    ),
  ];
}

export function isPendingNode(node: NodeListNode | undefined): boolean {
  return node?.approvalState === "pending-approval" || node?.approvalState === "pending-reapproval";
}

function deviceRow(
  request: PendingDevice,
  match: ReturnType<typeof matchPairedDevice>,
  deciding: boolean,
): PendingRequestRow {
  const approval = resolvePendingDeviceApprovalState(request, match?.paired);
  return {
    kind: "device",
    requestId: request.requestId,
    id: request.deviceId,
    name: normalizeOptionalString(request.displayName) ?? match?.alias ?? request.deviceId,
    note: [
      t(APPROVAL_LABELS[approval.kind]),
      t("devices.inventory.requestedAt", {
        time: request.ts === undefined ? t("common.na") : formatRelativeTimestamp(request.ts),
      }),
      ...(request.isRepair ? [t("devices.inventory.repair")] : []),
      ...(request.remoteIp ? [request.remoteIp] : []),
    ],
    requestedAccess: accessLines(approval.requested) ?? [t("devices.inventory.none")],
    approvedAccess: accessLines(approval.approved),
    capabilities: [],
    commands: null,
    permissions: null,
    deciding,
  };
}

function nodeRow(node: NodeListNode, requestId: string, deciding: boolean): PendingRequestRow {
  return {
    kind: "node",
    requestId,
    id: node.nodeId,
    name: normalizeOptionalString(node.displayName) || node.nodeId,
    note: [
      t(
        node.approvalState === "pending-reapproval"
          ? "devices.inventory.reapproval"
          : "devices.inventory.newPairing",
      ),
      ...(node.remoteIp ? [node.remoteIp] : []),
    ],
    requestedAccess: null,
    approvedAccess: null,
    capabilities: describeCapabilities(node.pendingDeclaredCaps),
    commands: cappedList(node.pendingDeclaredCommands),
    permissions: grantedPermissions(node.pendingDeclaredPermissions),
    deciding,
  };
}

/**
 * The paired record of a returning device. A request with another key is a new device, and the
 * operator's alias is shown only when both keys are known to match.
 */
function matchPairedDevice(
  pairedById: ReadonlyMap<string, PairedDevice>,
  request: Pick<PendingDevice, "deviceId" | "publicKey">,
): { paired: PairedDevice; alias: string | undefined } | undefined {
  const paired = pairedById.get(normalizeOptionalString(request.deviceId) ?? "");
  if (!paired) {
    return undefined;
  }
  const requestKey = normalizeOptionalString(request.publicKey);
  const pairedKey = normalizeOptionalString(paired.publicKey);
  if (requestKey && pairedKey && requestKey !== pairedKey) {
    return undefined;
  }
  return {
    paired,
    alias: requestKey && pairedKey ? normalizeOptionalString(paired.operatorLabel) : undefined,
  };
}

function accessLines(access: DevicePairingAccessSummary | null): string[] | null {
  return access
    ? [
        t("devices.inventory.accessRoles", { roles: formatList(access.roles) }),
        t("devices.inventory.accessScopes", { scopes: formatList(access.scopes) }),
      ]
    : null;
}
