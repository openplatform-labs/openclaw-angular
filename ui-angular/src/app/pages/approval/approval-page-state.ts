import { computed, DestroyRef, DOCUMENT, effect, inject, signal, untracked } from "@angular/core";
import {
  type ApprovalDecision,
  type ApprovalGetResult,
  type ApprovalResolveResult,
  type ApprovalSnapshot,
  validateApprovalGetResult,
  validateApprovalResolveResult,
} from "@openclaw/gateway-protocol/approval-result-validators";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { loadSystemAgentApprovalEvidence } from "@ui/app/exec-approval.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import type { ResolutionOrigin } from "./approval-texts";

const POLL_INTERVAL_MS = 2_000;
const MIN_POLL_DELAY_MS = 250;

type RequestError = "access" | "connection" | "unavailable";

/** What the request needs to be judged, besides its record. It belongs to one connection. */
const NO_EVIDENCE = {
  pluginReviewEvidence: null,
  systemAgentEvidence: null,
  systemAgentEvidenceUnavailable: false,
} as const;

type ApprovalPageState = {
  readonly approval: ApprovalSnapshot | null;
  /** The complete arguments of a plugin. The record has a shortened version. */
  readonly pluginReviewEvidence: string | null;
  /** The complete change to the system. Without it, the change can only be denied. */
  readonly systemAgentEvidence: string | null;
  readonly systemAgentEvidenceUnavailable: boolean;
  readonly connected: boolean;
  readonly canReview: boolean;
  readonly canGrant: boolean;
  /** What the gateway says about this one request. Without an answer the scopes decide. */
  readonly canDecide: boolean | undefined;
  readonly resolvingDecision: ApprovalDecision | null;
  readonly requestError: RequestError | null;
  readonly resolutionOrigin: ResolutionOrigin;
};

const INITIAL: ApprovalPageState = {
  ...NO_EVIDENCE,
  approval: null,
  connected: false,
  canReview: true,
  canGrant: false,
  canDecide: undefined,
  resolvingDecision: null,
  requestError: null,
  resolutionOrigin: "observed",
};

function isUnavailableError(error: unknown): boolean {
  if (!(error instanceof GatewayRequestError)) {
    return false;
  }
  const reason = isRecord(error.details) ? error.details.reason : undefined;
  return (
    reason === "APPROVAL_NOT_FOUND" ||
    error.gatewayCode === "APPROVAL_NOT_FOUND" ||
    error.gatewayCode === "INVALID_REQUEST"
  );
}

function appliedDecisionMatches(result: ApprovalResolveResult, decision: ApprovalDecision) {
  if (!result.applied) {
    return true;
  }
  return decision === "deny"
    ? result.approval.status === "denied"
    : result.approval.status === "allowed" && result.approval.decision === decision;
}

/** The same change to the system, so that what was loaded for it still describes it. */
function sameSystemAgentProposal(previous: ApprovalSnapshot | null, next: ApprovalSnapshot) {
  return (
    previous?.status === "pending" &&
    next.status === "pending" &&
    previous.id === next.id &&
    previous.presentation.kind === "system-agent" &&
    next.presentation.kind === "system-agent" &&
    previous.presentation.proposalHash === next.presentation.proposalHash
  );
}

export type ApprovalPageOptions = {
  context: Pick<ApplicationContext, "gateway">;
  approvalId: () => string;
  /** The request ended while the page was open, here or elsewhere. */
  onOutcome: () => void;
};

/**
 * One request for approval, read from the gateway until it is over. Another address, connection or
 * permission retires what is under way, so that nothing late can appear or be decided. Call it in
 * an injection context.
 */
