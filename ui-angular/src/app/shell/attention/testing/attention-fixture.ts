import type { ApplicationContext } from "@ui/app/context.ts";
import type { MentionsCapability } from "@ui/app/mentions.ts";
import type { SidebarAttentionItem } from "@ui/components/sidebar-attention-entries.ts";
import type { IdentityContextOptions } from "../../../shared/identity/testing/identity-context";
import { createApprovalContext } from "../../approvals/testing/approval-fixture";

type Overrides = { -readonly [Key in keyof ApplicationContext]?: ApplicationContext[Key] };

/** Test and gallery support only: an application for the parts of the inbox. */
export function createAttentionContext(
  overrides: Overrides = {},
  options: IdentityContextOptions = {},
): ApplicationContext {
  const { context } = createApprovalContext(options);
  const silent = { subscribe: () => () => undefined };
  const store = {
    ...silent,
    entries: [],
    hasFailedAutomation: false,
    dismiss: () => undefined,
    refreshOpenClawId: () => undefined,
  };
  const parts = {
    ...context,
    sessions: { ...context.sessions, ...silent, state: { result: null } },
    overlays: {
      ...silent,
      snapshot: { approvalQueue: [], approvalErrors: new Map(), approvalCanGrant: true },
    },
    sidebarAttention: store,
    settingsAgentSelection: context.agentSelection,
    ...overrides,
  };
  // SAFETY: the inbox reads only the members above.
  return parts as unknown as ApplicationContext;
}

type MentionsState = MentionsCapability["snapshot"];

/** Test and gallery support only: mentions that a test sets itself. */
export function createMentions(initial: Partial<MentionsState> = {}) {
  let snapshot: MentionsState = {
    phase: "ready",
    items: [],
    dismissing: [],
    error: null,
    ...initial,
  };
  const listeners = new Set<() => void>();
  const dismissed: (readonly string[])[] = [];
  let refreshes = 0;
  const capability: MentionsCapability = {
    get snapshot() {
      return snapshot;
    },
    refresh: async () => void (refreshes += 1),
    dismiss: async (ids) => void dismissed.push(ids),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose: () => undefined,
  };
  return {
    capability,
    dismissed,
    refreshes: () => refreshes,
    publish(patch: Partial<MentionsState>): void {
      snapshot = { ...snapshot, ...patch };
      listeners.forEach((listener) => listener());
    },
  };
}

export const AUTH_WARNING: SidebarAttentionItem = {
  type: "attention",
  category: "system",
  dismissal: { kind: "modelAuthExpired", signature: "expired-profile" },
  requiresAction: true,
  severity: "warning",
  kind: "modelAuthExpired",
  icon: "plug",
  label: "Auth expired",
  detail: "Reconnect the provider.",
  action: { kind: "navigate", routeId: "config" },
  signature: "expired-profile",
};
