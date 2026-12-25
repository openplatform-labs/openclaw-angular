import { inject, Injectable, signal } from "@angular/core";
import { ErrorCodes, isGatewayProtocolResponseError } from "@openclaw/gateway-client/browser";
import type {
  ExecApprovalGrantsListResult,
  ExecApprovalStandingGrant,
  TerminalApprovalSnapshot,
} from "@openclaw/gateway-protocol";
import { validateApprovalHistoryResult } from "@openclaw/gateway-protocol/approval-result-validators";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { parseApprovalResolvedEvent } from "@ui/app/exec-approval.ts";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  createGatewayPage,
  type GatewayConnectionScope,
  type GatewayPageChange,
} from "../../../core/adapters/gateway-page";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { ToastService } from "../../../core/toasts/toast.service";

const PAGE_SIZE = 50;

/** "reset" reads the newest page and the grants again, "more" appends the next page. */
export type HistoryLoad = "reset" | "more";
export type HistoryFailure = { readonly kind: HistoryLoad; readonly message: string };

/** Standing grants, and the approvals that were decided in the last 30 days. */
@Injectable()
export class ApprovalsPageStore {
  readonly #toasts = inject(ToastService);

  readonly #access = signal(true);
  readonly #items = signal<readonly TerminalApprovalSnapshot[] | null>(null);
  readonly #nextCursor = signal<string | null>(null);
  readonly #loading = signal<HistoryLoad | null>(null);
  readonly #failure = signal<HistoryFailure | null>(null);
  readonly #grants = signal<readonly ExecApprovalStandingGrant[]>([]);
  readonly #grantsLoaded = signal(false);
  readonly #grantsFailure = signal<string | null>(null);
  readonly #revocations = signal<ReadonlyMap<string, string | null>>(new Map());

  #hasLoaded = false;
  /** An approval was decided while a page was loading. */
  #refreshPending = false;
  #grantsGeneration = 0;

  readonly #page = createGatewayPage({ onSnapshot: (change) => this.#follow(change) });

  readonly connected = this.#page.connected;
  /** The account may review approvals. While disconnected, what was last known. */
  readonly access = this.#access.asReadonly();
  /** Null until the first page has arrived. */
  readonly items = this.#items.asReadonly();
  readonly nextCursor = this.#nextCursor.asReadonly();
  readonly loading = this.#loading.asReadonly();
  readonly failure = this.#failure.asReadonly();
  readonly grants = this.#grants.asReadonly();
  readonly grantsLoaded = this.#grantsLoaded.asReadonly();
  readonly grantsFailure = this.#grantsFailure.asReadonly();
  /** By id of the grant: null while it is being revoked, otherwise why that failed. */
  readonly revocations = this.#revocations.asReadonly();

