import { computed, DestroyRef, inject, Injectable, linkedSignal, signal } from "@angular/core";
import type {
  MemoryMigrationProviderPlan,
  MigrationsMemoryApplyResult,
  MigrationsMemoryPlanResult,
} from "@openclaw/gateway-protocol";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { registerMemoryImportEnglish } from "@ui/i18n/locales/en-memory-import.ts";
import { listSelectableAgents } from "@ui/lib/agents/display.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { createPageRequest } from "@ui/lib/page-request.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { memoryImportDestination } from "@ui/pages/memory-import/destination.ts";
import type {
  MemoryImportClient,
  MemoryImportState,
} from "@ui/pages/memory-import/memory-import-state.ts";
import type {
  SessionBackfillGatewayResult,
  SessionBackfillProgress,
  SessionBackfillRollbackResult,
} from "@ui/pages/memory-import/view-types.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { collectionKey } from "./memory-items";
import { showBackfillCursorError, showMemoryWriteError } from "./memory-write-error";

registerEnglishCatalog(registerMemoryImportEnglish);

const BACKFILL_BATCH_DAYS = 14;
const NO_DATES = { from: "", to: "" } as const;

type PendingImport = NonNullable<MemoryImportState["pendingImport"]>;
type BackfillOperation = NonNullable<MemoryImportState["backfillBusy"]>;
type PlanScope = {
  readonly client: MemoryImportClient;
  readonly agentId: string;
  readonly overwrite: boolean;
  /** Who is signed in. It changes with the account, also on the same connection. */
  readonly scopeKey: number;
};

export type MemoryPlanView =
  | { readonly kind: "pending" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "ready"; readonly providers: readonly MemoryMigrationProviderPlan[] };

/**
 * Copies the memory of other assistants, and excerpts of past sessions, into the workspace of an
 * agent. Provide it on the page: it follows the agent of the address, or the selected one.
 */
@Injectable()
export class MemoryImportStore {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #destination = memoryImportDestination(this.#context);
  readonly #gateway = storeSignal(this.#context.gateway, () => this.#context.gateway.snapshot);
  readonly #roster = storeSignal(this.#context.agents, () => this.#context.agents.state);
  readonly #selection = storeSignal(this.#context.agentSelection, () => null);
  readonly #route = storeSignal(this.#context.router, () => null);

  readonly replaceExisting = signal(false);
  /** The files to copy, for each provider. */
  readonly selected = signal<Readonly<Record<string, readonly string[]>>>({});
  /** The provider whose files are being copied. */
  readonly importing = signal<string | null>(null);
  readonly results = signal<Readonly<Record<string, MigrationsMemoryApplyResult>>>({});
  readonly dates = signal<Readonly<Record<"from" | "to", string>>>(NO_DATES);
  readonly backfillBusy = signal<BackfillOperation | null>(null);
  readonly previewError = signal<string | null>(null);
  readonly progress = signal<SessionBackfillProgress | null>(null);
  readonly rollbackResult = signal<SessionBackfillRollbackResult | null>(null);

  readonly #pendingImport = signal<PendingImport | null>(null);
  readonly #rollbackTarget = signal<MemoryImportState["backfillRollbackTarget"]>(null);
  readonly #preview = signal<SessionBackfillGatewayResult | null>(null);
  readonly #planValue = signal<(PlanScope & { plan: MigrationsMemoryPlanResult }) | null>(null);
  readonly #planError = signal<string | null>(null);
  readonly #planPending = signal(false);
  /** Keeps the page while the connection is away. */
  readonly #authorized = signal(false);
  readonly #scopeKey = signal(gatewayPresentationScope(this.#context.gateway).key);

