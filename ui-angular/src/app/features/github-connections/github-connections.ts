import { computed, DestroyRef, inject, signal, untracked } from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { hasOperatorAdminAccess, hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { listSelectableAgents } from "@ui/lib/agents/display.ts";
import {
  createAgentConfigEntryLookup,
  currentConfigObject,
} from "@ui/lib/config/config-state-model.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { storeSignal } from "../../core/state/store-signal";
import {
  createGitHubIdentityView,
  type GitHubIdentityView,
} from "../../pages/agents/state/github-identity-view";
import { createGitHubConnectionSetup } from "./github-connection-setup";
import {
  createGitHubError,
  createGitHubHealth,
  gitHubCredentialKind,
  gitHubDetails,
  type GitHubStatus,
} from "./github-identity-status";

export type GitHubSetupKey = "personal" | "system" | `agent:${string}`;
export type GitHubConnectionAgent = { id: string; name?: string; identity?: { name?: string } };
export type GitHubConnectionAction = {
  label: string;
  /** Names the account or agent that the short label leaves out. */
  ariaLabel: string;
  disabled: boolean;
  run: () => void;
};
/** The line below the title of a connection. */
export type GitHubConnectionSummary = {
  status: GitHubStatus;
  login: string | undefined;
  use: string | undefined;
};

type Access = { profileId: string | null; canRead: boolean; canAdmin: boolean };

function snapshotAccess(snapshot: ApplicationGatewaySnapshot): Omit<Access, "profileId"> {
  const auth = snapshot.hello?.auth ?? null;
  const canRead = Boolean(auth) && hasOperatorReadAccess(auth);
  return { canRead, canAdmin: canRead && hasOperatorAdminAccess(auth) };
}

/**
 * GitHub accounts of the signed-in person, of all agents, and of single agents. Create it in the
 * injection context of the component that shows it.
 */
export function createGitHubConnections(context: ApplicationContext) {
  const gateway = storeSignal(context.gateway, () => context.gateway.snapshot);
  const roster = storeSignal(context.agents, () => context.agents.state.agentsList?.agents ?? []);
  const config = storeSignal(context.runtimeConfig, () =>
    currentConfigObject(context.runtimeConfig.state),
  );
  const setupKey = signal<GitHubSetupKey | null>(null);
  // Survives a lost connection, so that drafts stay until the same person is back.
  const access = signal<Access>({ profileId: null, canRead: false, canAdmin: false });
  let snapshot: ApplicationGatewaySnapshot | null = null;
  let clientRevision = 0;
  const agentIdentities = new Map<string, GitHubIdentityView>();

  const authorizationSucceeded = () => setupKey.set(null);
  const runExternalMutation: ApplicationContext["runtimeConfig"]["runExternalMutation"] = (
    task,
    options,
  ) => context.runtimeConfig.runExternalMutation(task, options);
  const personal = createGitHubIdentityView({ authorizationSucceeded });
  const system = createGitHubIdentityView({ authorizationSucceeded, runExternalMutation });

  const common = (current: ApplicationGatewaySnapshot) => ({
    client: current.client,
    connected: current.phase === "connected" && current.selfUser !== undefined,
    permissionsReady: current.phase === "connected" && Boolean(current.hello),
    clientRevision,
  });
  function syncShared(identity: GitHubIdentityView, scope: "system" | "agent", agentId: string) {
    if (!snapshot) {
      return;
    }
    const { profileId, canAdmin } = untracked(access);
    identity.sync({
      ...common(snapshot),
      target: agentId
        ? {
            kind: "shared",
            scope,
            profileId,
            agentId,
            config: currentConfigObject(context.runtimeConfig.state),
          }
        : null,
      statusReadable: canAdmin,
      authorizable: canAdmin,
      configurable: canAdmin,
    });
    identity.ensureVerified();
  }
  function syncIdentities(): void {
    if (!snapshot) {
      return;
    }
    const { profileId, canRead } = untracked(access);
    const ownAccount = canRead && profileId !== null;
    personal.sync({
      ...common(snapshot),
      target: profileId ? { kind: "personal", profileId } : null,
      statusReadable: ownAccount,
      authorizable: ownAccount,
      configurable: false,
    });
    personal.ensureVerified();
    syncShared(system, "system", context.settingsAgentSelection.state.selectedId ?? "");
    agentIdentities.forEach((identity, id) => syncShared(identity, "agent", id));
  }
  function applySnapshot(next: ApplicationGatewaySnapshot): void {
    const previous = untracked(access);
    const nextProfileId = next.selfUser?.id ?? null;
    const clientChanged = !snapshot || snapshot.client !== next.client;
    const profileChanged = next.selfUser !== undefined && previous.profileId !== nextProfileId;
    const identityChanged = clientChanged || (next.phase === "connected" && profileChanged);
    if (
      clientChanged ||
      profileChanged ||
      !snapshot ||
      snapshot.phase !== next.phase ||
      snapshot.hello !== next.hello ||
      (snapshot.selfUser === undefined) !== (next.selfUser === undefined)
    ) {
      clientRevision += 1;
    }
    snapshot = next;
    const current = {
      profileId:
        identityChanged || (next.phase === "connected" && next.selfUser !== undefined)
          ? nextProfileId
          : previous.profileId,
      ...(identityChanged || next.phase === "connected"
        ? snapshotAccess(next)
        : { canRead: previous.canRead, canAdmin: previous.canAdmin }),
    };
    access.set(current);
    if (
      identityChanged ||
      (previous.canRead && !current.canRead) ||
      (previous.canAdmin && !current.canAdmin)
    ) {
      setupKey.set(null);
    }
    syncIdentities();
    if (current.canAdmin) {
      void context.runtimeConfig.ensureLoaded();
    }
  }
  const subscriptions = [
    context.gateway.subscribe(applySnapshot),
    context.agents.subscribe(syncIdentities),
    context.settingsAgentSelection.subscribe(syncIdentities),
    context.runtimeConfig.subscribe(syncIdentities),
  ];
  inject(DestroyRef).onDestroy(() => subscriptions.forEach((unsubscribe) => unsubscribe()));
  applySnapshot(context.gateway.snapshot);

  const account = computed(() => personal.read().personal);
  const connected = computed(() => account()?.state === "connected");
  const reconnectRequired = computed(() => {
    const current = account();
    return (
      current?.state === "unavailable" ||
      current?.refreshState === "expired" ||
      current?.refreshState === "failed"
    );
  });
  const systemIdentity = computed(
    () => system.read().status?.selected.identity ?? personal.read().system,
  );
  /** A read, change or sign-in of the personal or the shared account blocks all of them. */
  const locked = computed(() => {
    const current = gateway();
    return (
      current.phase !== "connected" ||
      current.selfUser === undefined ||
      [personal.read(), system.read()].some(
        (state) => state.loading || state.authorizationActive || state.busy,
      )
    );
  });

  function openSetup(next: GitHubSetupKey): void {
    // The live snapshot decides: access can end before this view hears of it.
    const live = context.gateway.snapshot;
    const allowed = live.phase === "connected" ? snapshotAccess(live) : null;
    if (
      untracked(locked) ||
      !(next === "personal" ? live.selfUser?.id && allowed?.canRead : allowed?.canAdmin)
    ) {
      return;
    }
    const open = untracked(setupKey);
    if (open === "personal") {
      personal.hidePatFallback();
    } else if (open === "system") {
      system.hidePatFallback();
    }
    setupKey.set(next);
  }
  function closeSetup(key: GitHubSetupKey): void {
    setupKey.update((open) => (open === key ? null : open));
  }
  function verifyAll(): void {
    for (const identity of [personal, system, ...agentIdentities.values()]) {
      void identity.verify();
    }
  }

  // Separate from the account states: those must not scan the agents or their settings again.
  const agentList = computed(() => listSelectableAgents(roster()));
  const changeSystemLabel = computed(() => {
    const current = config();
    if (!current) {
      return t("githubConnections.changeShort");
    }
    const entryFor = createAgentConfigEntryLookup(current);
    const count = agentList().filter(
      (agent) => !asOptionalRecord(entryFor(agent.id)?.tools)?.github,
    ).length;
    return count === 1
      ? t("githubConnections.changeSystemForOne")
      : t("githubConnections.changeSystemForMany", { count: String(count) });
  });

  const setupFor = (target: "personal" | "system", identity: GitHubIdentityView) => ({
    ...createGitHubConnectionSetup(identity),
    open: computed(() => setupKey() === target || identity.read().authorizationActive),
    /** Null while the connection is busy: then only the sign-in itself can be cancelled. */
    footer: computed(() =>
      locked()
        ? null
        : {
            hint: t(
              target === "personal"
                ? "githubConnections.personalSetupHint"
                : "githubConnections.systemSetupHint",
            ),
            close() {
              closeSetup(target);
              identity.hidePatFallback();
            },
          },
    ),
  });
  const retry = computed(() => ({ disabled: locked(), run: verifyAll }));

  const personalHealth = createGitHubHealth(() => null, personal.read);
  const personalSummary = computed<GitHubConnectionSummary>(() => {
    const signedIn = access().profileId !== null;
    const label = !signedIn
      ? "githubConnections.signInRequired"
      : reconnectRequired()
        ? "githubConnections.reconnectRequired"
        : connected()
          ? "githubConnections.connected"
          : "githubConnections.disconnected";
    return {
      status:
        signedIn && !account()
          ? personalHealth()
          : {
              kind: reconnectRequired() ? "warn" : connected() ? "ok" : "muted",
              label: t(label),
            },
      login: account()?.account?.login,
      use: signedIn ? t("githubConnections.personalUse") : undefined,
    };
  });
  const systemHealth = createGitHubHealth(systemIdentity, () =>
    access().canAdmin ? system.read() : personal.read(),
  );

  return {
    /** Null without anything to check. */
    verify: computed(() => {
      const { canRead, canAdmin, profileId } = access();
      return canRead && (profileId || canAdmin) ? retry() : null;
    }),
    help: computed(() => [
      { term: null, text: t("githubConnections.descriptionMore") },
      {
        term: t("githubConnections.mine"),
        text: t(
          access().profileId
            ? "githubConnections.personalDescription"
            : "githubConnections.unboundDescription",
        ),
      },
      { term: t("githubConnections.system"), text: t("githubConnections.systemDescription") },
      { term: t("githubConnections.agentsTitle"), text: t("githubConnections.agentsHelp") },
      { term: t("githubConnections.usage"), text: t("githubConnections.usageDescription") },
    ]),

    personal: {
      summary: personalSummary,
      change: computed<GitHubConnectionAction | null>(() => {
        const { profileId, canRead } = access();
        if (!profileId || !canRead) {
          return null;
        }
        const [ariaLabel, label] = !account()
          ? (["githubConnections.manage", "githubConnections.manageShort"] as const)
          : connected()
            ? (["githubConnections.changeMine", "githubConnections.changeShort"] as const)
            : (["githubConnections.connectMine", "githubConnections.connectShort"] as const);
        return {
          label: t(label),
          ariaLabel: t(ariaLabel),
          disabled: locked(),
          run: () => openSetup("personal"),
        };
      }),
      setup: setupFor("personal", personal),
      /** Offered inside the open setup. It asks for confirmation itself. */
      disconnect: computed(() =>
        !locked() && account() && account()?.state !== "disconnected" && access().canRead
          ? () => {
              closeSetup("personal");
              void personal.disconnect();
            }
          : null,
      ),
      conversationalPublishing: computed(() =>
        connected() && access().canRead
          ? {
              checked: account()?.allowConversationalPublishing === true,
              disabled: locked(),
              change: (enabled: boolean) => void personal.setConversationalPublishing(enabled),
            }
          : null,
      ),
      error: createGitHubError(personal.read),
      retry,
    },

    system: {
      summary: computed<GitHubConnectionSummary>(() => ({
        status: systemHealth(),
        login: systemIdentity()?.account?.login,
        use: t("githubConnections.systemUse"),
      })),
      details: computed(() => gitHubDetails(systemIdentity())),
      /** Null for people without admin access: show `adminManaged` instead. */
      change: computed<GitHubConnectionAction | null>(() =>
        access().canAdmin
          ? {
              label: changeSystemLabel(),
              ariaLabel: t("githubConnections.changeSystem"),
              disabled: locked() || !system.read().status,
              run: () => openSetup("system"),
            }
          : null,
      ),
      adminManaged: computed(() => t("githubConnections.adminManaged")),
      setup: setupFor("system", system),
      /** Offered inside the open setup: agents use the account of the operating system. */
      useNative: computed(() =>
        !locked() && access().canAdmin && system.read().status?.selected.configured
          ? () => void system.inherit()
          : null,
      ),
      error: createGitHubError(system.read),
      retry,
    },

    /** One row each, tracked by id. Empty without admin access. */
    agents: computed<readonly GitHubConnectionAgent[]>(() =>
      access().canAdmin ? agentList() : [],
    ),
    locked,
    setupKey: setupKey.asReadonly(),
    openSetup,
    closeSetup,
    runExternalMutation,
    register(agentId: string, identity: GitHubIdentityView): () => void {
      agentIdentities.set(agentId, identity);
      syncShared(identity, "agent", agentId);
      return () => {
        if (agentIdentities.get(agentId) === identity) {
          agentIdentities.delete(agentId);
        }
      };
    },
  };
}

export type GitHubConnections = ReturnType<typeof createGitHubConnections>;

/** The account of one agent. Create it in the injection context of the agent's row. */
export function createGitHubAgentConnection(
  connections: GitHubConnections,
  agent: () => GitHubConnectionAgent,
) {
  const agentId = untracked(agent).id;
  const key: GitHubSetupKey = `agent:${agentId}`;
  const identity = createGitHubIdentityView({
    authorizationSucceeded: () => connections.closeSetup(key),
    runExternalMutation: connections.runExternalMutation,
  });
  inject(DestroyRef).onDestroy(connections.register(agentId, identity));

  const name = computed(() => agent().identity?.name ?? agent().name ?? agent().id);
  const effective = computed(() => identity.read().status?.effective ?? null);
  const ownAccount = computed(() => identity.read().status?.selected.configured === true);
  const locked = computed(() => {
    const view = identity.read();
    return (
      connections.locked() || !view.status || view.loading || view.busy || view.authorizationActive
    );
  });
  const health = createGitHubHealth(effective, identity.read);
  const setup = createGitHubConnectionSetup(identity, () =>
    t("githubConnections.saveForAgent", { agent: name() }),
  );
  const openSetup = () => connections.openSetup(key);
  return {
    name,
    summary: computed<GitHubConnectionSummary>(() => {
      const facts = effective();
      return {
        status: health(),
        login: facts?.account?.login,
        use: !identity.read().status
          ? undefined
          : !ownAccount()
            ? t("githubConnections.usesShared")
            : facts
              ? t("githubConnections.ownAccountKind", { kind: gitHubCredentialKind(facts) })
              : t("githubConnections.ownAccount"),
      };
    }),
    actions: computed<GitHubConnectionAction[]>(() => {
      const disabled = locked();
      const label = { agent: name() };
      return ownAccount()
        ? [
            {
              label: t("githubConnections.changeShort"),
              ariaLabel: t("githubConnections.changeAgent", label),
              disabled,
              run: openSetup,
            },
            {
              label: t("agentTools.githubUseSystemNewRuns"),
              ariaLabel: t("githubConnections.useSharedFor", label),
              disabled,
              run() {
                connections.closeSetup(key);
                void identity.inherit();
              },
            },
          ]
        : [
            {
              label: t("githubConnections.giveOwnShort"),
              ariaLabel: t("githubConnections.giveOwn", label),
              disabled,
              run: openSetup,
            },
          ];
    }),
    setup: {
      ...setup,
      open: computed(() => connections.setupKey() === key || identity.read().authorizationActive),
      title: computed(() => t("githubConnections.agentSetupTitle", { agent: name() })),
      hint: computed(() => t("githubConnections.agentSetupHint", { agent: name() })),
      /** Null while a change or sign-in runs. */
      close: computed(() => {
        const view = identity.read();
        return view.busy || view.authorizationActive
          ? null
          : () => {
              connections.closeSetup(key);
              identity.hidePatFallback();
            };
      }),
    },
    error: createGitHubError(identity.read),
  };
}

export type GitHubAgentConnection = ReturnType<typeof createGitHubAgentConnection>;
