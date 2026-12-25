import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
  type Provider,
  type Signal,
} from "@angular/core";
import type {
  UserProfile,
  UsersPrefsGetResult,
  UsersSelfProfile,
  UsersSetAvatarResult,
  UsersSetDisplayNameResult,
} from "@openclaw/gateway-protocol";
import {
  GIT_COAUTHOR_ORGANIZATION_PREFERENCE_KEY,
  normalizeGitCoauthorOrganizationIdentity,
  type GitCoauthorOrganizationIdentity,
} from "@openclaw/gateway-protocol/schema/git-coauthor-identity";
import {
  GATEWAY_OWNER_PROFILE_ID,
  GIT_COAUTHOR_PREFERENCE_KEY,
  isGitCoauthorCreditEnabled,
  PR_ATTRIBUTION_PREFERENCE_KEY,
} from "@openclaw/gateway-protocol/schema/user-profile-constants";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import { userProfileDisplayName } from "@openclaw-src/shared/user-profile-display-name.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { ScopeUpgradeOwner } from "@ui/app/device-scope-upgrade-owner.runtime.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  claimControlUiAppOpen,
  claimControlUiSettingsOpen,
  classifyControlUiErrorOutcome,
  type ControlUiInteractionHandle,
} from "@ui/app/interaction-timing.ts";
import { hasOperatorSelfReadAccess } from "@ui/app/operator-access.ts";
import { currentThemeBranding, subscribeThemeBranding } from "@ui/app/theme-branding.ts";
import {
  invalidateUserPreferences,
  readCachedUserPreferences,
  saveUserPreferences,
} from "@ui/app/user-prefs-cache.ts";
import { loadUserPreferences } from "@ui/app/user-prefs-request.ts";
import { resolveCurrentSelfUser, type AuthenticatedUser } from "@ui/app/user-profile.ts";
import { registerProfileEnglish } from "@ui/i18n/locales/en-profile.ts";
import { resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { assertUploadsEnabled, uploadsEnabled } from "@ui/lib/uploads.ts";
import { configTargetIdFromHash } from "@ui/pages/config/route-data.ts";
import { processProfileAvatar, ProfileAvatarError } from "@ui/pages/profile/avatar-processing.ts";
import { userProfileAvatarUrl } from "@ui/pages/profile/profile-avatar-url.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { accessSummary, scopeUpgradeText } from "./access";
import { MODEL_ACCOUNTS_TARGET, type ModelAccountsTarget } from "./model-accounts.store";

registerEnglishCatalog(registerProfileEnglish);

type IdentityChange =
  | { kind: "display-name" }
  | { kind: "avatar"; file: File }
  | { kind: "git-coauthor" | "pr-attribution"; enabled: boolean };
type ChangeKind = IdentityChange["kind"];

type Connection = {
  client: GatewayBrowserClient | null;
  hello: ApplicationGatewaySnapshot["hello"] | undefined;
  connected: boolean;
  /** Connected, and the gateway said who this is, also when it is nobody. */
  ready: boolean;
  connecting: boolean;
  canRead: boolean;
  canWrite: boolean;
  /** Null until a gateway reported them. Kept while the connection is away. */
  scopes: readonly string[] | null;
};

type Attribution = {
  coauthor: boolean;
  organization: GitCoauthorOrganizationIdentity | undefined;
  pullRequests: boolean;
};

export type ProfilePagePhase = "offline" | "connecting" | "loading" | "ready";
export type ProfileIdentityPhase = "loading" | "unidentified" | "unavailable" | "profile";

const NOT_CONNECTED: Connection = {
  client: null,
  hello: undefined,
  connected: false,
  ready: false,
  connecting: false,
  canRead: false,
  canWrite: false,
  scopes: null,
};
const DEFAULT_ATTRIBUTION: Attribution = {
  coauthor: true,
  organization: undefined,
  pullRequests: false,
};
const AVATAR_ERRORS = {
  "too-large": "profilePage.identity.avatarErrors.tooLarge",
  "source-too-large": "profilePage.identity.avatarErrors.sourceTooLarge",
  "invalid-image": "profilePage.identity.avatarErrors.invalid",
} as const;

/** The signed-in person: name, avatar, attribution and access. Provide it on the profile page. */
@Injectable()
export class ProfileIdentityStore {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #connection = signal(NOT_CONNECTED);
  readonly #user = signal<AuthenticatedUser | null>(null);
  readonly #profile = signal<UsersSelfProfile | null>(null);
  readonly #displayName = signal("");
  readonly #attribution = signal(DEFAULT_ATTRIBUTION);
  readonly #loading = signal(false);
  readonly #saving = signal<ChangeKind | null>(null);
  /** The submitted change as the page shows it, until it settles or its page or connection ends. */
  readonly #submitted = signal<IdentityChange | null>(null);
  readonly #avatarPreview = signal<string | null>(null);
  readonly #identityError = signal<string | null>(null);
  readonly #readFailed = signal(false);
  readonly #attributionError = signal<string | null>(null);
  readonly #hash = signal(this.#context.router.getState().location.hash);
  readonly #targetListeners = new Set<() => void>();
  readonly #accountRefreshers = new Set<() => void>();
  #requestId = 0;
  #reading: Promise<void> = Promise.resolve();
  #refreshPending = false;
  #appOpen: ControlUiInteractionHandle | null = null;

  readonly #uploadsEnabled = storeSignal(
    this.#context.config,
    () => uploadsEnabled(this.#context.config),
    { equal: Object.is },
  );
  readonly #agents = storeSignal(this.#context.agents, () => this.#context.agents.state.agentsList);
  readonly #agentIdentities = storeSignal(
    this.#context.agentIdentity,
    () => this.#context.agentIdentity,
  );
  readonly #branding = storeSignal(
    { subscribe: subscribeThemeBranding },
    () => currentThemeBranding(),
    { equal: Object.is },
  );
  readonly #scopeUpgrade = storeSignal(
    this.#context.scopeUpgrade,
    () => this.#context.scopeUpgrade.state,
  );

  readonly user = this.#user.asReadonly();
  readonly profile = this.#profile.asReadonly();
  readonly displayName = this.#displayName.asReadonly();
  readonly loading = this.#loading.asReadonly();
  readonly identityError = this.#identityError.asReadonly();
  /** `identityError` is about reading the profile, so refresh() can help. */
  readonly readFailed = this.#readFailed.asReadonly();
  readonly #savingKind = computed(() => this.#submitted()?.kind ?? this.#saving());
  readonly busy = computed(() => this.#savingKind() ?? (this.#loading() ? "loading" : null));

  readonly phase = computed<ProfilePagePhase>(() => {
    const { client, connected, connecting, ready, scopes } = this.#connection();
    if (!(connected && client) && scopes === null && !this.#user()) {
      return connecting ? "connecting" : "offline";
    }
    return !this.#profile() && (this.#loading() || (connected && !ready)) ? "loading" : "ready";
  });
  readonly identityPhase = computed<ProfileIdentityPhase>(() => {
    if (this.#user() && this.#profile()) {
      return "profile";
    }
    const { connected, ready } = this.#connection();
    if (this.#loading() || (connected && !ready)) {
      return "loading";
    }
    return this.#user() ? "unavailable" : "unidentified";
  });
  /** Section named by the address, once it can be on the page. */
  readonly revealTargetId = computed(() =>
    this.phase() === "ready" ? configTargetIdFromHash(this.#hash()) : null,
  );
  /** Owns the gateway instead of being one of its people: no linked accounts, no co-author. */
  readonly isOwner = computed(() => this.#profile()?.id === GATEWAY_OWNER_PROFILE_ID);

  readonly canRefresh = computed(() => this.#connection().ready && this.#savingKind() === null);
  readonly canReconnect = computed(() => this.#savingKind() === null);
  readonly canEdit = computed(() => this.#connection().canWrite);
  /** Explains why the fields are locked, once the gateway said who this is. */
  readonly writeRequired = computed(() => this.#connection().ready && !this.canEdit());
  readonly canEditName = computed(
    () => this.canEdit() && (this.busy() === null || this.busy() === "display-name"),
  );
  readonly canSaveName = computed(
    () =>
      this.canEdit() &&
      this.busy() === null &&
      this.#displayName().trim() !== (this.#profile()?.displayName ?? ""),
  );
  readonly showAvatarUpload = computed(() => this.canEdit() && this.#uploadsEnabled());
  readonly avatar = computed(() => {
    const profile = this.#profile();
    const user = this.#user();
    if (!profile) {
      return null;
    }
    return {
      /** The chosen picture while it is sent. */
      preview: this.#avatarPreview(),
      url:
        (user?.id === profile.id && user.avatarUrl) ||
        this.#avatarUrl(profile.id, profile.updatedAt),
      name: this.#profileName(profile),
    };
  });

  /** The person, or the default agent when the gateway does not know who this is. */
  readonly hero = computed(() => {
    const user = this.#user();
    if (this.phase() !== "ready" && !user) {
      return null;
    }
    const { brandName } = this.#branding();
    if (user) {
      const name = user.name?.trim() || user.email || t("nav.owner");
      return { kind: "user" as const, user, name, handle: user.email ?? null, brandName };
    }
    const list = this.#agents();
    const id = list?.defaultId ?? "main";
    const row = list?.agents.find((agent) => agent.id === id) ?? { id };
    const identity = this.#agentIdentities().get(row.id);
    return {
      kind: "agent" as const,
      id: row.id,
      name: identity?.name?.trim() || row.identity?.name?.trim() || row.name?.trim() || row.id,
      handle: `@${row.id}`,
      avatar: resolveAgentAvatarUrl(row, identity),
      textAvatar: resolveAgentTextAvatar(row, identity),
      brandName,
    };
  });

  readonly attribution = computed(() => {
    const profile = this.#profile();
    if (!this.#user() || !profile) {
      return null;
    }
    const owner = this.isOwner();
    const busy = this.busy();
    const submitted = this.#submitted();
    const { coauthor, organization, pullRequests } = this.#attribution();
    const available = coauthorAvailable(profile, organization);
    const identity = organization ?? profile.gitCoauthorIdentity;
    const shown = (kind: ChangeKind, accepted: boolean) =>
      submitted?.kind === kind && "enabled" in submitted ? submitted.enabled : accepted;
    return {
      coauthor: {
        description: t(
          owner
            ? "profilePage.identity.ownerGitCoauthorDescription"
            : organization
              ? "profilePage.identity.gitCoauthorOrganization"
              : profile.gitCoauthorIdentity
                ? "profilePage.identity.gitCoauthorGithub"
                : available
                  ? "profilePage.identity.gitCoauthorShort"
                  : "profilePage.identity.gitCoauthorConfigure",
        ),
        identity: !owner && available && identity ? `${identity.name} <${identity.email}>` : null,
        checked: !owner && available && shown("git-coauthor", coauthor),
        disabled:
          !this.canEdit() || owner || !available || (busy !== null && busy !== "git-coauthor"),
        saving: busy === "git-coauthor",
      },
      pullRequests: {
        checked: shown("pr-attribution", pullRequests),
        disabled: !this.canEdit() || busy !== null,
      },
      error: this.#attributionError(),
    };
  });

  /** Null while it is not known who this is. */
  readonly access = computed(() => {
    const phase = this.phase();
    if (
      phase === "offline" ||
      phase === "connecting" ||
      (phase === "loading" && this.#user() !== null)
    ) {
      return null;
    }
    const { scopes } = this.#connection();
    const upgrade = this.#scopeUpgrade();
    return {
      summary: t(`profilePage.access.${accessSummary(scopes)}`),
      scopes,
      upgrade:
        upgrade.phase === "hidden" ? null : { state: upgrade, text: scopeUpgradeText(upgrade) },
    };
  });

  readonly modelAccountsTarget: ModelAccountsTarget = {
    read: () => ({
      gateway: this.#context.gateway.snapshot,
      identityId: this.#user()?.id ?? null,
      profileId: this.#profile()?.id ?? null,
      reconnect: new URLSearchParams(this.#context.router.getState().location.search).get(
        "reconnect",
      ),
    }),
    subscribe: (listener) => listen(this.#targetListeners, listener),
    subscribeRefresh: (listener) => listen(this.#accountRefreshers, listener),
    personLabel: () => {
      const profile = this.#profile();
      return profile
        ? this.#profileName(profile) || t("profilePage.modelAccounts.currentPerson")
        : null;
    },
  };

  constructor() {
    const { gateway, router, scopeUpgrade } = this.#context;
    scopeUpgrade.activate(ScopeUpgradeOwner);
    const stops = [
      router.subscribe(() => {
        this.#hash.set(router.getState().location.hash);
        this.#submitted.set(null);
        this.#notifyTarget();
      }),
      gateway.subscribe((snapshot) => this.#applySnapshot(snapshot)),
      gateway.subscribeEvents(({ event, payload }) => {
        if (
          event === "users.prefs.changed" ||
          (event === "sessions.changed" &&
            asOptionalRecord(payload)?.["reason"] === "profile-identity")
        ) {
          this.#refreshPublished();
        }
      }),
    ];
    this.#applySnapshot(gateway.snapshot);
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.#targetListeners.clear();
      this.#accountRefreshers.clear();
      this.#cancelAppOpen();
      this.#requestId += 1;
      this.#connection.set(NOT_CONNECTED);
    });
  }

  setDisplayName(value: string): void {
    this.#displayName.set(value);
  }

  saveDisplayName(): Promise<void> {
    return this.#submit({ kind: "display-name" });
  }

  async uploadAvatar(file: File): Promise<void> {
    if (this.showAvatarUpload()) {
      await this.#submit({ kind: "avatar", file });
    }
  }

  setGitCoauthor(enabled: boolean): Promise<void> {
    return this.#submit({ kind: "git-coauthor", enabled });
  }

  setPullRequestAttribution(enabled: boolean): Promise<void> {
    return this.#submit({ kind: "pr-attribution", enabled });
  }

  refresh(): void {
    const { client, ready } = this.#connection();
    if (!client || !ready || this.#saving() || this.#loading()) {
      return;
    }
    invalidateUserPreferences(client);
    this.#context.gateway.invalidateSelfProfile?.();
    this.#load();
    this.#accountRefreshers.forEach((refresh) => refresh());
  }

  reconnect(): void {
    if (this.canReconnect()) {
      this.#context.gateway.connect();
    }
  }

  requestAdminAccess(): void {
    this.#context.scopeUpgrade.request();
  }

  retryAdminAccess(): void {
    this.#context.scopeUpgrade.retry();
  }

  cancelAdminAccess(): void {
    this.#context.scopeUpgrade.cancel();
  }

  #notifyTarget(): void {
    [...this.#targetListeners].forEach((listener) => listener());
  }

  #profileName(profile: UserProfile): string | undefined {
    return userProfileDisplayName(profile.id, profile.displayName, profile.githubIdentity?.login);
  }

  #avatarUrl(profileId: string, revision: string | number): string | null {
    const { gateway, resourceBasePath } = this.#context;
    return userProfileAvatarUrl(
      gateway.connection.gatewayUrl,
      profileId,
      revision,
      resourceBasePath,
    );
  }

  #applySnapshot(snapshot: ApplicationGatewaySnapshot): void {
    const previous = this.#connection();
    const previousUser = this.#user();
    const { client, hello } = snapshot;
    const clientChanged = client !== previous.client;
    const connected = snapshot.phase === "connected";
    const ready = connected && snapshot.selfUser !== undefined;
    const canRead = hasOperatorSelfReadAccess(hello?.auth ?? null);
    const user = ready
      ? resolveCurrentSelfUser({ snapshotUser: snapshot.selfUser })
      : clientChanged
        ? null
        : previousUser;
    const connectionChanged =
      connected !== previous.connected ||
      ready !== previous.ready ||
      (connected && hello !== previous.hello);
    const personChanged =
      clientChanged ||
      user?.id !== previousUser?.id ||
      user?.identity?.id !== previousUser?.identity?.id ||
      (connected && previous.canRead && !canRead);
    const connection: Connection = {
      client,
      hello,
      connected,
      ready,
      connecting: snapshot.phase === "connecting" || snapshot.phase === "reconnecting",
      canRead: connected ? canRead : !clientChanged && previous.canRead,
      canWrite: ready && canRead,
      scopes: connected || clientChanged ? (hello?.auth?.scopes ?? null) : previous.scopes,
    };
    this.#connection.set(connection);
    this.#user.set(user);
    if (personChanged || connectionChanged) {
      this.#cancelAppOpen();
      this.#requestId += 1;
      this.#loading.set(false);
      this.#saving.set(null);
      this.#submitted.set(null);
      this.#avatarPreview.set(null);
      this.#clearIdentityError();
      this.#attributionError.set(null);
    }
    let settled = false;
    if (personChanged) {
      settled = this.#adoptCachedProfile(connection);
    } else if (connectionChanged) {
      // The next sign-in decides which address this connection has.
      this.#profile.update((profile) =>
        profile?.ssoEmail ? { ...profile, ssoEmail: undefined } : profile,
      );
    }
    this.#notifyTarget();
    if (!ready || !client) {
      return;
    }
    if (settled) {
      this.#finishOpen();
    } else if (personChanged || connectionChanged) {
      this.#load();
    }
    const { agents, agentIdentity } = this.#context;
    void agents.ensureList().then((list) => {
      if (list) {
        void agentIdentity.ensure([list.defaultId]);
      }
    });
  }

  /** True when nothing has to be read. */
  #adoptCachedProfile({ client, ready, canRead }: Connection): boolean {
    const profile =
      ready && client && canRead ? (this.#context.gateway.readSelfProfile?.() ?? null) : null;
    this.#profile.set(profile);
    this.#displayName.set(profile?.displayName ?? "");
    this.#attribution.set(DEFAULT_ATTRIBUTION);
    const preferences =
      profile &&
      client &&
      readCachedUserPreferences(client, profile.id, preferenceKeys(profile.id));
    if (!preferences) {
      return false;
    }
    this.#attribution.set(readAttribution(profile, preferences));
    return true;
  }

  #refreshPublished(): void {
    const { client } = this.#connection();
    if (client) {
      invalidateUserPreferences(client);
    }
    if (this.#saving()) {
      this.#refreshPending = true;
      return;
    }
    this.#requestId += 1;
    this.#loading.set(false);
    this.#load();
  }

  #load(): void {
    const { client, connected, ready, canRead } = this.#connection();
    if (!client || !ready || !canRead || this.#loading()) {
      if (connected && (!canRead || this.#profile())) {
        this.#finishOpen();
      }
      return;
    }
    this.#refreshPending = false;
    const profile = this.#profile();
    const draft = this.#displayName();
    const keepDraft = profile !== null && draft.trim() !== (profile.displayName ?? "");
    this.#loading.set(true);
    this.#clearIdentityError();
    this.#attributionError.set(null);
    this.#reading = this.#read(client, ++this.#requestId, keepDraft ? draft : null);
  }

  async #read(client: GatewayBrowserClient, requestId: number, draft: string | null) {
    const isCurrent = () => requestId === this.#requestId;
    const settingsOpen = claimControlUiSettingsOpen();
    if (!settingsOpen) {
      this.#appOpen ??= claimControlUiAppOpen();
    }
    let outcome: "ok" | "error" | "timeout" = "ok";
    let error = this.#identityError;
    try {
      const profile = await this.#context.gateway.loadSelfProfile();
      if (!isCurrent()) {
        return;
      }
      this.#profile.set(profile);
      if (!profile) {
        return;
      }
      error = this.#attributionError;
      this.#displayName.set(draft ?? profile.displayName ?? "");
      this.#attribution.update((current) => ({
        ...DEFAULT_ATTRIBUTION,
        organization: current.organization,
      }));
      this.#notifyTarget();
      this.#finishAppOpen("ok");
      const preferences = await loadUserPreferences(client, profile.id, {
        keys: preferenceKeys(profile.id),
      });
      if (isCurrent()) {
        this.#attribution.set(readAttribution(profile, preferences));
      }
    } catch (cause) {
      if (isCurrent()) {
        outcome = classifyControlUiErrorOutcome(cause) ?? "error";
        error.set(formatUiError(cause, t("profilePage.identity.profileUnavailable")));
        this.#readFailed.set(error === this.#identityError);
      }
    } finally {
      if (isCurrent()) {
        this.#loading.set(false);
        this.#notifyTarget();
        settingsOpen?.finish(outcome);
        this.#finishAppOpen(outcome);
      } else {
        settingsOpen?.cancel();
      }
    }
  }

  async #submit(change: IdentityChange): Promise<void> {
    const { client, canWrite } = this.#connection();
    const profile = this.#profile();
    if (
      !client ||
      !profile ||
      !canWrite ||
      this.#saving() ||
      this.#loading() ||
      (change.kind === "git-coauthor" &&
        (this.isOwner() || !coauthorAvailable(profile, this.#attribution().organization)))
    ) {
      return;
    }
    const requestId = this.#requestId;
    const isCurrent = () => client === this.#connection().client && requestId === this.#requestId;
    this.#saving.set(change.kind);
    this.#submitted.set(change);
    this.#clearIdentityError();
    this.#attributionError.set(null);
    let reading: Promise<void> | undefined;
    try {
      const reload = await this.#save(change, client, profile, isCurrent);
      if (isCurrent()) {
        this.#endSave();
        if (reload || this.#refreshPending) {
          this.#load();
          reading = this.#reading;
        }
        if (reload === "conflict") {
          this.#submitted.set(null);
          this.#attributionError.set(t("profilePage.identity.gitCoauthorChanged"));
        }
      }
    } catch (cause) {
      if (isCurrent()) {
        this.#endSave();
        if (this.#refreshPending) {
          this.#load();
        }
        const error = "enabled" in change ? this.#attributionError : this.#identityError;
        error.set(
          cause instanceof ProfileAvatarError
            ? t(AVATAR_ERRORS[cause.code])
            : formatUiError(cause, t("profilePage.identity.profileUnavailable")),
        );
      }
    }
    await reading;
    this.#submitted.update((current) => (current === change ? null : current));
  }

  #endSave(): void {
    this.#saving.set(null);
    this.#avatarPreview.set(null);
    this.#notifyTarget();
  }

  /** What to read after the change: nothing, the profile, or who replaced the credit meanwhile. */
  async #save(
    change: IdentityChange,
    client: GatewayBrowserClient,
    profile: UsersSelfProfile,
    isCurrent: () => boolean,
  ): Promise<"profile" | "conflict" | null> {
    const { config, gateway } = this.#context;
    switch (change.kind) {
      case "display-name": {
        const result = await client.request<UsersSetDisplayNameResult>("users.setDisplayName", {
          profileId: profile.id,
          displayName: this.#displayName().trim() || null,
        });
        if (isCurrent()) {
          this.#adoptSavedProfile(result.profile, null);
          gateway.updateSelfUser?.({ name: this.#profileName(result.profile) });
        }
        return "profile";
      }
      case "avatar": {
        assertUploadsEnabled(config);
        const draft = this.#displayName();
        const user = this.#user();
        const previousUrl = user?.id === profile.id ? user.avatarUrl : undefined;
        const avatar = await processProfileAvatar(change.file);
        if (!isCurrent()) {
          return null;
        }
        assertUploadsEnabled(config);
        this.#avatarPreview.set(`data:${avatar.mime};base64,${avatar.avatarBase64}`);
        const result = await client.request<UsersSetAvatarResult>("users.setAvatar", {
          profileId: profile.id,
          mime: avatar.mime,
          avatarBase64: avatar.avatarBase64,
        });
        if (isCurrent()) {
          this.#adoptSavedProfile(
            result.profile,
            draft.trim() === (profile.displayName ?? "") ? null : draft,
          );
          const avatarUrl = this.#avatarUrl(result.profile.id, result.avatarRevision);
          const current = this.#user();
          const published = current?.id === result.profile.id && current.avatarUrl !== previousUrl;
          if (avatarUrl && !published) {
            gateway.updateSelfUser?.({ avatarUrl });
          }
        }
        return "profile";
      }
      case "git-coauthor":
      case "pr-attribution": {
        const coauthor = change.kind === "git-coauthor";
        const result = await saveUserPreferences(client, {
          entries: {
            [coauthor ? GIT_COAUTHOR_PREFERENCE_KEY : PR_ATTRIBUTION_PREFERENCE_KEY]:
              change.enabled,
          },
          // Consent only counts for the credit that was on screen.
          ...(coauthor && change.enabled
            ? {
                expectedEntries: {
                  [GIT_COAUTHOR_ORGANIZATION_PREFERENCE_KEY]:
                    this.#attribution().organization ?? null,
                },
              }
            : {}),
        });
        if (result.status === "conflict" && coauthor) {
          return "conflict";
        }
        if (result.status !== "ok") {
          throw new Error(t("profilePage.identity.profileUnavailable"));
        }
        if (isCurrent()) {
          this.#attribution.update((current) => ({
            ...current,
            [coauthor ? "coauthor" : "pullRequests"]: change.enabled,
          }));
        }
        return null;
      }
    }
  }

  #adoptSavedProfile(saved: UserProfile, draft: string | null): void {
    this.#profile.update((current) =>
      current?.id === saved.id
        ? {
            ...saved,
            gitCoauthorAvailable: saved.gitCoauthorAvailable ?? current.gitCoauthorAvailable,
            gitCoauthorIdentity: saved.gitCoauthorIdentity ?? current.gitCoauthorIdentity,
            ssoEmail: current.ssoEmail,
          }
        : saved,
    );
    this.#displayName.set(draft ?? saved.displayName ?? "");
    this.#context.gateway.invalidateSelfProfile?.();
  }

  #clearIdentityError(): void {
    this.#identityError.set(null);
    this.#readFailed.set(false);
  }

  #cancelAppOpen(): void {
    this.#appOpen?.cancel();
    this.#appOpen = null;
  }

  #finishAppOpen(outcome: "ok" | "error" | "timeout"): void {
    const timing = this.#appOpen;
    this.#appOpen = null;
    timing?.finish(outcome);
  }

  #finishOpen(): void {
    const settingsOpen = claimControlUiSettingsOpen();
    if (settingsOpen) {
      settingsOpen.finish("ok");
      return;
    }
    this.#appOpen ??= claimControlUiAppOpen();
    this.#finishAppOpen("ok");
  }
}

