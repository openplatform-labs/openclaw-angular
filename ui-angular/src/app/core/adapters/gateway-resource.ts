import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  beginPanelRefresh,
  completePanelRefresh,
  createPanelRefreshStatus,
  failPanelRefresh,
  type PanelRefreshStatus,
} from "@ui/components/panel-refresh-status-state.ts";
import {
  isGatewayAvailable,
  resolveGatewayReadRetryDelayMs,
} from "@ui/lib/gateway-availability.ts";
import { isMissingOperatorReadScopeError } from "@ui/lib/gateway-errors.ts";
import { createPageRequest } from "@ui/lib/page-request.ts";
import {
  createGatewayPage,
  type GatewayConnectionScope,
  type GatewayPage,
  type GatewayPageOptions,
} from "./gateway-page";
import { adapterInjector, sameScope, type AdapterOptions } from "./owner-context";
import { resolveReadStatus, type ReadStatus } from "./read-status";
import { createVisiblePoll } from "./visible-poll";

type GatewayClient = GatewayConnectionScope["client"];

export type GatewayReadContext<T, K, Q> = Readonly<{
  client: GatewayClient;
  owner: NonNullable<K>;
  query: Q;
  signal: AbortSignal;
  /** Loaded data of the same owner, for cursors and merges. */
  previous: T | undefined;
  /** Check between the requests of a read that makes several. */
  isCurrent(): boolean;
}>;

export type GatewayResourceScope<K, Q> = Readonly<{
  client: GatewayClient;
  owner: NonNullable<K>;
  query: Q;
  /** False after a reconnect or a change of identity, owner or query, and after destruction. */
  isCurrent(): boolean;
}>;

export type GatewayResourceOptions<T, K, Q> = AdapterOptions & {
  gateway?: GatewayPageOptions["gateway"];
  /**
   * Whose data this is: an agent id, a session key, or a small object or array of both. A new
   * owner clears the data; null or undefined means nothing is selected. Omit for gateway-wide data.
   */
  owner?: () => K;
  /** Filters, sort or range. A change reads again and keeps the old content until then. */
  query?: () => Q;
  /** Evaluated only while connected. Losing access clears the data. */
  access?: (snapshot: ApplicationGatewaySnapshot) => boolean;
  read: (context: GatewayReadContext<T, K, Q>) => Promise<T>;
  /** Defaults to true. Otherwise the first read waits for load(); reconnects then repeat it. */
  automatic?: boolean;
  /** Refreshes at this interval while connected and visible. */
  pollMs?: number;
  /** Refreshes when the document is shown or the window gets focus. */
  refreshOnActivation?: boolean;
  /** Replaces the default error text. Return null to keep it. */
  describeError?: (error: unknown) => string | null;
};

export type GatewayMutation<T, K, R> = {
  run: (context: { client: GatewayClient; owner: NonNullable<K> }) => Promise<R>;
  /**
   * Shows the expected result until `run` settles. Reapplied over data that arrives meanwhile, so
   * it must be pure and give the same result when the change is already there.
   */
  apply?: (data: T) => T;
  /** Merges the confirmed result. Defaults to `apply`. */
  commit?: (data: T, result: R) => T;
  /** Reads again after success. */
  refresh?: boolean;
};

export type GatewayMutationOutcome<R> =
  | { status: "done"; result: R }
  | { status: "failed"; error: unknown }
  /** Connection, identity or owner changed first. The gateway may still have applied the write. */
  | { status: "retired" }
  /** Not sent: disconnected, no owner, or no access. */
  | { status: "unavailable" };

export type GatewayResource<T, K = true, Q = undefined> = {
  /** Undefined until loaded for the current owner. Kept during refreshes and reconnects. */
  readonly data: Signal<T | undefined>;
  readonly status: Signal<ReadStatus>;
  /** The data was read for the present query on the present connection. */
  readonly current: Signal<boolean>;
  /** Mutations in flight. */
  readonly mutating: Signal<number>;
  readonly page: GatewayPage;
  /** Reads now, replacing a running read and clearing the shown error. True if applied. */
  load(this: void): Promise<boolean>;
  /** Reads quietly: joins a running read and keeps the shown error until it succeeds. */
  refresh(this: void): Promise<boolean>;
  /** Replaces loaded data with a new value, for events and further pages. False if none is loaded. */
  update(this: void, change: (data: T) => T): boolean;
  /** Publishes data from elsewhere, such as an authoritative event, and drops a running read. */
  set(this: void, data: T): boolean;
  mutate<R>(this: void, mutation: GatewayMutation<T, K, R>): Promise<GatewayMutationOutcome<R>>;
  /** For requests the page makes itself, such as reading a further page. */
  capture(this: void): GatewayResourceScope<K, Q> | null;
};

type Loaded<T, Q> = { value: T; query: Q; epoch: number };
type Entry<T, K, Q> = {
  owner: K;
  loaded: Loaded<T, Q> | null;
  status: PanelRefreshStatus;
  failure: unknown;
};

/**
 * Loads one piece of gateway data for a page and keeps it current. An answer is applied only if
 * the connection, identity, owner, query and access it was requested for still hold.
 */
