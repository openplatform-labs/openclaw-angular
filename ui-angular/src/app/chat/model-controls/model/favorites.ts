import {
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import type { Signal } from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { ApplicationContext } from "@ui/app/context.ts";
import { invalidateUserPreferences, saveUserPreferences } from "@ui/app/user-prefs-cache.ts";
import { loadUserPreferences } from "@ui/app/user-prefs-request.ts";
import { registerModelFavoritesEnglish } from "@ui/i18n/locales/en-model-favorites.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { loadModelPickerFavoritesTab } from "@ui/pages/chat/components/model-provider-order.ts";
import { storeSignal } from "../../../core/state/store-signal";

registerEnglishCatalog(registerModelFavoritesEnglish);

/** Each failure is another object, so a second one is reported again. */
export type FavoriteFailure = {
  readonly kind: "unavailable" | "savedNotRefreshed" | "notRefreshed" | "saveFailed";
};

/** Whose favorites, on which connection. A new one starts over. */
type FavoriteScope = {
  readonly client: NonNullable<ApplicationContext["gateway"]["snapshot"]["client"]>;
  readonly generation: number | undefined;
  readonly profileId: string;
  readonly key: string;
};

type ReadyFavorites = {
  readonly ready: true;
  readonly keys: readonly string[];
  /** As the Gateway has them, for its check that nobody else changed them. */
  readonly raw: unknown;
  readonly scope: FavoriteScope;
  readonly error?: undefined;
};
type FavoriteSnapshot =
  | ReadyFavorites
  | {
      readonly ready: false;
      readonly keys: readonly string[];
      readonly scope?: FavoriteScope;
      readonly error?: FavoriteFailure;
    };

type FavoriteAttempt = { readonly scope: FavoriteScope } & (
  | { readonly phase: "saving"; readonly keys: readonly string[] }
  | { readonly phase: "reconciling" | "failed"; readonly error: FavoriteFailure }
);

const EMPTY: FavoriteSnapshot = { keys: [], ready: false };

export type FavoriteContext = Pick<ApplicationContext, "gateway" | "agentSelection">;

export interface ModelFavorites {
  /** Changes with the person, the agent and the connection. Undefined while there is none. */
  readonly scope: Signal<object | undefined>;
  /** With what is being saved. */
  readonly keys: Signal<readonly string[]>;
  readonly savedKeys: Signal<readonly string[]>;
  readonly ready: Signal<boolean>;
  readonly saving: Signal<boolean>;
  readonly error: Signal<FavoriteFailure | undefined>;
  /** They could not be read, so another try can help. */
  readonly retryable: Signal<boolean>;
  readonly disabled: Signal<boolean>;
  toggle(model: string): void;
  move(model: string, destination: string, side: "before" | "after"): void;
  retry(): void;
}

/** Older clients saved a favorite together with its runtime. */
function favoriteModel(entry: string): string {
  try {
    const parsed: unknown = JSON.parse(entry);
    if (Array.isArray(parsed) && typeof parsed[0] === "string") {
      return parsed[0];
    }
  } catch {
    // A plain model reference.
  }
  return entry;
}

/**
 * The favorite models of the signed-in person for the agent of a session. A change shows at once,
 * and is taken back when the Gateway refuses it or somebody else changed the list before.
 *
 * Port of ui/src/pages/chat/components/chat-model-favorites.ts. Create it in an injection context.
 */
export function createModelFavorites(
  context: FavoriteContext,
  sessionKey: Signal<string>,
  /** Nothing is read before the picker opens for the first time. */
  enabled: () => boolean = () => true,
): ModelFavorites {
  const { gateway, agentSelection } = context;
  const snapshotOf = storeSignal(gateway, () => gateway.snapshot);
  const selectedAgent = storeSignal(agentSelection, () => agentSelection.state.selectedId);
  const destroyRef = inject(DestroyRef);
  const scope = computed(
    (): FavoriteScope | undefined => {
      const { client, selfUser, phase } = snapshotOf();
      const agentId = parseAgentSessionKey(sessionKey())?.agentId ?? selectedAgent();
      return enabled() && client && selfUser?.id && agentId && phase === "connected"
        ? {
            client,
            generation: client.connectionGeneration,
            profileId: selfUser.id,
            key: `ui.modelFavorites:${agentId}`,
          }
        : undefined;
    },
    {
      equal: (left, right) =>
        left?.client === right?.client &&
        left?.generation === right?.generation &&
        left?.profileId === right?.profileId &&
        left?.key === right?.key,
    },
  );

  let inFlight:
    | {
        scope: FavoriteScope;
        acknowledgedKeys?: readonly string[];
        refusal?: FavoriteFailure;
      }
    | undefined;
  const writable = (target: FavoriteScope, snapshot = gateway.snapshot) =>
    !destroyRef.destroyed &&
    snapshot.client === target.client &&
    snapshot.client.connectionGeneration === target.generation &&
    snapshot.selfUser?.id === target.profileId &&
    snapshot.phase === "connected" &&
    canCallGatewayMethod(snapshot, "users.prefs.set", "operator.write");
  const current = (target: FavoriteScope) => untracked(scope) === target && writable(target);

  const observed = signal(EMPTY);
  let latestRead: Promise<void> | undefined;

  async function readFavorites(
    target: FavoriteScope | undefined,
    previous: FavoriteSnapshot,
  ): Promise<FavoriteSnapshot> {
    if (!target) {
      return EMPTY;
    }
    try {
      const result = await loadUserPreferences(target.client, target.profileId, {
        keys: [target.key],
      });
      const raw = result.status === "ok" ? (result.entries[target.key] ?? null) : undefined;
      if (raw === null) {
        return { keys: [], raw, ready: true, scope: target };
      }
      if (Array.isArray(raw) && raw.every((entry) => typeof entry === "string")) {
        return { keys: [...new Set(raw.map(favoriteModel))], raw, ready: true, scope: target };
      }
    } catch {
      // Reported below, with what is still known.
    }
    const write = inFlight?.scope === target ? inFlight : undefined;
    const prior = previous.scope === target ? previous : undefined;
    return {
      ready: false,
      scope: target,
      keys: write?.acknowledgedKeys ?? prior?.keys ?? [],
      error: write?.refusal ?? {
        kind:
          write?.acknowledgedKeys !== undefined || prior?.error?.kind === "savedNotRefreshed"
            ? "savedNotRefreshed"
            : prior?.ready || (prior?.error && prior.error.kind !== "unavailable")
              ? "notRefreshed"
              : "unavailable",
      },
    };
  }

  /** Settles with the newest read, also when another one replaced this one. */
  async function refresh(): Promise<void> {
    const target = untracked(scope);
    const read: Promise<void> = readFavorites(target, untracked(observed)).then((next) => {
      if (latestRead === read && !destroyRef.destroyed) {
        observed.set(next);
      }
    });
    latestRead = read;
    let pending: Promise<void> | undefined = read;
    while (pending) {
      await pending;
      pending = pending === latestRead ? undefined : latestRead;
    }
  }
  effect(() => {
    scope();
    void refresh();
  });

  const favorites = computed(() => {
    const value = observed();
    return value.scope === scope() ? value : EMPTY;
  });
  const attempt = signal<FavoriteAttempt | undefined>(undefined);
  const activeAttempt = computed(() => {
    const write = attempt();
    return write?.scope === scope() ? write : undefined;
  });

  async function save(before: ReadyFavorites, keys: readonly string[]): Promise<void> {
    const target = before.scope;
    const refuse = () => {
      if (inFlight?.scope === target) {
        const error: FavoriteFailure = { kind: "saveFailed" };
        inFlight.refusal = error;
        attempt.set({ scope: target, phase: "reconciling", error });
      }
    };
    try {
      const result = await saveUserPreferences(target.client, {
        entries: { [target.key]: keys.length > 0 ? [...keys] : null },
        expectedEntries: { [target.key]: before.raw },
      });
      if (!current(target)) {
        return;
      }
      if (result.status !== "ok") {
        refuse();
      } else if (inFlight?.scope === target) {
        inFlight.acknowledgedKeys = keys;
      }
    } catch {
      refuse();
    } finally {
      if (current(target)) {
        await refresh();
      }
      if (inFlight?.scope === target) {
        inFlight = undefined;
      }
      attempt.update((write) =>
        write?.scope !== target
          ? write
          : write.phase === "reconciling"
            ? { scope: target, phase: "failed", error: write.error }
            : undefined,
      );
    }
  }

  const change = (update: (keys: readonly string[]) => readonly string[]) =>
    untracked(() => {
      const target = scope();
      const before = favorites();
      if (!target || !before.ready || !current(target) || inFlight?.scope === target) {
        return;
      }
      const keys = update(before.keys);
      if (keys === before.keys) {
        return;
      }
      inFlight = { scope: target };
      attempt.set({ scope: target, phase: "saving", keys });
      void save(before, keys);
    });

  const stopEvents = gateway.subscribeEvents((event) => {
    const target = untracked(scope);
    const keys = asOptionalRecord(event.payload)?.["keys"];
    if (
      event.event === "users.prefs.changed" &&
      target &&
      Array.isArray(keys) &&
      keys.includes(target.key)
    ) {
      invalidateUserPreferences(target.client);
      void refresh();
    }
  });
  destroyRef.onDestroy(() => {
    stopEvents();
  });

  return {
    scope,
    keys: computed(() => {
      const write = activeAttempt();
      return write?.phase === "saving" ? write.keys : favorites().keys;
    }),
    savedKeys: computed(() => favorites().keys),
    ready: computed(() => favorites().ready),
    saving: computed(() => activeAttempt()?.phase === "saving"),
    error: computed(() => {
      const write = activeAttempt();
      return write?.phase === "saving" ? undefined : (favorites().error ?? write?.error);
    }),
    retryable: computed(() => favorites().error !== undefined),
    disabled: computed(() => {
      const value = favorites();
      const write = activeAttempt();
      return (
        (write !== undefined && write.phase !== "failed") ||
        !value.ready ||
        !writable(value.scope, snapshotOf())
      );
    }),
    toggle: (model) =>
      change((keys) =>
        keys.includes(model) ? keys.filter((entry) => entry !== model) : [...keys, model],
      ),
    move: (model, destination, side) =>
      change((keys) => {
        const from = keys.indexOf(model);
        const to = keys.indexOf(destination);
        const index = to - Number(from < to) + Number(side === "after");
        if (from < 0 || to < 0 || from === to || index === from) {
          return keys;
        }
        return keys.toSpliced(from, 1).toSpliced(index, 0, model);
      }),
    retry: () =>
      untracked(() => {
        const target = scope();
        if (target) {
          attempt.update((write) =>
            write?.scope === target && write.phase === "failed" ? undefined : write,
          );
          invalidateUserPreferences(target.client);
        }
        void refresh();
      }),
  };
}

export interface FavoritesOpening {
  readonly scope: object | undefined;
  readonly open: boolean;
  readonly ready: boolean;
  readonly keys: readonly string[];
  readonly selected: string;
  readonly favoritesTab: boolean;
}

/** What was a favorite when the picker opened, so that no row moves under the pointer. */
export function createFavoritesOpening(
  favorites: Pick<ModelFavorites, "scope" | "ready" | "savedKeys">,
  isOpen: Signal<boolean>,
  selected: Signal<string>,
): Signal<FavoritesOpening> {
  const opening = linkedSignal<Omit<FavoritesOpening, "favoritesTab">, FavoritesOpening>({
    source: () => ({
      scope: favorites.scope(),
      open: isOpen(),
      ready: favorites.ready(),
      keys: favorites.savedKeys(),
      selected: selected(),
    }),
    computation: (next, previous) => {
      const held = previous?.value;
      return next.open && held?.open && held.ready && held.scope === next.scope
        ? held
        : { ...next, favoritesTab: loadModelPickerFavoritesTab() };
    },
  });
  // Nobody may read it while the picker is closed, and it has to see that.
  effect(() => {
    opening();
  });
  return opening.asReadonly();
}
