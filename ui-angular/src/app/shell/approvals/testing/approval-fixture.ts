import type { ApplicationContext } from "@ui/app/context.ts";
import { parseApprovalRequestedEvent, type ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import {
  createIdentityContext,
  type IdentityContextOptions,
} from "../../../shared/identity/testing/identity-context";

/** Test and gallery support only: an application for the parts that show approvals. */
export function createApprovalContext(options: IdentityContextOptions = {}) {
  const { context, ...rest } = createIdentityContext(options);
  const agentIdentity = { ...context.agentIdentity, entries: () => [] };
  const approvals = Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(context),
      agentIdentity: { value: agentIdentity, enumerable: true },
    },
  ) as ApplicationContext;
  return { context: approvals, ...rest };
}

export function pluginApproval(overrides: Partial<ExecApprovalRequest> = {}): ExecApprovalRequest {
  return {
    id: "approval-1",
    kind: "plugin",
    request: {
      command: "Codex approval",
      agentId: "main",
      sessionKey: "agent:main:session-1",
    },
    pluginTitle: "Codex approval",
    pluginDescription: "Command: pnpm test",
    pluginId: "codex",
    createdAtMs: 1,
    expiresAtMs: Date.now() + 60_000,
    ...overrides,
  };
}

export function execApproval(overrides: Partial<ExecApprovalRequest> = {}): ExecApprovalRequest {
  return {
    id: "approval-1",
    kind: "exec",
    request: { command: "echo hello", ask: "on-request" },
    createdAtMs: Date.now() - 1_000,
    expiresAtMs: Date.now() + 60_000,
    ...overrides,
  };
}

/** A request as the gateway sends it. */
export function receivedApproval(
  kind: "exec" | "plugin",
  request: Record<string, unknown>,
  id = "received",
): ExecApprovalRequest {
  const createdAtMs = Date.now();
  const approval = parseApprovalRequestedEvent(`${kind}.approval.requested`, {
    id,
    request,
    createdAtMs,
    expiresAtMs: createdAtMs + 60_000,
  });
  if (!approval) {
    throw new Error(`The ${kind} approval was not parsed.`);
  }
  return approval;
}
