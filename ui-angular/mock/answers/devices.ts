import type {
  PairedDevice,
  PendingDevice,
} from "../../generated/repo/src/gateway/device-pairing-list.types.d.ts";
import type { NodeListNode } from "../../generated/repo/src/shared/node-list-types.d.ts";
import {
  type Answers,
  digest,
  type Emit,
  isRecord,
  type Params,
  Refusal,
  strings,
  text,
  type World,
} from "./kit.ts";

type DevicePairingList = { paired: PairedDevice[]; pending: PendingDevice[] };

/** Paired devices and nodes. They start as the original mock lists them. */
export function deviceAnswers({ prepared }: World): Answers {
  // SAFETY: the original mock builds these two answers for the same page.
  let { paired, pending } = structuredClone(prepared["device.pair.list"]) as DevicePairingList;
  const nodeList = prepared["node.list"];
  let nodes: NodeListNode[] =
    isRecord(nodeList) && Array.isArray(nodeList.nodes) ? structuredClone(nodeList.nodes) : [];

  // One node asks for more than it was approved for.
  nodes = nodes.map((entry) =>
    entry.displayName === "Mac mini" && entry.approvalState === "approved"
      ? {
          ...entry,
          approvalState: "pending-reapproval",
          pendingRequestId: "mock-node-request",
          pendingDeclaredCaps: [...(entry.caps ?? []), "screen"],
          pendingDeclaredCommands: [...(entry.commands ?? []), "screen.snapshot"],
        }
      : entry,
  );

  const pendingDevice = (params: Params): PendingDevice => {
    const requestId = text(params, "requestId");
    const found = pending.find((entry) => entry.requestId === requestId);
    if (!found) throw new Refusal("unknown requestId");
    return found;
  };
  const decide = (request: PendingDevice, decision: "approved" | "rejected", emit: Emit) => {
    pending = pending.filter((entry) => entry !== request);
    const { requestId, deviceId } = request;
    emit("device.pair.resolved", { requestId, deviceId, decision, ts: Date.now() });
    return { requestId, deviceId };
  };
  const device = (params: Params): PairedDevice => {
    const deviceId = text(params, "deviceId");
    const found = paired.find((entry) => entry.deviceId === deviceId);
    if (!found) throw new Refusal("unknown deviceId");
    return found;
  };
  const save = (changed: PairedDevice) => {
    paired = paired.map((entry) => (entry.deviceId === changed.deviceId ? changed : entry));
  };
  const node = (params: Params): NodeListNode => {
    const requestId = text(params, "requestId");
    const found = nodes.find((entry) => entry.pendingRequestId === requestId);
    if (!found) throw new Refusal("unknown requestId");
    return found;
  };

  return {
    "device.pair.list": () => ({ paired, pending }) satisfies DevicePairingList,
    "device.pair.approve": (params, emit) => {
      const request = pendingDevice(params);
      const now = Date.now();
      const roles = request.roles ?? (request.role ? [request.role] : []);
      const approved: PairedDevice = {
        deviceId: request.deviceId,
        displayName: request.displayName,
        roles,
        scopes: request.scopes,
        remoteIp: request.remoteIp,
        approvedAtMs: now,
        lastSeenAtMs: now,
        tokens: roles.map((role) => ({ role, scopes: request.scopes, createdAtMs: now })),
      };
      paired = [...paired, approved];
      return { ...decide(request, "approved", emit), device: approved };
    },
    "device.pair.reject": (params, emit) => decide(pendingDevice(params), "rejected", emit),
    "device.pair.remove": (params) => {
      const removed = device(params);
      paired = paired.filter((entry) => entry !== removed);
      nodes = nodes.filter((entry) => entry.nodeId !== removed.deviceId);
      return { deviceId: removed.deviceId };
    },
    "device.pair.rename": (params) => {
      const renamed = { ...device(params), displayName: text(params, "label") };
      save(renamed);
      nodes = nodes.map((entry) =>
        entry.nodeId === renamed.deviceId ? { ...entry, displayName: renamed.displayName } : entry,
      );
      return { deviceId: renamed.deviceId, label: renamed.displayName };
    },
    "device.pair.setupStatus": () => ({}),
    "device.token.rotate": (params) => {
      const changed = device(params);
      const role = text(params, "role");
      const rotatedAtMs = Date.now();
      const known = changed.tokens?.find((token) => token.role === role);
      const scopes = Array.isArray(params.scopes) ? strings(params.scopes) : (known?.scopes ?? []);
      save({
        ...changed,
        tokens: changed.tokens?.map((token) =>
          token.role === role
            ? { ...token, scopes, rotatedAtMs, revokedAtMs: undefined }
            : token,
        ),
      });
      return {
        deviceId: changed.deviceId,
        role,
        scopes,
        rotatedAtMs,
        tokenDelivery: "withheld-cross-device",
      };
    },
    "device.token.revoke": (params) => {
      const changed = device(params);
      const role = text(params, "role");
      const revokedAtMs = Date.now();
      save({
        ...changed,
        tokens: changed.tokens?.map((token) =>
          token.role === role ? { ...token, revokedAtMs } : token,
        ),
      });
      return { deviceId: changed.deviceId, role, revokedAtMs };
    },
    "node.list": () => ({ ts: Date.now(), nodes }),
    "node.pair.approve": (params) => {
      const approved = node(params);
      nodes = nodes.map((entry) =>
        entry === approved
          ? {
              ...approved,
              approvalState: "approved",
              pendingRequestId: undefined,
              caps: approved.pendingDeclaredCaps ?? approved.caps,
              commands: approved.pendingDeclaredCommands ?? approved.commands,
              approvedAtMs: Date.now(),
            }
          : entry,
      );
      return { requestId: params.requestId, node: { nodeId: approved.nodeId } };
    },
    "node.pair.reject": (params) => {
      const rejected = node(params);
      nodes = nodes.map((entry) =>
        entry === rejected
          ? { ...rejected, approvalState: "unapproved", pendingRequestId: undefined }
          : entry,
      );
      return { requestId: params.requestId, nodeId: rejected.nodeId };
    },
    "node.pair.remove": (params) => {
      const nodeId = text(params, "nodeId");
      nodes = nodes.filter((entry) => entry.nodeId !== nodeId);
      return { nodeId };
    },
    "node.update": (params) => ({
      ok: true,
      nodeId: text(params, "nodeId"),
      updateId: digest(text(params, "nodeId")).slice(0, 12),
    }),
  };
}