/** The identity store, also as the person whose model accounts the page manages. */
export function provideProfileIdentity(): Provider[] {
  return [
    ProfileIdentityStore,
    {
      provide: MODEL_ACCOUNTS_TARGET,
      useFactory: () => inject(ProfileIdentityStore).modelAccountsTarget,
    },
  ];
}

function listen(listeners: Set<() => void>, listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function preferenceKeys(profileId: string): string[] {
  return profileId === GATEWAY_OWNER_PROFILE_ID
    ? [PR_ATTRIBUTION_PREFERENCE_KEY]
    : [
        GIT_COAUTHOR_PREFERENCE_KEY,
        PR_ATTRIBUTION_PREFERENCE_KEY,
        GIT_COAUTHOR_ORGANIZATION_PREFERENCE_KEY,
      ];
}

function coauthorAvailable(
  profile: UsersSelfProfile,
  organization: GitCoauthorOrganizationIdentity | undefined,
): boolean {
  return organization !== undefined || profile.gitCoauthorAvailable !== false;
}

function readAttribution(profile: UsersSelfProfile, preferences: UsersPrefsGetResult): Attribution {
  const entries = preferences.status === "ok" ? preferences.entries : {};
  const organization = normalizeGitCoauthorOrganizationIdentity(
    entries[GIT_COAUTHOR_ORGANIZATION_PREFERENCE_KEY],
  );
  const consent = entries[GIT_COAUTHOR_PREFERENCE_KEY];
  return {
    organization,
    coauthor:
      profile.id !== GATEWAY_OWNER_PROFILE_ID &&
      preferences.status === "ok" &&
      coauthorAvailable(profile, organization) &&
      (organization ? consent === true : isGitCoauthorCreditEnabled(consent)),
    pullRequests: entries[PR_ATTRIBUTION_PREFERENCE_KEY] === true,
  };
}