export function createApprovalPage({ context, approvalId, onOutcome }: ApprovalPageOptions) {
  const document = inject(DOCUMENT);
  const id = () => untracked(approvalId);
  const state = signal(INITIAL);
  const current = () => untracked(state);
  const patch = (change: Partial<ApprovalPageState>) =>
    state.update((value) => ({ ...value, ...change }));
  /** A read that the person waits for. The poll is none. */
  const loading = signal(true);

  let client: GatewayBrowserClient | null = null;
  let operation = 0;
  let activeLookup:
    { client: GatewayBrowserClient; id: string; generation: number; followUp: boolean } | undefined;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;

  const hasConnection = (value: ApprovalPageState) => value.connected && client !== null;
  const mayDecide = (value: ApprovalPageState) =>
    value.canDecide ??
    (value.canGrant && readGatewayOperatorAccess(context.gateway.snapshot).canGrantApprovals);
  const isCurrent = (source: GatewayBrowserClient, generation: number, requested: string) =>
    hasConnection(current()) && client === source && id() === requested && operation === generation;

  function clearPoll() {
    clearTimeout(pollTimer);
    pollTimer = undefined;
  }

  function schedulePoll() {
    clearPoll();
    const value = current();
    const { approval, resolvingDecision, requestError } = value;
    if (
      !hasConnection(value) ||
      resolvingDecision !== null ||
      requestError === "unavailable" ||
      approval?.status !== "pending" ||
      document.visibilityState !== "visible"
    ) {
      return;
    }
    // Soon after the deadline, the gateway says that the request has expired.
    const untilDeadline = approval.expiresAtMs - Date.now();
    pollTimer = setTimeout(
      () => {
        pollTimer = undefined;
        void load({ background: true });
      },
      Math.max(MIN_POLL_DELAY_MS, Math.min(POLL_INTERVAL_MS, untilDeadline + MIN_POLL_DELAY_MS)),
    );
  }

  function open(requested: string) {
    operation += 1;
    clearPoll();
    patch({
      ...NO_EVIDENCE,
      approval: null,
      canDecide: undefined,
      resolvingDecision: null,
      requestError: requested ? null : "unavailable",
      resolutionOrigin: "observed",
    });
    loading.set(requested !== "");
    if (requested) {
      void load();
    }
  }

  function followGateway(snapshot: ApplicationGatewaySnapshot) {
    const before = current();
    const connected = snapshot.phase === "connected";
    const { canReviewApprovals: canReview, canGrantApprovals: canGrant } =
      readGatewayOperatorAccess(snapshot);
    const clientChanged = snapshot.client !== client;
    const connectionChanged = connected !== before.connected;
    const reviewChanged = canReview !== before.canReview;
    client = snapshot.client;
    patch({ connected, canReview, canGrant });
    if (clientChanged || connectionChanged || reviewChanged || canGrant !== before.canGrant) {
      operation += 1;
      loading.set(false);
      clearPoll();
      patch({ ...NO_EVIDENCE, resolvingDecision: null });
    }
    if (clientChanged || (reviewChanged && !canReview)) {
      patch({ approval: null, canDecide: undefined });
    }
    const { approval } = current();
    if (!id()) {
      loading.set(false);
      patch({ requestError: "unavailable" });
    } else if (!connected || !snapshot.client) {
      loading.set(false);
      patch({ requestError: !approval || approval.status === "pending" ? "connection" : null });
    } else if (clientChanged || connectionChanged || reviewChanged || !approval) {
      if (!approval) {
        patch({ requestError: null });
      }
      void load();
    } else {
      schedulePoll();
    }
  }

  async function load({ background = false } = {}): Promise<void> {
    const source = client;
    const requested = id();
    if (!source || !current().connected || !requested) {
      return;
    }
    if (
      activeLookup?.generation === operation &&
      activeLookup.client === source &&
      activeLookup.id === requested
    ) {
      activeLookup.followUp = true;
      if (!background) {
        loading.set(true);
      }
      return;
    }
    const generation = ++operation;
    const lookup = { client: source, id: requested, generation, followUp: false };
    activeLookup = lookup;
    const stillCurrent = () => isCurrent(source, generation, requested);
    let ended = false;
    clearPoll();
    if (!background) {
      loading.set(true);
    }
    try {
      const { approval: known, pluginReviewEvidence } = current();
      const result = await source.request<ApprovalGetResult>("approval.get", {
        id: requested,
        includeParticipation: true,
        includeReviewEvidence: known?.id !== requested || pluginReviewEvidence === null,
      });
      if (!stillCurrent()) {
        return;
      }
      if (!validateApprovalGetResult(result) || result.approval.id !== requested) {
        patch({ ...NO_EVIDENCE, approval: null, requestError: "unavailable" });
        return;
      }
      ended = accept(result);
      const { status, presentation } = result.approval;
      if (status === "pending" && presentation.kind === "system-agent") {
        const evidence = await loadSystemAgentApprovalEvidence(
          source,
          requested,
          presentation.proposalHash,
        ).catch(() => null);
        if (!stillCurrent()) {
          return;
        }
        patch({ systemAgentEvidence: evidence, systemAgentEvidenceUnavailable: evidence === null });
      }
    } catch (error) {
      if (!stillCurrent()) {
        return;
      }
      const refused = error instanceof GatewayRequestError && error.gatewayCode === "FORBIDDEN";
      if (refused || isUnavailableError(error)) {
        patch({
          ...NO_EVIDENCE,
          approval: null,
          // Someone who could read the request before learns that it is over, not about scopes.
          requestError: refused && !current().approval ? "access" : "unavailable",
        });
      } else {
        patch({ requestError: "connection" });
      }
    } finally {
      if (activeLookup === lookup) {
        activeLookup = undefined;
      }
      if (stillCurrent()) {
        loading.set(false);
        schedulePoll();
      }
    }
    if (lookup.followUp && pollTimer !== undefined) {
      void load({ background: true });
    }
    if (ended && stillCurrent()) {
      onOutcome();
    }
  }

  /** Says whether the request ended while the page showed it as pending. */
  function accept({ approval, canDecide, reviewEvidence }: ApprovalGetResult): boolean {
    const before = current();
    const pending = approval.status === "pending";
    const ended =
      !pending && before.approval?.status === "pending" && before.resolutionOrigin === "observed";
    patch({
      ...(sameSystemAgentProposal(before.approval, approval)
        ? {}
        : { systemAgentEvidence: null, systemAgentEvidenceUnavailable: false }),
      approval,
      canDecide,
      pluginReviewEvidence:
        pending && approval.presentation.kind === "plugin"
          ? (reviewEvidence ??
            (before.approval?.id === approval.id ? before.pluginReviewEvidence : null))
          : null,
      requestError: null,
      resolutionOrigin: pending ? "observed" : ended ? "elsewhere" : before.resolutionOrigin,
    });
    return ended;
  }

  /** The gateway would grant this decision now. */
  function isDecidable(value: ApprovalPageState, decision: ApprovalDecision): boolean {
    const { approval } = value;
    return (
      hasConnection(value) &&
      mayDecide(value) &&
      approval?.status === "pending" &&
      approval.presentation.allowedDecisions.some((allowed) => allowed === decision) &&
      // Nobody grants a change to the system that the page could not show in full.
      (decision === "deny" ||
        approval.presentation.kind !== "system-agent" ||
        value.systemAgentEvidence !== null)
    );
  }

  async function resolve(decision: ApprovalDecision): Promise<void> {
    const value = current();
    const { approval } = value;
    const source = client;
    const requested = id();
    if (
      !source ||
      !approval ||
      approval.id !== requested ||
      value.resolvingDecision !== null ||
      !isDecidable(value, decision)
    ) {
      return;
    }
    const { kind } = approval.presentation;
    const generation = ++operation;
    const stillCurrent = () => isCurrent(source, generation, requested) && mayDecide(current());
    let next: "outcome" | "read-again" | undefined;
    clearPoll();
    loading.set(false);
    patch({ resolvingDecision: decision, requestError: null });
    try {
      const result = await source.request<ApprovalResolveResult>("approval.resolve", {
        id: requested,
        kind,
        decision,
      });
      if (!stillCurrent()) {
        return;
      }
      if (
        !validateApprovalResolveResult(result) ||
        result.approval.id !== requested ||
        result.approval.presentation.kind !== kind ||
        !appliedDecisionMatches(result, decision)
      ) {
        patch({ requestError: "connection" });
        next = "read-again";
      } else {
        patch({
          ...NO_EVIDENCE,
          approval: result.approval,
          resolutionOrigin: result.applied ? "here" : "elsewhere",
        });
        next = "outcome";
      }
    } catch (error) {
      if (stillCurrent()) {
        patch({ requestError: isUnavailableError(error) ? "unavailable" : "connection" });
      }
    } finally {
      if (stillCurrent()) {
        patch({ resolvingDecision: null });
        schedulePoll();
      }
    }
    if (next && stillCurrent()) {
      if (next === "outcome") {
        onOutcome();
      } else {
        await load({ background: true });
      }
    }
  }

  function followVisibility() {
    if (document.visibilityState !== "visible") {
      clearPoll();
      return;
    }
    const value = current();
    if (
      value.approval?.status === "pending" &&
      hasConnection(value) &&
      value.resolvingDecision === null
    ) {
      void load({ background: true });
    }
  }

  effect(() => {
    const requested = approvalId();
    untracked(() => open(requested));
  });
  effect((onCleanup) => {
    const stop = context.gateway.subscribe(followGateway);
    untracked(() => followGateway(context.gateway.snapshot));
    document.addEventListener("visibilitychange", followVisibility);
    onCleanup(() => {
      stop();
      document.removeEventListener("visibilitychange", followVisibility);
    });
  });
  inject(DestroyRef).onDestroy(() => {
    operation += 1;
    client = null;
    clearPoll();
  });

  return {
    state: state.asReadonly(),
    loading: loading.asReadonly(),
    connected: computed(() => hasConnection(state())),
    canDecide: computed(() => mayDecide(state())),
    /** Reads the request again, after an error. */
    retry: (): void => void load(),
    /** Can be pressed now. A decision on its way blocks the others. */
    isAvailable: (decision: ApprovalDecision): boolean =>
      state().resolvingDecision === null &&
      state().requestError === null &&
      isDecidable(state(), decision),
    resolve,
  };
}

export type ApprovalPageOwner = ReturnType<typeof createApprovalPage>;
