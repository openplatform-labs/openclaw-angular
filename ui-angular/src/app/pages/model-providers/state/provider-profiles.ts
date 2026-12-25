import { computed, linkedSignal, signal } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { moveArrayEntry } from "@ui/lib/array-order.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  ModelProviderCard,
  ModelProviderPendingLogout,
} from "@ui/pages/model-providers/data.ts";
import { profileMeta } from "@ui/pages/model-providers/profile-meta.ts";
import {
  neighborOffset,
  reorderByArrow,
  startProfileRowDrag,
} from "@ui/pages/model-providers/profile-reorder.ts";
import { createPointerDrag } from "../../../core/adapters/pointer-drag";
import {
  accountCredits,
  createAccountUsage,
  usageFailure,
  usageTracks,
  type AccountUsageReading,
  type AccountUsageScope,
  type UsageAccount,
} from "./account-usage";
import { apiKeySource, configOrderBusyKey, profileIdentity } from "./profile-presentation";
import {
  needsOAuthSignIn,
  profileStatus,
  providerStatusCoversAccount,
  type StatusText,
} from "./status-presentation";

registerEnglishCatalog(registerSettingsEnglish);

/** The provider whose accounts report their own limits. */
const LIMITS_PROVIDER = "openai";
const DRAG_THRESHOLD_PX = 4;

type ProviderProfile = ModelProviderCard["profiles"][number];
type LogoutTarget = ModelProviderCard["logoutTargets"][number];

export type ProviderProfilesInput = {
  accountUsage?: AccountUsageScope | null;
  busy: Record<string, boolean>;
  logoutSaving?: Record<string, boolean>;
  canMutate: boolean;
  mutationBlockedReason: string | null;
  profileOrders: Record<string, string[]>;
  profileNamePreviews?: Readonly<Record<string, string>>;
  onProfileOrderChange: (cardId: string, provider: string, profileIds: string[] | null) => void;
  onClearConfigOrder: (cardId: string, provider: string) => void;
  onRenameProfile: (profileId: string, displayName: string) => Promise<boolean>;
  onRequestLogout: (pending: ModelProviderPendingLogout) => void;
  loginBusy?: boolean;
  canSignInAgain?: (provider: string, account: string) => boolean;
  onSignInAgain?: (provider: string, account: string) => void;
};

export type ProfileGroup = {
  provider: string;
  order: string[];
  lock: ModelProviderCard["profileOrderLocks"][string] | undefined;
  /** The order names every account once. */
  complete: boolean;
  stored: boolean;
  explicit: boolean;
  /** Why the order cannot be changed, or is only partly known. */
  explanation: string | null;
  profiles: ProviderProfile[];
};

export type ProfileRow = {
  profile: ProviderProfile;
  provider: string;
  identity: string;
  meta: string;
  /** From 1, when the order is known. */
  position: number | null;
  reorder: {
    label: string;
    /** Why it cannot be moved, or null. */
    blocked: string | null;
    enabled: boolean;
    /** Show a handle to drag. */
    grip: boolean;
    /** Show a list of positions, because the account is not part of the chart. */
    slots: readonly { profileId: string; label: string }[] | null;
  };
  status: StatusText | null;
  /** Null when the account does not report limits. */
  usage: AccountUsageReading | null;
  /** The limits are in the chart, so the row shows only the rest. */
  charted: boolean;
  /** The first API key also shows the action that replaces the key. */
  firstApiKey: boolean;
  /** Null when the account cannot be renamed. */
  rename: { draft: string | null; saving: boolean } | null;
  canSignInAgain: boolean;
  /** Null when the account cannot be signed out here. */
  logout: { disabled: boolean; account: LogoutTarget["oauthAccountActions"] | null } | null;
};