export function createGatewayResource<T, K = true, Q = undefined>(
  options: GatewayResourceOptions<T, K, Q>,
): GatewayResource<T, K, Q> {
  const injector = adapterInjector(createGatewayResource, options);
  const automatic = options.automatic !== false;
  // SAFETY: K and Q keep their defaults, true and undefined, when the option is absent.
  const owner = computed(options.owner ?? (() => true as K), { equal: sameScope });
  const query = computed(options.query ?? (() => undefined as Q), { equal: sameScope });
  const emptyEntry = (key: K): Entry<T, K, Q> => ({
    owner: key,
    loaded: null,
    status: createPanelRefreshStatus(),
    failure: null,
  });

  const entry = signal(emptyEntry(untracked(owner)));
  const pending = signal(false);
  const mutating = signal(0);
  const overlays = signal<readonly ((data: T) => T)[]>([]);
  let requested: { owner: K; query: Q } | null = null;
  let wanted = automatic;
  let running: Promise<boolean> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryAttempt = 0;
  let mutationGeneration = 0;

  const cancelRetry = () => {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  };
  const cancelRead = () => {
    cancelRetry();
    request.cancel();
    running = null;
    pending.set(false);
  };
  const retireMutations = () => {
    mutationGeneration += 1;
    overlays.set([]);
    mutating.set(0);
  };
  const clear = () => {
    cancelRead();
    retireMutations();
    retryAttempt = 0;
    entry.set(emptyEntry(untracked(owner)));
  };
  /** The entry of the current owner; the effect below may not have run since it changed. */
  const syncEntry = () => {
    const present = untracked(entry);
    if (sameScope(present.owner, untracked(owner))) {
      return present;
    }
    clear();
    return untracked(entry);
  };

  const page = createGatewayPage({
    injector,
    gateway: options.gateway,
    onIdentityChange: () => {
      wanted = automatic;
      clear();
    },
    invalidateRequests: () => {
      cancelRead();
      retireMutations();
      entry.update((present) => ({
        ...present,
        status: present.loaded ? { ...present.status, stale: true } : createPanelRefreshStatus(),
        failure: present.loaded ? present.failure : null,
      }));
    },
    ensureInitialData: () => {
      if (wanted) {
        void start(untracked(entry).loaded !== null);
      }
    },
    onSnapshot: ({ becameAvailable, becameConnected }) => {
      if (becameAvailable && !becameConnected && untracked(entry).status.awaitingGateway) {
        void start(true);
      }
    },
    onPageActivation: options.refreshOnActivation
      ? () => {
          if (wanted && document.visibilityState !== "hidden") {
            void refresh();
          }
        }
      : undefined,
  });

  const denied = computed(() => {
    const snapshot = page.snapshot();
    return Boolean(options.access && snapshot?.phase === "connected" && !options.access(snapshot));
  });
  const selected = computed(() => owner() !== null && owner() !== undefined);

  const capture = (): GatewayResourceScope<K, Q> | null =>
    untracked(() => {
      const connection = page.capture();
      const key = owner();
      const currentQuery = query();
      if (!connection || key === null || key === undefined || denied()) {
        return null;
      }
      return {
        client: connection.client,
        owner: key,
        query: currentQuery,
        isCurrent: () =>
          untracked(
            () =>
              page.isCurrent(connection) &&
              !denied() &&
              sameScope(owner(), key) &&
              sameScope(query(), currentQuery),
          ),
      };
    });

  type Read = { scope: GatewayResourceScope<K, Q>; applied: boolean };
  let reading: Read | null = null;
  const request = createPageRequest<Read, T>(() => pending.set(request.pending), {
    task: ({ scope }, { signal: abort }) =>
      options.read({
        client: scope.client,
        owner: scope.owner,
        query: scope.query,
        signal: abort,
        previous: untracked(entry).loaded?.value,
        isCurrent: () => !abort.aborted && scope.isCurrent(),
      }),
    onComplete: (value) => {
      if (reading?.scope.isCurrent()) {
        publish(value, reading.scope.query);
        reading.applied = true;
      }
    },
    onError: (error) => {
      if (reading?.scope.isCurrent()) {
        fail(error);
      }
    },
  });

  function publish(value: T, readQuery: Q) {
    retryAttempt = 0;
    entry.set({
      owner: untracked(owner),
      loaded: { value, query: readQuery, epoch: untracked(page.epoch) },
      status: completePanelRefresh(),
      failure: null,
    });
  }

  function fail(error: unknown) {
    const snapshot = untracked(page.snapshot);
    // Without the read scope the gateway no longer vouches for what is shown.
    const revoked = isMissingOperatorReadScopeError(error);
    entry.update((present) => {
      const status = failPanelRefresh(
        revoked ? createPanelRefreshStatus() : present.status,
        error,
        snapshot,
      );
      return {
        ...present,
        loaded: revoked ? null : present.loaded,
        status: status.awaitingGateway
          ? status
          : { ...status, error: options.describeError?.(error) ?? status.error },
        failure: error,
      };
    });
    if (untracked(entry).status.awaitingGateway && snapshot && isGatewayAvailable(snapshot)) {
      cancelRetry();
      retryTimer = setTimeout(
        () => void refresh(),
        resolveGatewayReadRetryDelayMs(error, retryAttempt++),
      );
    }
  }

  function start(quiet: boolean): Promise<boolean> {
    const present = syncEntry();
    const scope = capture();
    requested = { owner: untracked(owner), query: untracked(query) };
    wanted = true;
    cancelRetry();
    if (!scope) {
      return Promise.resolve(false);
    }
    entry.set({
      ...present,
      status: beginPanelRefresh(present.status, { clearError: !quiet }),
      failure: quiet ? present.failure : null,
    });
    const read: Read = { scope, applied: false };
    reading = read;
    void request.run(read);
    // Settles at once when the read is replaced or cancelled, unlike run().
    const completion = Promise.resolve(request.read).then(() => read.applied);
    running = completion;
    void completion.then(() => {
      if (running === completion) {
        running = null;
      }
    });
    return completion;
  }

  const load = () => {
    retryAttempt = 0;
    return start(false);
  };
  function refresh(): Promise<boolean> {
    if (running && reading?.scope.isCurrent()) {
      return running;
    }
    return start(true);
  }

  effect(
    () => {
      const next = { owner: owner(), query: query() };
      const blocked = denied();
      untracked(() => {
        const present = syncEntry();
        if (blocked) {
          if (present.loaded || present.failure !== null || running) {
            clear();
          }
          requested = null;
          return;
        }
        const changed =
          !requested ||
          !sameScope(requested.owner, next.owner) ||
          !sameScope(requested.query, next.query);
        if (changed && wanted) {
          void start(present.loaded !== null);
        }
      });
    },
    { injector },
  );
  if (options.pollMs !== undefined) {
    createVisiblePoll(options.pollMs, () => void (wanted && refresh()), {
      injector,
      enabled: () => page.connected() && selected() && !denied(),
    });
  }
  injector.get(DestroyRef).onDestroy(() => {
    cancelRead();
    retireMutations();
  });

  const loaded = computed(() => {
    const present = entry();
    return selected() && !denied() && sameScope(present.owner, owner()) ? present.loaded : null;
  });

  return {
    data: computed(() => {
      const base = loaded();
      return base ? overlays().reduce((data, apply) => apply(data), base.value) : undefined;
    }),
    status: computed(() => {
      const present = entry();
      const owned = sameScope(present.owner, owner());
      return resolveReadStatus({
        status: owned ? present.status : createPanelRefreshStatus(),
        failure: owned ? present.failure : null,
        pending: owned && pending(),
        selected: selected(),
        denied: denied(),
        connected: page.snapshot() ? page.connected() : null,
        automatic,
      });
    }),
    current: computed(() => {
      const base = loaded();
      return Boolean(
        base && page.connected() && base.epoch === page.epoch() && sameScope(base.query, query()),
      );
    }),
    mutating: mutating.asReadonly(),
    page,
    load,
    refresh,
    update: (change) => {
      const present = syncEntry();
      if (!present.loaded || untracked(denied)) {
        return false;
      }
      entry.set({
        ...present,
        loaded: { ...present.loaded, value: change(present.loaded.value) },
      });
      return true;
    },
    set: (value) => {
      const scope = capture();
      if (!scope) {
        return false;
      }
      syncEntry();
      cancelRead();
      publish(value, scope.query);
      return true;
    },
    async mutate<R>(mutation: GatewayMutation<T, K, R>): Promise<GatewayMutationOutcome<R>> {
      syncEntry();
      const scope = capture();
      const connection = page.capture();
      if (!scope || !connection) {
        return { status: "unavailable" };
      }
      const generation = mutationGeneration;
      const isOwned = () =>
        generation === mutationGeneration &&
        page.isCurrent(connection) &&
        untracked(() => !denied() && sameScope(owner(), scope.owner));
      const { apply } = mutation;
      const overlay = apply && ((data: T) => apply(data));
      if (overlay) {
        overlays.update((active) => [...active, overlay]);
      }
      mutating.update((count) => count + 1);
      const retire = () => {
        if (generation === mutationGeneration) {
          overlays.update((active) => active.filter((item) => item !== overlay));
          mutating.update((count) => count - 1);
        }
      };
      let result: R;
      try {
        result = await mutation.run({ client: scope.client, owner: scope.owner });
      } catch (error) {
        const owned = isOwned();
        retire();
        return owned ? { status: "failed", error } : { status: "retired" };
      }
      if (!isOwned()) {
        retire();
        return { status: "retired" };
      }
      const present = untracked(entry);
      if (present.loaded) {
        const { value } = present.loaded;
        entry.set({
          ...present,
          loaded: {
            ...present.loaded,
            value: mutation.commit
              ? mutation.commit(value, result)
              : overlay
                ? overlay(value)
                : value,
          },
        });
      }
      retire();
      // A read that began before the write may answer with the old state.
      if (mutation.refresh || running) {
        void start(true);
      }
      return { status: "done", result };
    },
    capture,
  };
}