  constructor() {
    inject(GatewayService).onEvent("*", ({ event, payload }) => {
      if (!this.#access() || !parseApprovalResolvedEvent(event, payload)) return;
      this.#refreshPending = true;
      if (this.#loading() === null) void this.reload();
    });
  }

  reload(): Promise<void> {
    return this.#load("reset");
  }

  loadMore(): Promise<void> {
    return this.#load("more");
  }

  async revoke(grantId: string): Promise<void> {
    const scope = this.#page.capture();
    if (!scope || !this.#access() || this.#revocations().get(grantId) === null) return;
    this.#setRevocation(grantId, null);
    try {
      await scope.client.request("exec.approval.grants.revoke", { grantId });
      if (!this.#page.isCurrent(scope)) return;
      // A list that was requested before this one still has the grant.
      this.#grantsGeneration += 1;
      const revokedAtMs = Date.now();
      this.#grants.update((grants) =>
        grants.map((grant) => (grant.grantId === grantId ? { ...grant, revokedAtMs } : grant)),
      );
      this.#setRevocation(grantId);
    } catch (error) {
      if (!this.#page.isCurrent(scope)) return;
      const message = formatUiError(error);
      if (neverStarted(error)) {
        this.#setRevocation(grantId);
        this.#toasts.show({ severity: "error", message });
      } else {
        this.#setRevocation(grantId, message);
      }
    }
  }

  #follow({ snapshot, initial, identityChanged, connectionChanged }: GatewayPageChange): void {
    const connected = snapshot.phase === "connected";
    const access = connected
      ? readGatewayOperatorAccess(snapshot).canReviewApprovals
      : this.#access();
    const accessChanged = access !== this.#access();
    this.#access.set(access);
    if (initial || identityChanged || accessChanged) {
      // What was requested with the previous rights must not arrive any more.
      if (accessChanged) this.#page.invalidate();
      this.#stopRequests();
      this.#clear();
    } else if (connectionChanged) {
      this.#stopRequests();
      if (connected) this.#hasLoaded = false;
    }
    if (connected && !this.#hasLoaded && this.#loading() !== "reset") void this.reload();
  }

  #stopRequests(): void {
    this.#loading.set(null);
    this.#refreshPending = false;
    this.#revocations.set(new Map());
  }

  #clear(): void {
    this.#hasLoaded = false;
    this.#items.set(null);
    this.#nextCursor.set(null);
    this.#failure.set(null);
    this.#grants.set([]);
    this.#grantsLoaded.set(false);
    this.#grantsFailure.set(null);
  }

  async #load(kind: HistoryLoad): Promise<void> {
    const scope = this.#page.capture();
    const cursor = kind === "more" ? this.#nextCursor() : null;
    if (!scope || !this.#access() || this.#loading() !== null || (kind === "more" && !cursor)) {
      return;
    }
    this.#loading.set(kind);
    this.#failure.set(null);
    if (kind === "reset") {
      this.#refreshPending = false;
      void this.#loadGrants(scope);
    }
    let failure: string | null = null;
    try {
      const result = await scope.client.request("approval.history", {
        ...(cursor ? { cursor } : {}),
        limit: PAGE_SIZE,
      });
      if (!validateApprovalHistoryResult(result)) {
        throw new Error(t("approvalHistory.invalidResponse"));
      }
      if (this.#page.isCurrent(scope)) {
        const known = kind === "more" ? (this.#items() ?? []) : [];
        this.#items.set([...known, ...result.items]);
        this.#nextCursor.set(result.nextCursor ?? null);
      }
    } catch (error) {
      failure = formatUiError(error);
    }
    if (!this.#page.isCurrent(scope)) return;
    if (failure !== null) this.#failure.set({ kind, message: failure });
    this.#hasLoaded = true;
    this.#loading.set(null);
    if (this.#refreshPending) void this.reload();
  }

  async #loadGrants(scope: GatewayConnectionScope): Promise<void> {
    const generation = (this.#grantsGeneration += 1);
    const current = () => this.#page.isCurrent(scope) && this.#grantsGeneration === generation;
    try {
      const { grants } = await scope.client.request<ExecApprovalGrantsListResult>(
        "exec.approval.grants.list",
        {},
      );
      if (!current()) return;
      this.#grants.set(grants);
      this.#grantsLoaded.set(true);
      this.#grantsFailure.set(null);
    } catch (error) {
      if (current()) this.#grantsFailure.set(formatUiError(error));
    }
  }

  #setRevocation(grantId: string, state?: string | null): void {
    this.#revocations.update((known) => {
      const next = new Map(known);
      if (state === undefined) next.delete(grantId);
      else next.set(grantId, state);
      return next;
    });
  }
}

/** The gateway said that it did not begin with the request, so the grant is as it was. */
function neverStarted(error: unknown): boolean {
  return (
    isGatewayProtocolResponseError(error) &&
    error.gatewayCode === ErrorCodes.UNAVAILABLE &&
    error.retryable &&
    isRecord(error.details) &&
    error.details["reason"] === "request-start-timeout"
  );
}