export function profileGroups(
  card: ModelProviderCard,
  drafts: Readonly<Record<string, string[]>>,
): ProfileGroup[] {
  const providerOf = (profile: ProviderProfile) =>
    card.profileProviderIds[profile.profileId] ?? card.id;
  return [...new Set(card.profiles.map(providerOf))].map((provider) => {
    const profiles = card.profiles.filter((profile) => providerOf(profile) === provider);
    const order = drafts[provider] ?? card.profileOrders[provider] ?? [];
    const remaining = new Map(profiles.map((profile) => [profile.profileId, profile]));
    const ordered = order.flatMap((profileId) => {
      const profile = remaining.get(profileId);
      remaining.delete(profileId);
      return profile ? [profile] : [];
    });
    const complete = order.length === profiles.length && ordered.length === profiles.length;
    const lock = card.profileOrderLocks[provider];
    const stored = card.profileOrderStoredProviders.includes(provider);
    return {
      provider,
      order,
      lock,
      complete,
      stored,
      explicit:
        drafts[provider] !== undefined || card.profileOrderExplicitProviders.includes(provider),
      explanation: orderExplanation(lock, complete, stored),
      profiles: [...ordered, ...remaining.values()],
    };
  });
}

function orderExplanation(lock: ProfileGroup["lock"], complete: boolean, stored: boolean) {
  if (lock) {
    return t(
      lock === "auth-config"
        ? "modelProviders.profiles.priorityManagedByAuth"
        : "modelProviders.profiles.priorityManagedByProvider",
    );
  }
  return complete
    ? null
    : t(
        stored
          ? "modelProviders.profiles.partialStoredOrder"
          : "modelProviders.profiles.partialOrder",
      );
}

