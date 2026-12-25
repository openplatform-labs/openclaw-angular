import {
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { CronCompactJob } from "@ui/api/types.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { canExecuteCronJob, canManageCronJob } from "@ui/lib/cron/human-owner.ts";
import { isCronInventoryInvalidation } from "@ui/lib/cron/inventory-connection.ts";
import { cachedCronInventory, readFullCronInventory } from "@ui/lib/cron/inventory-source.ts";
import { patchCronJobDefinition } from "@ui/lib/cron/job-definition.ts";
import { loadCompactCronJobsPage, retireCronJobsRequest } from "@ui/lib/cron/jobs.ts";
import { createCronReadState } from "@ui/lib/cron/state.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { canCallGatewayMethod, canPresentGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { createGatewayRetryOwner } from "@ui/lib/gateway-retry.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { resolveUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import { sessionPauses } from "@ui/pages/chat/components/session-automation-pauses.ts";
import type { ChatDetailsSnapshot } from "@ui/pages/chat/session-details-snapshot-schema.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";

export type AutomationBatchAction = "pause" | "resume";
type PendingBatch = { action: AutomationBatchAction; interrupted?: boolean };

export class AutomationReadError extends Error {
  constructor(
    message: string,
    readonly readDenied: boolean,
  ) {
    super(message);
  }
}

export type SessionAutomationInventoryProps = {
  readonly gateway: ApplicationGateway | undefined;
  readonly sessionKey: string;
  readonly presented: boolean;
};

/** How the last read went. While another one runs, `error` is that of the read before it. */
export type SessionAutomationReadState = {
  readonly pending: boolean;
  readonly error: AutomationReadError | undefined;
};

export type SessionAutomationInventory = {
  readonly jobs: Signal<readonly CronCompactJob[]>;
  readonly total: Signal<number>;
  readonly hasMore: Signal<boolean>;
  readonly loading: Signal<boolean>;
  readonly loaded: Signal<boolean>;
  readonly pendingAction: Signal<AutomationBatchAction | undefined>;
  readonly failedAction: Signal<AutomationBatchAction | undefined>;
  readonly connected: Signal<boolean>;
  readonly available: Signal<boolean>;
  readonly readable: Signal<boolean>;
  readonly denied: Signal<boolean>;
  readonly error: Signal<boolean>;
  readonly read: Signal<SessionAutomationReadState>;
  canChange(action: AutomationBatchAction): boolean;
  changeEnabled(action: AutomationBatchAction): Promise<void>;
  refresh(): Promise<void>;
  loadMore(): Promise<void>;
};

const NOT_READ: SessionAutomationReadState = { pending: false, error: undefined };

/**
 * The automations of one session: `cron.list` (operator.read) as long as `host` is on screen, and
 * pausing or resuming all of them together through `cron.update` (operator.write). Follows the
 * gateway, its events and the visibility of the page until the injection context ends.
 *
 * Port of ui/src/pages/chat/components/session-automation-inventory.tsx. `props.presented` is what
 * the source calls `observing ?? presented`.
 */
export function createSessionAutomationInventory(
  props: () => SessionAutomationInventoryProps,
  host: () => HTMLElement | undefined,
  options?: AdapterOptions,
): SessionAutomationInventory {
  const injector = adapterInjector(createSessionAutomationInventory, options);
  const gateway = computed(() => props().gateway);
  const sessionKey = computed(() => props().sessionKey);
  const presented = computed(() => props().presented);
  const binding = computed(() => ({ source: gateway(), key: sessionKey() }), { equal: sameScope });
  let loadedBinding: ReturnType<typeof binding> | undefined;
  const revision = signal(0);
  const publish = () => revision.update((value) => value + 1);
  let cron = createCronReadState<CronCompactJob>();
  const receipt = signal<{ state: typeof cron; result: Promise<void> } | undefined>(undefined);
  const outcome = signal<
    | {
        state: typeof cron;
        result: Promise<void>;
        error: AutomationReadError | undefined;
      }
    | undefined
  >(undefined);
  let readAccess = false;
  const readOnlyJobs = new Map<string, number>();
  let pausedTogether: ReturnType<typeof sessionPauses> | undefined;
  let pendingBatch: PendingBatch | undefined;
  let failedAction: AutomationBatchAction | undefined;
  let refreshRequired = false;
  let dirty = true;
  let retryPending = false;
  const retry = createGatewayRetryOwner();
  let active = true;
  let presentationScope = 0;

  const visible = (isPresented = untracked(presented)) =>
    active &&
    host()?.isConnected === true &&
    isPresented &&
    host()?.ownerDocument.visibilityState !== "hidden";
  /** The object changes in place, so every publication counts. */
  const state = computed(
    () => {
      revision();
      return cron;
    },
    { equal: () => false },
  );
  const loaded = computed(
    () => state().cronJobsSnapshotRevision !== null && binding() === loadedBinding,
  );
  const readable = computed(() => {
    revision();
    return readAccess;
  });
  const read = computed((): SessionAutomationReadState => {
    const current = state();
    const admitted = receipt();
    if (admitted?.state !== current) {
      return NOT_READ;
    }
    const settled = outcome();
    return {
      pending: settled?.result !== admitted.result,
      error: settled?.state === current ? settled.error : undefined,
    };
  });
  const admit = (current: typeof cron, result: Promise<void>) => {
    receipt.set({ state: current, result });
    void result.then(() => {
      if (active && untracked(receipt)?.result === result) {
        outcome.set({
          state: current,
          result,
          error: current.cronJobsError
            ? new AutomationReadError(current.cronJobsError, current.cronJobsReadDenied === true)
            : undefined,
        });
      }
    });
  };

  function reset(source: ApplicationGateway | undefined, key: string, sameSession = false) {
    loadedBinding = untracked(binding);
    readOnlyJobs.clear();
    retry.reset();
    retryPending = false;
    retireCronJobsRequest(cron);
    readAccess = canPresentGatewayMethod(source?.snapshot, "cron.list", "operator.read", {
      requireAdvertisement: false,
    });
    const next = createCronReadState<CronCompactJob>({
      client: source?.snapshot.client ?? null,
      connected: source?.snapshot.phase === "connected",
    });
    const identity = resolveUiConversationIdentity(source?.snapshot ?? {}, key);
    next.cronSessionFilter =
      identity.sessionKey && identity.agentId
        ? { sessionKey: identity.sessionKey, sessionAgentId: identity.agentId }
        : undefined;
    next.cronJobsSortBy = "name";
    next.canRefresh = () =>
      cron === next &&
      visible() &&
      Boolean(next.cronSessionFilter) &&
      canCallGatewayMethod(source?.snapshot, "cron.list", "operator.read", {
        requireAdvertisement: false,
      });
    const nextPresentationScope = source ? gatewayPresentationScope(source).key : 0;
    const retain =
      sameSession && nextPresentationScope !== 0 && nextPresentationScope === presentationScope;
    pausedTogether = next.cronSessionFilter && source ? sessionPauses(source, identity) : undefined;
    failedAction = retain ? (pendingBatch?.action ?? failedAction) : undefined;
    pendingBatch = undefined;
    refreshRequired = Boolean(failedAction);
    if (retain && readAccess) {
      next.cronJobs = cron.cronJobs;
      next.cronJobsSnapshotRevision = cron.cronJobsSnapshotRevision;
      next.cronJobsTotal = cron.cronJobsTotal;
      next.cronJobsHasMore = cron.cronJobsHasMore;
      next.cronJobsNextOffset = cron.cronJobsNextOffset;
    }
    presentationScope = nextPresentationScope;
    cron = next;
    dirty = true;
    publish();
  }

  async function load({
    append = false,
    isPresented = untracked(presented),
    event,
    refresh = false,
  }: {
    append?: boolean;
    isPresented?: boolean;
    event?: unknown;
    refresh?: boolean;
  } = {}): Promise<void> {
    const current = cron;
    if (
      (pendingBatch && !refresh) ||
      !readAccess ||
      !visible(isPresented) ||
      !current.connected ||
      !current.cronSessionFilter ||
      ((current.cronLoading || current.cronJobsLoadingMore) && !dirty)
    ) {
      return;
    }
    retry.cancel();
    retryPending = false;
    dirty = false;
    const alreadyLoading = current.cronLoading || current.cronJobsLoadingMore;
    const pending = loadCompactCronJobsPage(
      current,
      refreshRequired ? { refresh: true } : { append, event, refresh },
    );
    refreshRequired = false;
    if (!alreadyLoading && (current.cronLoading || current.cronJobsLoadingMore)) {
      admit(current, pending);
    }
    publish();
    await pending;
    if (cron !== current || !active || !host()?.isConnected) {
      return;
    }
    const failed = current.cronJobsError !== null;
    dirty ||= !visible() || failed;
    if (
      !failed &&
      !current.cronLoading &&
      !current.cronJobsLoadingMore &&
      current.cronJobsSnapshotRevision !== null &&
      untracked(binding) === loadedBinding
    ) {
      const rows = sessionJobs();
      if (rows) {
        pausedTogether?.reconcile(rows);
      }
      if (failedAction && !untracked(() => hasTargets(failedAction!))) {
        failedAction = undefined;
      }
    }
    if (failed && visible() && !current.cronJobsReadDenied) {
      retryPending = true;
      retry.schedule(() => {
        retryPending = false;
        if (cron === current) {
          void load();
        }
      });
    } else if (!failed || current.cronJobsReadDenied) {
      retry.reset();
    }
    publish();
  }

  const canWrite = () =>
    canCallGatewayMethod(gateway()?.snapshot, "cron.update", "operator.write", {
      requireAdvertisement: false,
    });

  function sessionJobs(): readonly CronCompactJob[] | undefined {
    if (!cron.cronJobsHasMore) {
      return cron.cronJobs;
    }
    return cron.client && cron.cronSessionFilter
      ? cachedCronInventory(cron.client, { ...cron.cronSessionFilter, compact: true })?.jobs
      : undefined;
  }

  function hasTargets(action: AutomationBatchAction): boolean {
    revision();
    if (
      cron.cronJobsSnapshotRevision === null ||
      binding() !== loadedBinding ||
      !cron.client ||
      !cron.cronSessionFilter
    ) {
      return false;
    }
    if (action === "resume") {
      const group = pausedTogether?.jobs();
      return Boolean(
        group &&
        sessionJobs()?.some(
          (job) =>
            !job.enabled && !job.autoDisabled && group.get(job.id)?.updatedAtMs === job.updatedAtMs,
        ),
      );
    }
    return (
      sessionJobs()?.some(
        (job) => job.enabled && !job.autoDisabled && readOnlyJobs.get(job.id) !== job.updatedAtMs,
      ) ?? true
    );
  }

  const canChange = (action: AutomationBatchAction) => hasTargets(action) && canWrite();

  async function changeEnabled(action: AutomationBatchAction): Promise<void> {
    const current = cron;
    const source = gateway();
    const { client, cronSessionFilter } = current;
    if (
      !source ||
      !client ||
      !cronSessionFilter ||
      !pausedTogether ||
      !canChange(action) ||
      !current.canRefresh?.() ||
      current.cronLoading ||
      current.cronJobsLoadingMore ||
      pendingBatch
    ) {
      return;
    }
    const { hello, selfUser } = source.snapshot;
    const batch = pausedTogether;
    const changes = batch.begin();
    const operation: PendingBatch = { action };
    const resume = action === "resume";
    const isCurrent = () =>
      active &&
      !operation.interrupted &&
      source.snapshot.selfUser?.id === selfUser?.id &&
      cron === current &&
      untracked(binding) === loadedBinding &&
      source.snapshot.client === client &&
      source.snapshot.hello === hello &&
      untracked(canWrite);
    if (!resume) {
      readOnlyJobs.clear();
    }
    pendingBatch = operation;
    failedAction = undefined;
    publish();
    let failed = false;
    try {
      const { jobs } = await readFullCronInventory(
        client,
        { ...cronSessionFilter, includeDeliveryPreviews: false },
        { refresh: true, canRead: () => isCurrent() && current.canRefresh?.() === true },
      );
      for (const job of jobs) {
        if (!isCurrent()) {
          failed = true;
          break;
        }
        if (resume) {
          const paused = batch.jobs()?.get(job.id);
          if (!paused) {
            continue;
          }
          if (
            job.enabled ||
            job.state.autoDisabled ||
            job.updatedAtMs !== paused.updatedAtMs ||
            job.configRevision !== paused.configRevision
          ) {
            batch.forget(job.id);
            continue;
          }
          if (
            !canManageCronJob(source, job) ||
            !canExecuteCronJob(source, job) ||
            job.reauthorizationRequired
          ) {
            failed = true;
            continue;
          }
        } else {
          if (!job.enabled || job.state.autoDisabled) {
            continue;
          }
          if (!canManageCronJob(source, job)) {
            readOnlyJobs.set(job.id, job.updatedAtMs);
            continue;
          }
        }
        try {
          const saved = await patchCronJobDefinition(client, job, { enabled: resume });
          if (saved.id !== job.id || saved.enabled !== resume) {
            failed = true;
          } else if (resume) {
            batch.forget(job.id);
          } else if (saved.configRevision) {
            changes.remember(job.id, {
              configRevision: saved.configRevision,
              updatedAtMs: saved.updatedAtMs,
            });
          }
        } catch (error) {
          failed = true;
          if (
            error instanceof GatewayProtocolRequestError &&
            error.gatewayCode === "FORBIDDEN" &&
            (!isRecord(error.details) || error.details["code"] !== "CRON_STREAM_APPROVAL_ENDED")
          ) {
            break;
          }
        }
      }
    } catch {
      failed = true;
    } finally {
      changes.finish();
    }
    if (!active || current !== cron) {
      return;
    }
    dirty = true;
    refreshRequired = true;
    await load({ refresh: true });
    if (active && current === cron) {
      pendingBatch = undefined;
      failedAction =
        (failed || current.cronJobsError) && untracked(() => hasTargets(action))
          ? action
          : undefined;
      publish();
    }
  }

  function connect(source: ApplicationGateway, key: string): () => void {
    const connection = createGatewayConnectionLifecycle(source.snapshot);
    let hello = source.snapshot.hello;
    let userId = source.snapshot.selfUser?.id;
    let identity = JSON.stringify(resolveUiConversationIdentity(source.snapshot, key));
    const current = () => untracked(gateway) === source && untracked(sessionKey) === key;
    const unsubscribe = source.subscribe((snapshot) => {
      if (!current()) {
        return;
      }
      const nextIdentity = JSON.stringify(resolveUiConversationIdentity(snapshot, key));
      const changed = connection.transition(snapshot);
      if (hello !== snapshot.hello) {
        hello = snapshot.hello;
        readOnlyJobs.clear();
        publish();
      }
      const nextReadAccess = canPresentGatewayMethod(snapshot, "cron.list", "operator.read", {
        requireAdvertisement: false,
      });
      if (
        changed ||
        identity !== nextIdentity ||
        readAccess !== nextReadAccess ||
        userId !== snapshot.selfUser?.id
      ) {
        reset(source, key, identity === nextIdentity && userId === snapshot.selfUser?.id);
        userId = snapshot.selfUser?.id;
        identity = nextIdentity;
      }
      if (dirty && !retryPending && !cron.cronJobsReadDenied) {
        void load();
      }
    });
    const unsubscribeEvents = source.subscribeEvents((event) => {
      if (!current() || (event.event !== "cron" && !isCronInventoryInvalidation(event))) {
        return;
      }
      if (event.event === "sessions.changed" && isRecord(event.payload)) {
        const { sessionKey: changedKey, reason, agentId } = event.payload;
        if (reason !== "profile-identity" && typeof changedKey === "string" && changedKey) {
          const changed = resolveUiConversationIdentity(
            source.snapshot,
            changedKey,
            typeof agentId === "string" ? agentId : undefined,
          );
          if (
            changed.sessionKey !== cron.cronSessionFilter?.sessionKey ||
            (changed.agentId && changed.agentId !== cron.cronSessionFilter?.sessionAgentId)
          ) {
            return;
          }
        }
        if (pendingBatch) {
          pendingBatch.interrupted = true;
        }
        readOnlyJobs.clear();
      } else if (event.event === "config.changed") {
        readOnlyJobs.clear();
      }
      dirty = true;
      void load({ event: event.event === "cron" ? event.payload : undefined });
    });
    void load();
    return () => {
      unsubscribe();
      unsubscribeEvents();
      connection.dispose();
      retry.reset();
      retryPending = false;
      retireCronJobsRequest(cron);
    };
  }

  effect(
    (onCleanup) => {
      const { source, key } = binding();
      untracked(() => {
        reset(source, key);
        if (source) {
          onCleanup(connect(source, key));
        }
      });
    },
    { injector },
  );
  effect(
    (onCleanup) => {
      binding();
      const shown = presented();
      untracked(() => {
        if (shown && !cron.cronJobsReadDenied) {
          void load({ isPresented: true });
        }
      });
      onCleanup(() => {
        retry.cancel();
        retryPending = false;
        dirty = true;
      });
    },
    { injector },
  );

  const activate = () => {
    if (!visible()) {
      retry.cancel();
      retryPending = false;
    } else if (dirty && !cron.cronJobsReadDenied) {
      void load();
    }
  };
  const stops = [
    listen(document, "visibilitychange", activate),
    listen(globalThis, "focus", activate),
  ];
  // The element may be put on the page after the effects ran.
  afterNextRender(activate, { injector });
  injector.get(DestroyRef).onDestroy(() => {
    active = false;
    retry.reset();
    stops.forEach((stop) => stop());
  });

  return {
    jobs: computed(() => state().cronJobs),
    total: computed(() => state().cronJobsTotal),
    hasMore: computed(() => state().cronJobsHasMore),
    loading: computed(() => state().cronLoading || state().cronJobsLoadingMore),
    loaded,
    pendingAction: computed(() => {
      revision();
      return pendingBatch?.action;
    }),
    failedAction: computed(() => {
      revision();
      return failedAction;
    }),
    connected: computed(() => state().connected),
    available: computed(() => readable() && Boolean(state().cronSessionFilter)),
    readable,
    denied: computed(() => state().cronJobsReadDenied === true),
    error: computed(() => state().cronJobsError !== null),
    read,
    canChange,
    changeEnabled: (action) => untracked(() => changeEnabled(action)),
    refresh: () => load({ refresh: true }),
    loadMore: () => load({ append: true }),
  };
}

/** What was stored about the automations, until the gateway answered. */
export function readCachedSessionAutomations(
  inventory: SessionAutomationInventory,
  gateway: ApplicationGateway | undefined,
  cached: ChatDetailsSnapshot["automations"],
): ChatDetailsSnapshot["automations"] {
  return !inventory.loaded() &&
    !inventory.denied() &&
    (!gateway?.snapshot.hello || inventory.readable())
    ? cached
    : undefined;
}