  readonly #excluded = new Map<string, Set<string>>();
  /** Replaced when the page shows something else. A write that began before then says nothing. */
  #presentation = {};
  #importEpoch = 0;
  #backfillEpoch = 0;
  #previousTarget:
    | readonly [MemoryImportClient | null, boolean, boolean, string | null, boolean, number]
    | undefined;
  readonly #planRequest = createPageRequest(
    () => {
      this.#planPending.set(this.#planRequest.pending);
    },
    {
      task: async (scope: PlanScope, options) => ({
        ...scope,
        plan: await scope.client.request<MigrationsMemoryPlanResult>(
          "migrations.memory.plan",
          { agentId: scope.agentId, overwrite: scope.overwrite },
          options,
        ),
      }),
      onComplete: (value) => this.#acceptPlan(value),
      onError: (error) =>
        this.#planError.set(formatUiError(error, t("memoryImport.errorDetailsUnavailable"))),
    },
  );

  readonly connected = computed(() => this.#gateway().phase === "connected");
  readonly canAdmin = computed(() => {
    this.#gateway();
    return this.#readCanAdmin();
  });
  /** Why there is nothing to do here without admin access. */
  readonly blockedMessage = computed(() => {
    const auth = this.#gateway().hello?.auth ?? null;
    return t(
      auth && !hasOperatorAdminAccess(auth)
        ? "memoryImport.adminRequired"
        : "memoryImport.disconnected",
    );
  });
  readonly roster = computed(() => this.#roster().agentsList?.agents ?? []);
  readonly agents = computed(() => listSelectableAgents(this.roster()));
  readonly agentId = computed(() => {
    this.#roster();
    this.#selection();
    this.#route();
    return this.#destination.read();
  });
  readonly scopeKey = this.#scopeKey.asReadonly();
  readonly #plan = computed(() => {
    this.#gateway();
    this.agentId();
    return this.#readPlan();
  });
  readonly loading = computed(() => this.#planPending() || this.#roster().agentsLoading);
  readonly planView = computed((): MemoryPlanView => {
    const plan = this.#plan();
    if (plan) {
      return { kind: "ready", providers: plan.providers };
    }
    if (this.loading()) {
      return { kind: "pending" };
    }
    const message = this.#planError();
    return message !== null ? { kind: "failed", message } : { kind: "ready", providers: [] };
  });
  /** What failed while the last plan is still on the page. */
  readonly error = computed(
    () =>
      (this.agentId() ? null : this.#roster().agentsError) ??
      (this.#plan() ? this.#planError() : null),
  );

  readonly backfillAvailable = computed(
    () =>
      isGatewayMethodAdvertised(this.#gateway(), "memory.sessionBackfill.preview.markdown") !==
      false,
  );
  readonly previewing = computed(() => this.backfillBusy() === "preview");
  /** The last preview stays until the next one is there. */
  readonly preview = linkedSignal<
    { pending: boolean; preview: SessionBackfillGatewayResult | null },
    SessionBackfillGatewayResult | null
  >({
    source: () => ({ pending: this.previewing(), preview: this.#preview() }),
    computation: ({ pending, preview }, previous) =>
      preview ?? (pending ? (previous?.value ?? null) : null),
  }).asReadonly();
  /** Both kinds of import write into the same files. */
  readonly busy = computed(() => this.importing() !== null || this.backfillBusy() !== null);
  readonly rollbackPending = computed(() => this.#rollbackTarget() !== null);
  readonly selectionLocked = computed(
    () =>
      this.loading() ||
      this.importing() !== null ||
      this.error() !== null ||
      this.backfillBusy() === "apply" ||
      this.backfillBusy() === "rollback" ||
      this.rollbackPending(),
  );
  /** The import to confirm, with its provider as the plan describes it. */
  readonly confirmation = computed(() => {
    const pending = this.#pendingImport();
    const provider =
      pending?.agentId === this.agentId()
        ? this.#plan()?.providers.find(({ providerId }) => providerId === pending?.providerId)
        : undefined;
    return pending && provider
      ? { provider, count: pending.itemIds.length, overwrite: pending.overwrite }
      : null;
  });

  constructor() {
    const { gateway, agents, agentSelection, router } = this.#context;
    const synchronize = () => this.#synchronize();
    const stops = [
      gateway.subscribe(synchronize),
      agents.subscribe(synchronize),
      agentSelection.subscribe(synchronize),
      router.subscribe(() => {
        this.#presentation = {};
        this.#synchronize();
      }),
    ];
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.#presentation = {};
      this.#importEpoch += 1;
      this.#backfillEpoch += 1;
      this.#planRequest.cancel();
    });
    this.#synchronize();
  }

  selectAgent(agentId: string): void {
    this.#destination.select(agentId);
  }

  setReplaceExisting(replace: boolean): void {
    this.replaceExisting.set(replace);
    this.#synchronize();
  }

  /** Reads the agents again when they are what failed, and then the plan. */
  async refresh(): Promise<void> {
    const { agents } = this.#context;
    const agentId = this.#destination.read();
    if (agents.state.agentsError) {
      await agents.refreshList();
      if (this.#destination.read() === agentId) {
        await this.#loadPlan();
      }
    } else if (agentId) {
      await this.#loadPlan();
    } else {
      await agents.ensureList();
    }
  }

  toggleCollection(providerId: string, itemIds: readonly string[], select: boolean): void {
    const provider = this.#readPlan()?.providers.find((entry) => entry.providerId === providerId);
    const item = provider?.items.find(({ id }) => id === itemIds[0]);
    if (!item) {
      return;
    }
    const excluded = this.#excluded.get(providerId) ?? new Set<string>();
    excluded[select ? "delete" : "add"](collectionKey(item));
    this.#excluded.set(providerId, excluded);
    this.selected.update((all) => {
      const others = (all[providerId] ?? []).filter((id) => !itemIds.includes(id));
      return { ...all, [providerId]: select ? [...others, ...itemIds] : others };
    });
  }

  requestImport(providerId: string): void {
    const agentId = this.#destination.read();
    const plan = this.#readPlan();
    const fingerprint = plan?.providers.find(
      (provider) => provider.providerId === providerId,
    )?.planFingerprint;
    const itemIds = this.selected()[providerId] ?? [];
    if (
      !this.#canWrite() ||
      this.#planRequest.pending ||
      this.#planError() !== null ||
      this.#writesMemory() ||
      !agentId ||
      plan?.agentId !== agentId ||
      !fingerprint ||
      itemIds.length === 0
    ) {
      return;
    }
    this.#pendingImport.set({
      providerId,
      agentId,
      planFingerprint: fingerprint,
      itemIds: [...itemIds],
      overwrite: this.replaceExisting(),
      idempotencyKey: generateUUID(),
      attempted: false,
    });
  }

  cancelImport(): void {
    if (this.importing() === null) {
      this.#pendingImport.set(null);
    }
  }

  async confirmImport(): Promise<void> {
    const pending = this.#pendingImport();
    const { client } = this.#context.gateway.snapshot;
    if (
      !this.#canWrite() ||
      this.#writesMemory() ||
      !pending ||
      !client ||
      this.#destination.read() !== pending.agentId ||
      this.#readPlan()?.agentId !== pending.agentId
    ) {
      return;
    }
    const attempt: PendingImport = { ...pending, attempted: true };
    this.#pendingImport.set(attempt);
    this.importing.set(attempt.providerId);
    const epoch = (this.#importEpoch += 1);
    const presentation = this.#presentation;
    try {
      const result = await client.request<MigrationsMemoryApplyResult>("migrations.memory.apply", {
        idempotencyKey: attempt.idempotencyKey,
        agentId: attempt.agentId,
        providerId: attempt.providerId,
        planFingerprint: attempt.planFingerprint,
        itemIds: attempt.itemIds,
        overwrite: attempt.overwrite,
      });
      if (
        epoch !== this.#importEpoch ||
        !this.#isConnectedWith(client) ||
        this.#destination.read() !== attempt.agentId
      ) {
        return;
      }
      this.results.update((results) => ({ ...results, [attempt.providerId]: result }));
      this.#pendingImport.set(null);
      await this.refresh();
    } catch (error) {
      if (
        epoch === this.#importEpoch &&
        presentation === this.#presentation &&
        this.#pendingImport() === attempt
      ) {
        showMemoryWriteError("import", error);
      }
    } finally {
      if (epoch === this.#importEpoch) {
        this.importing.set(null);
      }
    }
  }

  setDate(end: "from" | "to", value: string): void {
    if (this.dates()[end] !== value) {
      this.dates.update((dates) => ({ ...dates, [end]: value }));
      this.#clearBackfillResults();
    }
  }

  requestRollback(): void {
    const { phase, client } = this.#context.gateway.snapshot;
    const agentId = this.#destination.read();
    if (!this.busy() && phase === "connected" && client && agentId) {
      this.#rollbackTarget.set({ client, agentId });
      this.previewError.set(null);
    }
  }

  cancelRollback(): void {
    if (this.backfillBusy() === null) {
      this.#rollbackTarget.set(null);
    }
  }

  async backfill(operation: BackfillOperation): Promise<void> {
    const { client } = this.#context.gateway.snapshot;
    const agentId = this.#destination.read();
    const scopeKey = this.#scopeKey();
    const target = this.#rollbackTarget();
    if (
      !this.#canWrite() ||
      scopeKey !== gatewayPresentationScope(this.#context.gateway).key ||
      !client ||
      !agentId ||
      this.busy() ||
      (operation === "rollback" && (target?.client !== client || target.agentId !== agentId))
    ) {
      return;
    }
    const epoch = (this.#backfillEpoch += 1);
    const presentation = this.#presentation;
    const isCurrent = () =>
      epoch === this.#backfillEpoch &&
      scopeKey === gatewayPresentationScope(this.#context.gateway).key &&
      this.#isConnectedWith(client) &&
      this.#destination.read() === agentId;
    this.backfillBusy.set(operation);
    if (operation === "rollback") {
      this.previewError.set(null);
    } else {
      this.#clearBackfillResults();
    }
    const { from, to } = this.dates();
    const request = (method: "preview" | "apply") =>
      client.request<SessionBackfillGatewayResult>(`memory.sessionBackfill.${method}.markdown`, {
        agentId,
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        limitDays: BACKFILL_BATCH_DAYS,
      });
    try {
      if (operation === "rollback") {
        const result = await client.request<SessionBackfillRollbackResult>(
          "memory.sessionBackfill.rollback.markdown",
          { agentId },
        );
        if (isCurrent()) {
          this.#clearBackfillResults();
          this.rollbackResult.set(result);
          this.#rollbackTarget.set(null);
        }
      } else if (operation === "preview") {
        const result = await request("preview");
        if (isCurrent()) {
          this.#preview.set(result);
        }
      } else {
        const unverified = await this.#applyBatches(() => request("apply"), isCurrent);
        if (unverified && presentation === this.#presentation) {
          showBackfillCursorError(unverified.candidates);
        }
      }
    } catch (error) {
      if (!isCurrent()) {
        return;
      }
      if (operation === "preview") {
        this.previewError.set(formatUiError(error, t("memoryImport.errorDetailsUnavailable")));
      } else if (presentation === this.#presentation) {
        const earlierBatch = operation === "apply" && Boolean(this.progress()?.candidates);
        showMemoryWriteError(operation, error, earlierBatch);
      }
    } finally {
      if (isCurrent()) {
        this.backfillBusy.set(null);
      }
    }
  }

  /** Goes on until the gateway finds nothing more. Returns a batch whose end it did not confirm. */
  async #applyBatches(
    nextBatch: () => Promise<SessionBackfillGatewayResult>,
    isCurrent: () => boolean,
  ): Promise<SessionBackfillGatewayResult | null> {
    const days = new Set<string>();
    let progress: SessionBackfillProgress = { days: 0, candidates: 0, staged: 0, complete: false };
    while (true) {
      const batch = await nextBatch();
      if (!isCurrent()) {
        return null;
      }
      const found = batch.candidates > 0;
      const verified = found ? batch.cursor?.advanced === true : batch.cursor?.exhausted === true;
      if (found || verified) {
        batch.perDay.forEach(({ day }) => days.add(day));
        progress = {
          days: days.size,
          candidates: progress.candidates + batch.candidates,
          staged: progress.staged + batch.staged,
          complete: !found,
          hasLegacyMatches: progress.hasLegacyMatches || Boolean(batch.legacyProgress?.length),
        };
        this.progress.set(progress);
      }
      if (!verified) {
        return batch;
      }
      if (!found) {
        return null;
      }
    }
  }

  #acceptPlan(value: PlanScope & { plan: MigrationsMemoryPlanResult }): void {
    if (value.scopeKey !== gatewayPresentationScope(this.#context.gateway).key) {
      return;
    }
    this.#planValue.set(value);
    const before = this.selected();
    this.selected.set(
      Object.fromEntries(
        value.plan.providers.map(({ providerId, items }) => [
          providerId,
          items
            .filter(
              (item) =>
                item.status === "planned" &&
                (before[providerId]?.includes(item.id) ??
                  !this.#excluded.get(providerId)?.has(collectionKey(item))),
            )
            .map(({ id }) => id),
        ]),
      ),
    );
  }

  async #loadPlan(): Promise<void> {
    const { phase, client } = this.#context.gateway.snapshot;
    const agentId = this.#destination.read();
    this.#planError.set(null);
    if (phase !== "connected" || !client || !agentId || !this.#readCanAdmin()) {
      this.#planRequest.reset();
      return;
    }
    await this.#planRequest.run({
      client,
      agentId,
      overwrite: this.replaceExisting(),
      scopeKey: this.#scopeKey(),
    });
  }

  /** Makes a new plan when the target has changed, and drops what belonged to the old one. */
  #synchronize(): void {
    const { client, phase } = this.#context.gateway.snapshot;
    const next = [
      client,
      phase === "connected",
      this.#readCanAdmin(),
      this.#destination.read(),
      this.replaceExisting(),
      gatewayPresentationScope(this.#context.gateway).key,
    ] as const;
    const previous = this.#previousTarget;
    if (previous?.every((value, index) => value === next[index])) {
      return;
    }
    this.#previousTarget = next;
    const [, connected, allowed, agentId, overwrite, scopeKey] = next;
    if (previous) {
      const identityChanged = previous[0] !== client || previous[5] !== scopeKey;
      const targetChanged = identityChanged || previous[3] !== agentId;
      const accessLost = connected && !allowed;
      if (targetChanged || accessLost || previous[4] !== overwrite) {
        const keepsAttempt =
          !identityChanged &&
          !accessLost &&
          previous[4] === overwrite &&
          (agentId === null || agentId === this.#pendingImport()?.agentId);
        this.#resetImport(keepsAttempt);
      }
      if (targetChanged || accessLost) {
        this.#excluded.clear();
        this.#resetBackfill();
      }
      if (identityChanged || accessLost) {
        this.#planValue.set(null);
        this.#authorized.set(false);
      }
      if (previous[1] !== connected) {
        this.#presentation = {};
        this.#importEpoch += 1;
        this.#backfillEpoch += 1;
        this.importing.set(null);
        this.backfillBusy.set(null);
      }
    }
    if (connected) {
      this.#authorized.set(allowed);
    }
    this.#scopeKey.set(scopeKey);
    void this.#loadPlan();
  }

  /** An import that was sent keeps its key: the gateway may have done it already. */
  #resetImport(keepsAttempt: boolean): void {
    this.#presentation = {};
    this.#importEpoch += 1;
    this.selected.set({});
    this.importing.set(null);
    this.#pendingImport.update((pending) => (keepsAttempt && pending?.attempted ? pending : null));
    this.results.set({});
  }

  #resetBackfill(): void {
    this.#presentation = {};
    this.#backfillEpoch += 1;
    this.dates.set(NO_DATES);
    this.backfillBusy.set(null);
    this.#clearBackfillResults();
    this.#rollbackTarget.set(null);
  }

  #clearBackfillResults(): void {
    this.#preview.set(null);
    this.previewError.set(null);
    this.progress.set(null);
    this.rollbackResult.set(null);
  }

  #readPlan(): MigrationsMemoryPlanResult | null {
    const value = this.#planValue();
    return value &&
      this.#scopeKey() === gatewayPresentationScope(this.#context.gateway).key &&
      value.client === this.#context.gateway.snapshot.client &&
      value.agentId === this.#destination.read() &&
      value.overwrite === this.replaceExisting()
      ? value.plan
      : null;
  }

  #readCanAdmin(): boolean {
    const authorized = this.#authorized();
    const { phase, hello } = this.#context.gateway.snapshot;
    return phase === "connected" ? hasOperatorAdminAccess(hello?.auth ?? null) : authorized;
  }

  #canWrite(): boolean {
    return this.#context.gateway.snapshot.phase === "connected" && this.#readCanAdmin();
  }

  #writesMemory(): boolean {
    return (
      this.importing() !== null ||
      this.backfillBusy() === "apply" ||
      this.backfillBusy() === "rollback" ||
      this.#rollbackTarget() !== null
    );
  }

  #isConnectedWith(client: MemoryImportClient): boolean {
    const { snapshot } = this.#context.gateway;
    return snapshot.phase === "connected" && snapshot.client === client;
  }
}