/** The accounts of one provider card. Call it in the injection context of the card. */
export function createProviderProfiles(
  input: () => ProviderProfilesInput & { card: ModelProviderCard },
) {
  const groups = computed(() => profileGroups(input().card, input().profileOrders));
  const limitsGroup = computed(() => groups().find(({ provider }) => provider === LIMITS_PROVIDER));
  const limitsProfiles = computed(() =>
    input().accountUsage
      ? (limitsGroup()?.profiles ?? []).filter((profile) => profile.type !== "api_key")
      : [],
  );
  const limitsIds = computed(() => limitsProfiles().map((profile) => profile.profileId));
  const usage = createAccountUsage(() => {
    const scope = input().accountUsage;
    return scope ? { scope, profileIds: limitsIds() } : null;
  });
  const grouped = computed(() => limitsProfiles().length > 1);
  const expandedAccount = signal<string | null>(null);
  const drafts = linkedSignal<ReadonlySet<string>, ReadonlyMap<string, string>>({
    source: () => new Set(input().card.profiles.map((profile) => profile.profileId)),
    computation: (profileIds, previous) =>
      new Map([...(previous?.value ?? [])].filter(([profileId]) => profileIds.has(profileId))),
  });
  const setDraft = (profileId: string, name: string | null) =>
    drafts.update((current) => {
      const next = new Map(current);
      if (name === null) {
        next.delete(profileId);
      } else {
        next.set(profileId, name);
      }
      return next;
    });

  const rows = computed(() => {
    const view = input();
    const charted = grouped() ? new Set(limitsIds()) : new Set<string>();
    return groups().flatMap((group) =>
      group.profiles
        .filter(({ profileId }) => !charted.has(profileId) || profileId === expandedAccount())
        .map((profile) =>
          profileRow(view, group, profile, {
            charted: grouped() && group.provider === LIMITS_PROVIDER,
            usage: limitsIds().includes(profile.profileId) ? usage(profile.profileId) : null,
            draft: drafts().get(profile.profileId) ?? null,
          }),
        ),
    );
  });
  const accounts = computed(() => {
    const { card, profileNamePreviews } = input();
    return limitsProfiles().map((profile) => {
      const reading = usage(profile.profileId);
      const plan = profile.planLabel || reading.snapshot?.plan?.trim() || null;
      const name = profileIdentity(
        profile,
        card.profiles,
        profileNamePreviews?.[profile.profileId],
      );
      return {
        id: profile.profileId,
        name,
        reading,
        planLabel: profile.planLabel ?? null,
        plan,
        status: profileStatus(profile, card.catalogStatus === "auth-rejected", true),
      };
    });
  });
  const chart = computed(() => {
    const list: readonly UsageAccount[] = accounts();
    return grouped()
      ? {
          accounts: accounts(),
          loading: list.some(({ reading }) => reading.loading),
          tracks: usageTracks(list),
          credits: accountCredits(list),
          failures: list.flatMap(({ id, name, reading }) => {
            const message = usageFailure(reading);
            return message === null ? [] : [{ id, text: `${name}: ${message}` }];
          }),
        }
      : null;
  });

  const rowOf = (profileId: string) =>
    rows().find((candidate) => candidate.profile.profileId === profileId);
  const orderOf = (profileId: string) =>
    groups().find(({ profiles }) => profiles.some((profile) => profile.profileId === profileId))
      ?.order ?? [];
  const move = (profileId: string, targetId: string) => {
    const row = rowOf(profileId);
    if (row?.reorder.enabled && profileId !== targetId) {
      const { card, onProfileOrderChange } = input();
      onProfileOrderChange(
        card.id,
        row.provider,
        moveArrayEntry(orderOf(profileId), profileId, targetId),
      );
    }
  };
  const canReorderChart = computed(() => {
    const group = limitsGroup();
    return input().canMutate && group?.complete === true && !group.lock;
  });
  const rowDrag = createPointerDrag({ cancelOnEscape: true });
  let draggedRow: HTMLElement | undefined;

  return {
    groups,
    rows,
    chart,
    expandedAccount: expandedAccount.asReadonly(),
    explanations: computed(() => [
      ...new Set(groups().flatMap(({ explanation }) => (explanation ? [explanation] : []))),
    ]),
    /** Providers with a stored order that can be reset. */
    resettable: computed(() => input().card.profileOrderStoredProviders),
    /** Providers whose order is set in the config file, from where it can be removed. */
    configOrders: computed(() =>
      groups().flatMap(({ provider, lock }) =>
        lock === "auth-config"
          ? [
              {
                provider,
                disabled: !input().canMutate || input().busy[configOrderBusyKey(provider)] === true,
              },
            ]
          : [],
      ),
    ),
    toggleAccount: (profileId: string) =>
      expandedAccount.update((current) => (current === profileId ? null : profileId)),
    resetOrder(provider: string): void {
      const { canMutate, card, onProfileOrderChange } = input();
      if (canMutate) {
        onProfileOrderChange(card.id, provider, null);
      }
    },
    clearConfigOrder(provider: string): void {
      const { canMutate, busy, card, onClearConfigOrder } = input();
      if (canMutate && !busy[configOrderBusyKey(provider)]) {
        onClearConfigOrder(card.id, provider);
      }
    },
    move,
    /** For the handle of a row, whose siblings carry data-profile-id and data-profile-provider. */
    startRowDrag(event: PointerEvent, profileId: string, row: HTMLElement): void {
      rowDrag.cancel();
      draggedRow = row;
      startProfileRowDrag({
        event,
        canMove: rowOf(profileId)?.reorder.enabled === true,
        row,
        move: (targetId) => move(profileId, targetId),
        drag: rowDrag,
      });
    },
    /** For a row that leaves the page. The others go on. */
    releaseRow(row: HTMLElement): void {
      if (row === draggedRow) {
        rowDrag.cancel();
      }
    },
    moveRowByKey(event: KeyboardEvent, profileId: string): void {
      if (rowOf(profileId)?.reorder.enabled) {
        const order = orderOf(profileId);
        reorderByArrow(event, order, order.indexOf(profileId), "vertical", (targetId) =>
          move(profileId, targetId),
        );
      }
    },
    columns: createColumnReorder({
      ids: limitsIds,
      enabled: canReorderChart,
      reorder(ids) {
        const group = limitsGroup();
        if (group) {
          const charted = new Set(ids);
          const next = ids.values();
          const { card, onProfileOrderChange } = input();
          // API keys are not in the chart and keep their place.
          onProfileOrderChange(
            card.id,
            group.provider,
            group.order.map((id) => (charted.has(id) ? (next.next().value ?? id) : id)),
          );
        }
      },
    }),
    editName: (profileId: string, name: string) => setDraft(profileId, name),
    startRename(profileId: string): void {
      const row = rowOf(profileId);
      if (row?.rename && input().canMutate) {
        setDraft(profileId, row.profile.displayName ?? "");
      }
    },
    cancelRename: (profileId: string) => setDraft(profileId, null),
    /** Resolves to true when the name was saved, which closes the editor. */
    async saveRename(profileId: string): Promise<boolean> {
      const rename = rowOf(profileId)?.rename;
      if (rename?.draft == null || rename.saving) {
        return false;
      }
      const saved = await input().onRenameProfile(profileId, rename.draft);
      if (saved) {
        setDraft(profileId, null);
      }
      return saved;
    },
    signInAgain(profileId: string): void {
      const row = rowOf(profileId);
      const { canMutate, loginBusy, onSignInAgain } = input();
      if (row?.canSignInAgain && canMutate && !loginBusy) {
        onSignInAgain?.(row.provider, row.identity);
      }
    },
    /** Asks to sign out, or with `disconnect` to also end the session at the provider. */
    requestLogout(profileId: string, disconnect = false): void {
      const row = rowOf(profileId);
      const { card, onRequestLogout } = input();
      const target = logoutTarget(card, profileId);
      if (!row?.logout || row.logout.disabled || !target) {
        return;
      }
      const action = row.logout.account?.disconnect;
      if (disconnect && !action) {
        return;
      }
      onRequestLogout({
        cardId: card.id,
        label: row.identity,
        target: { provider: target.provider, profileIds: [profileId] },
        ...(disconnect
          ? { disconnect: { label: action?.label || t("modelProviders.disconnect.action") } }
          : {}),
      });
    },
  };
}

