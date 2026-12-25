import { computed, DestroyRef, inject, Injectable, signal, untracked } from "@angular/core";
import type {
  WorktreeRecord,
  WorktreesBranchesResult,
  WorktreesGcResult,
  WorktreesListResult,
  WorktreesRemoveResult,
  WorktreesSessionOwnersResult,
} from "@openclaw/gateway-protocol/schema/worktrees";
import { WORKTREE_SESSION_OWNER_BATCH_SIZE } from "@openclaw/gateway-protocol/worktree-session-owner-limit";
import { sleepWithAbort } from "@openclaw/retry";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { requestCheckoutSnapshot } from "@ui/lib/checkout-snapshot.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { createPageRequest } from "@ui/lib/page-request.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import {
  resolveSessionNavigationAgentId,
  resolveSessionPreferredFace,
  sessionNavigationTarget,
} from "@ui/lib/sessions/route-navigation.ts";
import {
  isUiGlobalSessionKey,
  normalizeAgentId,
  normalizeDefaultMainSessionAliasForUi,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import { createManagedWorktree } from "@ui/lib/worktrees/create-worktree.ts";
import { cleanupReason } from "@ui/pages/worktrees/worktrees-model.ts";
import {
  createGatewayPage,
  type GatewayConnectionScope,
} from "../../../core/adapters/gateway-page";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { storeSignal } from "../../../core/state/store-signal";
import { ToastService } from "../../../core/toasts/toast.service";
import { createReferenceChoice } from "./reference-choice";
import {
  worktreeGroups,
  worktreeRepositories,
  worktreeRepositoryLabels,
} from "./worktree-presentation";

type OwnerSession = Omit<
  WorktreesSessionOwnersResult["sessions"][number],
  "requestedKey" | "agentId"
> & { agentId?: string };

export type WorktreeOperation = "row" | "create" | "gc";

registerEnglishCatalog(registerSessionOrganizationEnglish);

/** Provide on the worktrees page component. */
@Injectable()
export class WorktreesState {
  readonly #runtime = inject(APPLICATION_RUNTIME);
  readonly #gateway = inject(APPLICATION_GATEWAY);
  readonly #dialogs = inject(DialogService);
  readonly #toasts = inject(ToastService);
  readonly #navigation = inject(NavigationService);
  readonly #destroyRef = inject(DestroyRef);

  readonly #agents = storeSignal(this.#runtime.agents, () => this.#runtime.agents.state);
  readonly #agentSelection = storeSignal(
    this.#runtime.agentSelection,
    () => this.#runtime.agentSelection.state,
  );

  readonly #records = signal<readonly WorktreeRecord[]>([]);
  readonly #ownerSessions = signal<ReadonlyMap<string, OwnerSession>>(new Map());
  readonly #listLoaded = signal(false);
  readonly #listFailed = signal(false);
  readonly #listPending = signal(false);
  readonly #error = signal<string | null>(null);
  readonly #operation = signal<WorktreeOperation | null>(null);
  /** Covers the confirmation that precedes an operation. */
  readonly #presented = signal<WorktreeOperation | null>(null);
  readonly #createOpen = signal(false);
  readonly #createRepoRoot = signal("");
  readonly #createName = signal("");
  readonly #createBaseRef = signal("");
  readonly #createBranches = signal<readonly string[]>([]);
  readonly #branchesPending = signal(false);

  readonly #page = createGatewayPage({
    onIdentityChange: () => {
      this.#records.set([]);
      this.#listLoaded.set(false);
      this.#setError(null);
    },
    invalidateRequests: () => this.#invalidateRequests(),
    ensureInitialData: () => void this.load(),
    onSnapshot: () => {
      if (!this.canAdmin()) {
        this.#createOpen.set(false);
      }
    },
  });
  readonly #access = computed(() =>
    readGatewayOperatorAccess(this.#page.snapshot() ?? this.#gateway.snapshot),
  );

  readonly connected = this.#page.connected;
  readonly canAdmin = computed(() => this.#access().canAdmin);
  readonly records = this.#records.asReadonly();
  /**
   * What the list area shows. Loaded rows stay in place during refreshes, reconnects and failed
   * refreshes; only another gateway or account clears them.
   */
  readonly phase = computed<"loading" | "failed" | "ready">(() =>
    this.#listLoaded() ? "ready" : this.#error() !== null ? "failed" : "loading",
  );
  readonly refreshing = computed(() => this.#listLoaded() && this.#listPending());
  /** The last list or operation failure. */
  readonly error = this.#error.asReadonly();
  /** Offer Retry beside `error`: it came from refreshing rows that are still shown. */
  readonly canRetryList = computed(() => this.#listLoaded() && this.#listFailed());
  readonly operation = computed(() => this.#presented() ?? this.#operation());
  readonly loading = computed(() => this.#operation() === "gc" || this.#listPending());
  readonly busy = computed(() => this.operation() !== null || this.loading());
  /** For delete, restore, retry cleanup and clean now. */
  readonly actionsDisabled = computed(() => !this.connected() || !this.canAdmin() || this.busy());

  readonly groups = computed(() => worktreeGroups(this.#records()));
  readonly repositories = computed(() => worktreeRepositories(this.#records()));
  readonly repositoryLabels = computed(() => worktreeRepositoryLabels(this.repositories()));

  readonly createOpen = this.#createOpen.asReadonly();
  readonly createRepoRoot = this.#createRepoRoot.asReadonly();
  readonly createName = this.#createName.asReadonly();
  readonly createBaseRef = this.#createBaseRef.asReadonly();
  readonly createBranches = this.#createBranches.asReadonly();
  readonly createBranchesRefreshing = this.#branchesPending.asReadonly();
  /** The draft stays editable offline. */
  readonly draftDisabled = computed(() => this.operation() === "create");
  readonly canToggleCreate = computed(() => this.canAdmin() && !this.draftDisabled());
  readonly canCreate = computed(
    () => !this.actionsDisabled() && this.#createRepoRoot().trim() !== "",
  );
  readonly repositoryChoice = createReferenceChoice({
    value: this.#createRepoRoot,
    options: this.repositories,
    emptyLabel: () => t("worktrees.chooseRepository"),
    customLabel: () => t("worktrees.customRepository"),
    scope: this.#page.epoch,
    onInput: (value) => this.#setCreateRepository(value),
    onCommit: () => void this.#loadCreateBranches(),
  });
  readonly baseRefChoice = createReferenceChoice({
    value: this.#createBaseRef,
    options: computed(() => this.#createBranches().map((value) => ({ value, label: value }))),
    emptyLabel: () => t("worktrees.baseBranchPlaceholder"),
    customLabel: () => t("worktrees.customRef"),
    scope: this.#createRepoRoot,
    onInput: (value) => this.#createBaseRef.set(value),
  });

  readonly #listRequest = createPageRequest(() => this.#syncPending(), {
    task: (scope: GatewayConnectionScope, { signal: abort }) =>
      scope.client.request<WorktreesListResult>("worktrees.list", {}, { signal: abort }),
    onComplete: (result) => {
      this.#records.set(result.worktrees.toSorted((a, b) => b.lastActiveAt - a.lastActiveAt));
      this.#listLoaded.set(true);
    },
    onError: (error) => {
      this.#setError(formatUiError(error));
      this.#listFailed.set(true);
    },
  });
  readonly #ownersRequest = createPageRequest(() => {}, {
    task: async (
      {
        scope,
        keys,
        sessions,
      }: { scope: GatewayConnectionScope; keys: string[]; sessions: Map<string, OwnerSession> },
      { signal: abort },
    ) => {
      for (let i = 0; i < keys.length; i += WORKTREE_SESSION_OWNER_BATCH_SIZE) {
        abort.throwIfAborted();
        let result: WorktreesSessionOwnersResult;
        try {
          result = await scope.client.request<WorktreesSessionOwnersResult>(
            "worktrees.sessionOwners",
            { keys: keys.slice(i, i + WORKTREE_SESSION_OWNER_BATCH_SIZE) },
            { signal: abort },
          );
        } catch {
          abort.throwIfAborted();
          break;
        }
        for (const session of result.sessions) {
          sessions.set(normalizeDefaultMainSessionAliasForUi(session.requestedKey), session);
        }
      }
      return sessions;
    },
    onComplete: (sessions) => this.#ownerSessions.set(sessions),
    // Owner names are decoration: the row keeps its generic session link.
    onError: () => {},
  });
  readonly #branchesRequest = createPageRequest(() => this.#syncPending(), {
    task: ({ repoRoot }: { repoRoot: string }, { signal: abort }) =>
      requestCheckoutSnapshot<WorktreesBranchesResult>(
        this.#gateway,
        "worktrees.branches",
        { repoRoot },
        {
          signal: abort,
          onSnapshot: (result) =>
            this.#createBranches.set(result.branches.map((branch) => branch.name)),
        },
      ),
    onComplete: () => {},
    // Without suggestions a reference can still be typed.
    onError: () => {},
  });

  /** Reads the list. Does nothing while a read or an operation is running. */
  load(): Promise<void> {
    return this.#load(false);
  }

  /** Opens the confirmation that fits the record, then deletes it or retries its cleanup. */
  remove(record: WorktreeRecord): Promise<boolean> {
    return this.#present("row", () => this.#remove(record));
  }

  /**
   * Like every row action, resolves to whether the connection it started on is still current, so
   * the view knows if focus may return to the row.
   */
  restore(record: WorktreeRecord): Promise<boolean> {
    return this.#present("row", (scope) =>
      this.#runOperation("row", scope, () =>
        scope.client.request("worktrees.restore", { id: record.id }),
      ),
    );
  }

  gc(): Promise<boolean> {
    return this.#present("gc", (scope) =>
      this.#runOperation("gc", scope, () => this.#collectGarbage(scope)),
    );
  }

  create(): Promise<boolean> {
    if (!this.canCreate()) {
      return Promise.resolve(false);
    }
    return this.#present("create", (scope) =>
      this.#runOperation("create", scope, async () => {
        await createManagedWorktree(scope.client, {
          repoRoot: this.#createRepoRoot(),
          name: this.#createName(),
          baseRef: this.#createBaseRef(),
        });
        if (this.#page.isCurrent(scope)) {
          this.#createOpen.set(false);
          this.#createName.set("");
        }
      }),
    );
  }

  toggleCreate(): void {
    if (!this.canToggleCreate()) {
      return;
    }
    this.#createOpen.update((open) => !open);
    if (this.#createOpen() && !this.#createRepoRoot()) {
      const agents = this.#runtime.agents.state.agentsList;
      const defaultAgent = agents?.agents.find((agent) => agent.id === agents.defaultId);
      this.#createRepoRoot.set(defaultAgent?.workspace ?? "");
      void this.#loadCreateBranches();
    }
  }

  setCreateName(name: string): void {
    this.#createName.set(name);
  }

  /** The link to the session that owns a worktree, or null for other owners. */
  ownerLink(record: WorktreeRecord) {
    if (record.ownerKind !== "session" || !record.ownerId) {
      return null;
    }
    const sessionKey = record.ownerId;
    const row = this.#ownerSessions().get(normalizeDefaultMainSessionAliasForUi(sessionKey));
    const face = resolveSessionPreferredFace(row);
    const target = sessionNavigationTarget({
      basePath: this.#navigation.basePath,
      face,
      fallbackAgentId: row?.agentId ?? this.#fallbackAgentId(),
      mainKey: this.#mainKey(),
      sessionKey,
      row,
      preferenceDerivedFace: true,
    });
    const named =
      row && [row.label, row.displayName].some((name) => name?.trim() && name.trim() !== row.key);
    const title = named ? resolveSessionDisplayName(row.key, row) : null;
    return {
      href: target.href,
      title,
      label: title ?? t("worktrees.ownerSession"),
      open: () => this.#navigation.navigate(face, target.options),
    };
  }

  async copy(text: string): Promise<void> {
    const copied = await copyToClipboard(text);
    this.#toasts.show({
      severity: copied ? "success" : "error",
      message: t(copied ? "common.copied" : "common.copyFailed"),
    });
  }

  readonly #fallbackAgentId = computed(() => {
    this.#agents();
    this.#agentSelection();
    this.#page.snapshot();
    return this.#resolveFallbackAgentId();
  });
  readonly #mainKey = computed(() =>
    resolveUiConfiguredMainKey({
      agentsList: this.#agents().agentsList,
      hello: (this.#page.snapshot() ?? this.#gateway.snapshot).hello,
    }),
  );

  #resolveFallbackAgentId(): string {
    return resolveSessionNavigationAgentId({
      agents: this.#runtime.agents,
      agentSelection: this.#runtime.agentSelection,
      gateway: this.#gateway,
    });
  }

  #setError(error: string | null): void {
    this.#error.set(error);
    this.#listFailed.set(false);
  }

  #syncPending(): void {
    this.#listPending.set(this.#listRequest.pending);
    this.#branchesPending.set(this.#branchesRequest.pending);
  }

  #invalidateRequests(): void {
    this.#listRequest.cancel();
    this.#ownersRequest.cancel();
    this.#branchesRequest.cancel();
    this.#syncPending();
    this.#ownerSessions.set(new Map());
    this.#listFailed.set(false);
    this.#operation.set(null);
    this.#presented.set(null);
  }

  async #load(preserveError: boolean): Promise<void> {
    const scope = this.#page.capture();
    if (!scope || untracked(() => this.#operation() !== null || this.#listPending())) {
      return;
    }
    this.#listFailed.set(false);
    if (!preserveError) {
      this.#error.set(null);
    }
    this.#ownersRequest.cancel();
    const running = this.#listRequest.run(scope);
    const read = this.#listRequest.read;
    await running;
    // A replaced read resolves to null too, but only after its connection was retired.
    if (this.#page.isCurrent(scope) && (await read) === null) {
      this.#loadOwnerSessions(scope);
    }
  }

  #loadOwnerSessions(scope: GatewayConnectionScope): void {
    const keys = new Map<string, string>();
    for (const record of this.#records()) {
      if (record.ownerKind === "session" && record.ownerId) {
        keys.set(normalizeDefaultMainSessionAliasForUi(record.ownerId), record.ownerId);
      }
    }
    if (keys.size === 0) {
      this.#ownerSessions.set(new Map());
      return;
    }
    const roster = this.#runtime.sessions.state;
    const fallbackAgentId = this.#resolveFallbackAgentId();
    const sessions = new Map<string, OwnerSession>();
    for (const row of roster.result?.sessions ?? []) {
      const key = normalizeDefaultMainSessionAliasForUi(row.key);
      if (
        keys.has(key) &&
        (!isUiGlobalSessionKey(key) ||
          (roster.agentId &&
            normalizeAgentId(roster.agentId) === normalizeAgentId(fallbackAgentId)))
      ) {
        keys.delete(key);
        sessions.set(key, row);
      }
    }
    // Names from the last lookup stay until this one settles.
    const shown = new Map(sessions);
    for (const key of keys.keys()) {
      const previous = this.#ownerSessions().get(key);
      if (previous) {
        shown.set(key, previous);
      }
    }
    this.#ownerSessions.set(shown);
    if (keys.size > 0) {
      void this.#ownersRequest.run({ scope, keys: [...keys.values()], sessions });
    }
  }

  async #present(
    operation: WorktreeOperation,
    task: (scope: GatewayConnectionScope) => Promise<void>,
  ): Promise<boolean> {
    const scope = this.#page.capture();
    if (!scope || this.actionsDisabled()) {
      return false;
    }
    this.#presented.set(operation);
    try {
      await task(scope);
    } catch (error) {
      if (this.#page.isCurrent(scope)) {
        this.#setError(formatUiError(error));
      }
    }
    const current = this.#page.isCurrent(scope);
    if (current) {
      this.#presented.set(null);
    }
    return current;
  }

  async #runOperation(
    operation: WorktreeOperation,
    scope: GatewayConnectionScope,
    action: () => Promise<unknown>,
  ): Promise<void> {
    this.#operation.set(operation);
    this.#setError(null);
    try {
      await action();
    } catch (error) {
      if (this.#page.isCurrent(scope)) {
        this.#setError(formatUiError(error));
      }
    } finally {
      if (this.#page.isCurrent(scope)) {
        this.#operation.set(null);
        await this.#load(true);
      }
    }
  }

  #confirm(title: string, message: string, record: WorktreeRecord, confirmLabel: string) {
    return this.#dialogs.confirm({
      title,
      message,
      details: record.path,
      confirmLabel,
      danger: true,
      destroyRef: this.#destroyRef,
    });
  }

  #confirmRetry(record: WorktreeRecord, reason: string): Promise<boolean> {
    return this.#confirm(
      t("worktrees.retryCleanup"),
      t("worktrees.confirmRetryCleanup", { reason: cleanupReason(reason) }),
      record,
      t("common.retry"),
    );
  }

  async #remove(record: WorktreeRecord): Promise<void> {
    const scope = this.#page.capture();
    if (!scope) {
      return;
    }
    const preserved = record.cleanup?.state === "preserved" ? record.cleanup : undefined;
    const confirmed = preserved
      ? await this.#confirmRetry(record, preserved.reason)
      : await this.#confirm(
          t("worktrees.confirmDeleteCheckout"),
          t("worktrees.confirmDeleteBody"),
          record,
          t("common.delete"),
        );
    if (
      !confirmed ||
      !this.#page.isCurrent(scope) ||
      !this.canAdmin() ||
      this.loading() ||
      this.#operation() !== null
    ) {
      return;
    }
    await this.#runOperation("row", scope, async () => {
      const result = await scope.client.request<WorktreesRemoveResult>("worktrees.remove", {
        id: record.id,
        ...(preserved ? { retryPreserved: true } : {}),
      });
      if (!this.#page.isCurrent(scope) || result.removed) {
        return;
      }
      const retryPreserved = Boolean(result.preserved);
      const reason = result.preserved?.reason ?? result.snapshotError ?? "";
      if (preserved) {
        this.#setError(reason || null);
        return;
      }
      const retry = retryPreserved
        ? await this.#confirmRetry(record, reason)
        : await this.#confirm(
            t("worktrees.confirmForceDeleteTitle"),
            t("worktrees.confirmForceDelete", { error: reason }),
            record,
            t("common.delete"),
          );
      if (!this.#page.isCurrent(scope) || !this.canAdmin()) {
        return;
      }
      if (!retry) {
        this.#setError(reason || null);
        return;
      }
      const retried = await scope.client.request<WorktreesRemoveResult>("worktrees.remove", {
        id: record.id,
        ...(retryPreserved ? { retryPreserved: true } : { force: true }),
      });
      if (this.#page.isCurrent(scope)) {
        this.#setError(retried.preserved?.reason ?? retried.snapshotError ?? null);
      }
    });
  }

  async #collectGarbage(scope: GatewayConnectionScope): Promise<void> {
    let result = await scope.client.request<WorktreesGcResult>("worktrees.gc", {});
    const { jobId } = result;
    while (
      this.#page.isCurrent(scope) &&
      (result.state === "queued" || result.state === "running")
    ) {
      if (!jobId) {
        throw new Error(t("sessionsView.deletePreservedReasons.cleanup-failed"));
      }
      await sleepWithAbort(1_000);
      if (!this.#page.isCurrent(scope)) {
        return;
      }
      result = await scope.client.request<WorktreesGcResult>("worktrees.gc", { jobId });
    }
    if (
      this.#page.isCurrent(scope) &&
      (result.state === "failed" || result.outcome === "partial")
    ) {
      throw new Error(
        result.error ||
          result.issues?.map((issue) => issue.reason).join("; ") ||
          t("sessionsView.deletePreservedReasons.cleanup-failed"),
      );
    }
  }

  #setCreateRepository(repoRoot: string): void {
    if (repoRoot.trim() !== this.#createRepoRoot().trim()) {
      this.#branchesRequest.cancel();
      this.#syncPending();
      this.#createBaseRef.set("");
      this.#createBranches.set([]);
    }
    this.#createRepoRoot.set(repoRoot);
  }

  async #loadCreateBranches(): Promise<void> {
    this.#branchesRequest.cancel();
    this.#syncPending();
    const repoRoot = this.#createRepoRoot().trim();
    if (!this.#page.capture() || !repoRoot || !this.#access().canWrite) {
      this.#createBranches.set([]);
      return;
    }
    await this.#branchesRequest.run({ repoRoot });
  }
}