export type ProviderProfiles = ReturnType<typeof createProviderProfiles>;

function profileRow(
  view: ProviderProfilesInput & { card: ModelProviderCard },
  group: ProfileGroup,
  profile: ProviderProfile,
  state: { charted: boolean; usage: AccountUsageReading | null; draft: string | null },
): ProfileRow {
  const { card, canMutate } = view;
  const { profileId } = profile;
  const { order, lock, complete } = group;
  const identity = profileIdentity(profile, card.profiles);
  const index = order.indexOf(profileId);
  const several = order.length > 1;
  const slots = state.charted && profile.type === "api_key" && complete && !lock;
  const priority = (slot: number) =>
    t("modelProviders.profiles.priority", { position: String(slot + 1) });
  const target = logoutTarget(card, profileId);
  const accountActions =
    profile.type === "oauth" && profile.logoutSupported === true
      ? target?.oauthAccountActions
      : undefined;
  return {
    profile,
    provider: group.provider,
    identity,
    meta: profileMeta(profile),
    position: group.explicit && complete && index >= 0 ? index + 1 : null,
    reorder: {
      label: t("modelProviders.profiles.reorder", {
        account: identity,
        position: String(index + 1),
      }),
      blocked: canMutate ? group.explanation : view.mutationBlockedReason,
      enabled: canMutate && !lock && complete && several && index >= 0,
      grip: !state.charted && !lock && (complete || group.stored) && several,
      slots: slots ? order.map((id, slot) => ({ profileId: id, label: priority(slot) })) : null,
    },
    status:
      (state.charted && state.usage) || providerStatusCoversAccount(card)
        ? null
        : profileStatus(profile, card.catalogStatus === "auth-rejected", true),
    usage: state.usage,
    charted: state.charted && state.usage !== null,
    firstApiKey:
      profile.type === "api_key" &&
      card.profiles.find((candidate) => candidate.type === "api_key") === profile,
    rename: profile.renameSupported
      ? { draft: canMutate ? state.draft : null, saving: view.busy[`rename:${profileId}`] === true }
      : null,
    canSignInAgain:
      needsOAuthSignIn(profile) && view.canSignInAgain?.(group.provider, identity) === true,
    logout:
      target && (accountActions || profile.logoutSupported === true)
        ? {
            disabled:
              view.logoutSaving?.[card.id] === true ||
              !canMutate ||
              view.busy[`logout:${card.id}`] === true,
            account: accountActions ?? null,
          }
        : null,
  };
}

function logoutTarget(card: ModelProviderCard, profileId: string): LogoutTarget | undefined {
  return card.logoutTargets.find((target) => target.profileIds.includes(profileId));
}

/** Moves the columns of the chart by dragging or with the arrow keys. */
function createColumnReorder(options: {
  ids: () => string[];
  enabled: () => boolean;
  reorder: (ids: string[]) => void;
}) {
  const drag = createPointerDrag({ cancelOnEscape: true });
  const preview = signal<{ source: number; target: number; dx: number; pitch: number } | null>(
    null,
  );
  let suppressClick = false;
  const move = (source: string, target: string) => {
    const ids = options.ids();
    if (options.enabled() && source !== target && ids.includes(source) && ids.includes(target)) {
      options.reorder(moveArrayEntry(ids, source, target));
    }
  };
  return {
    enabled: options.enabled,
    /** The dragged column, or null. */
    grabbed: computed(() => preview()?.source ?? null),
    /** How far a column is moved while dragging, in CSS pixels. */
    offset(index: number): number {
      const current = preview();
      if (!current) {
        return 0;
      }
      return index === current.source
        ? current.dx
        : neighborOffset(index, current.source, current.target, current.pitch);
    },
    /** `event` comes from a cell of the track. Dropping outside `chart` moves nothing. */
    start(event: PointerEvent, source: number, chart: HTMLElement): void {
      suppressClick = false;
      const cell = event.currentTarget;
      if (
        !options.enabled() ||
        !event.isPrimary ||
        event.button !== 0 ||
        !(cell instanceof HTMLElement)
      ) {
        return;
      }
      const track = cell.parentElement;
      const [first, second] = track?.children ?? [];
      if (!track || !first || !second) {
        return;
      }
      const pitch = second.getBoundingClientRect().x - first.getBoundingClientRect().x;
      const ids = options.ids();
      let dragged = false;
      let target = source;
      const update = ({ clientX, clientY }: PointerEvent) => {
        const dx = clientX - event.clientX;
        if (!dragged && Math.abs(dx) < DRAG_THRESHOLD_PX) {
          return;
        }
        dragged = true;
        const { left, right } = track.getBoundingClientRect();
        const { top, bottom } = chart.getBoundingClientRect();
        const inside = clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
        target = inside
          ? Math.max(0, Math.min(ids.length - 1, source + Math.round(dx / pitch)))
          : source;
        preview.set({ source, target, pitch, dx });
      };
      const cleanup = () => {
        suppressClick = dragged;
        preview.set(null);
      };
      drag.start(event, cell, {
        move: update,
        cancel: cleanup,
        end(last) {
          update(last);
          cleanup();
          const from = ids[source];
          const to = ids[target];
          if (from !== undefined && to !== undefined) {
            move(from, to);
          }
        },
      });
    },
    moveByKey(event: KeyboardEvent, index: number): void {
      const ids = options.ids();
      const source = ids[index];
      if (options.enabled() && source !== undefined) {
        reorderByArrow(event, ids, index, "horizontal", (target) => move(source, target));
      }
    },
    /** False for the click that ends a drag. A click from the keyboard always counts. */
    acceptsClick: (event: MouseEvent) => event.detail === 0 || !suppressClick,
  };
}

export type AccountSummaryRow = {
  key: string;
  profile: ProviderProfile;
  identity: string;
  initials: string | null;
  meta: string;
  status: StatusText | null;
  /** The account can replace the one that failed. */
  canUse: boolean;
};

/** Accounts of the providers in a sign-in dialog, and where API keys come from. */
export function accountSummary(
  cards: readonly ModelProviderCard[],
  recoveryProvider?: string,
): { accounts: AccountSummaryRow[]; keySources: string[] } {
  const profiles = cards.flatMap((card) => card.profiles);
  return {
    accounts: cards.flatMap((card) =>
      card.profiles.map((profile) => {
        const provider = card.profileProviderIds[profile.profileId];
        const identity = profileIdentity(profile, profiles);
        return {
          key: JSON.stringify([card.id, provider, profile.profileId]),
          profile,
          identity,
          initials: profile.type === "oauth" ? profileInitials(identity) : null,
          meta: profileMeta(profile),
          status: profileStatus(profile, card.catalogStatus === "auth-rejected"),
          canUse:
            recoveryProvider !== undefined &&
            provider === recoveryProvider &&
            (profile.source === "saved" || profile.source === "inherited"),
        };
      }),
    ),
    keySources: [...new Set(cards.flatMap((card) => apiKeySource(card) ?? []))],
  };
}

function profileInitials(identity: string): string {
  const words = (identity.split("@")[0] ?? "").split(/[^a-z0-9]+/iu).filter(Boolean);
  const [first = ""] = words;
  const initials =
    words.length > 1 ? `${first[0] ?? ""}${words.at(-1)?.[0] ?? ""}` : first.slice(0, 2);
  return initials.toLocaleUpperCase() || "?";
}
