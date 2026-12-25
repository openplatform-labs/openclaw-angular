import { computed, type Injector, signal } from "@angular/core";
import type { UsersMentionableParams, UsersMentionableResult } from "@openclaw/gateway-protocol";
import { userProfileDisplayName } from "@openclaw-src/shared/user-profile-display-name.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { selectApplicationSession } from "@ui/app/agent-selection.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import {
  observePersonActivityData,
  type PersonActivityData,
} from "@ui/components/person-activity-data.ts";
import { personActivityRouting } from "@ui/components/person-activity-link.ts";
import type { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { createPresenceActivityLifecycle } from "@ui/lib/presence-activity-lifecycle.ts";
import {
  presenceMatchesProfile,
  projectPresencePayload,
  type PresenceViewer,
} from "@ui/lib/presence-users.ts";
import { profileAvatarUrl, profileDirectory } from "@ui/lib/profile-directory.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import {
  prepareSessionNavigationHandoff,
  runSessionNavigationIntent,
} from "@ui/lib/sessions/navigation-handoff.ts";
import { resolveSessionPreferredFace } from "@ui/lib/sessions/route-navigation.ts";
import {
  isUiGlobalScopeConfigured,
  resolveUiConfiguredMainKey,
  resolveUiDefaultAgentId,
} from "@ui/lib/sessions/session-key.ts";
import type { createPortaledHovercardOwner } from "../floating/portaled-hovercard";
import { mountPersonActivityCard, type PersonCardState } from "./person-activity-hovercard";

/** Port of ui/src/components/solid/person-reference.runtime.ts. Loads with the first card. */

const FRESH_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const TIMEOUT_MS = 15_000;
const MAX_READS = 16;
type PeopleRead = { expiresAt: number; read: Promise<UsersMentionableResult | null> };
const readsByConnection = new WeakMap<object, Map<string, PeopleRead>>();

/** The people whom a guest may mention. The answer is kept as long as the connection. */
function readMentionablePeople(
  hello: object,
  client: GatewayBrowserClient,
  params: UsersMentionableParams,
): Promise<UsersMentionableResult | null> {
  let reads = readsByConnection.get(hello);
  if (!reads) {
    reads = new Map();
    readsByConnection.set(hello, reads);
  }
  const key = JSON.stringify(params);
  const cached = reads.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.read;
  }
  reads.delete(key);
  const [oldest] = reads.keys();
  if (oldest !== undefined && reads.size >= MAX_READS) {
    reads.delete(oldest);
  }
  const entry: PeopleRead = {
    expiresAt: Number.POSITIVE_INFINITY,
    read: client
      .request<UsersMentionableResult>("users.mentionable", params, { timeoutMs: TIMEOUT_MS })
      .then(
        (result) => {
          entry.expiresAt = Date.now() + FRESH_MS;
          return result;
        },
        () => {
          entry.expiresAt = Date.now() + RETRY_MS;
          return null;
        },
      ),
  };
  reads.set(key, entry);
  return entry.read;
}

export type PersonReferenceCardOptions = {
  readonly host: HTMLElement;
  readonly card: HTMLDivElement;
  readonly context: ApplicationContext | undefined;
  readonly profileId: () => string;
  /** A signal: the card shows a changed name. */
  readonly label: () => string;
  readonly connection: ReturnType<typeof createGatewayConnectionLifecycle>;
  readonly portal: ReturnType<typeof createPortaledHovercardOwner>;
  readonly close: () => void;
  readonly injector: Injector;
};

/** Finds out who is mentioned and keeps their card up to date. Returns how to remove it. */
export function mountPersonReferenceCard(options: PersonReferenceCardOptions): () => void {
  const { host, card, context, profileId, label, connection, portal, close } = options;
  /** Undefined while it loads, null when there is no such person. */
  const person = signal<PresenceViewer | null | undefined>(
    context && connection.capture() ? undefined : null,
  );
  const data = signal<PersonActivityData | undefined>(undefined);
  const revision = signal(0);
  let guest: PresenceViewer["identity"];
  let activity: ReturnType<typeof observePersonActivityData> | undefined;

  const refresh = () => {
    if (portal.card === card) {
      portal.renderContents(card, () => {
        data.set(activity?.data);
        revision.update((value) => value + 1);
      });
      activeUntil.sync();
    }
  };
  const activeUntil = createPresenceActivityLifecycle(() => {
    const profile = context && profileDirectory(context.gateway).get(profileId());
    const identity = profile ? { type: "profile" as const, id: profile.id } : guest;
    return projectPresencePayload(activity?.data?.presencePayload).users.filter((user) =>
      presenceMatchesProfile(user, identity),
    );
  }, refresh);

  async function loadPerson(app: ApplicationContext): Promise<void> {
    const scope = connection.capture();
    const requestedId = profileId();
    if (!scope) {
      return;
    }
    let found: PresenceViewer | null = null;
    try {
      const directory = profileDirectory(app.gateway);
      await directory.load(true);
      const profile = directory.get(requestedId);
      if (profile) {
        const { id, displayName, githubIdentity, isGuest } = profile;
        found = {
          id,
          identity: { type: "profile", id },
          name:
            userProfileDisplayName(id, displayName, githubIdentity?.login) ||
            t("presence.card.person"),
          avatarUrl: profileAvatarUrl(profile),
          isGuest,
          watchedSessions: [],
        };
      } else if (!directory.result) {
        found = await findForGuest(app, scope.client, requestedId);
      }
    } catch {
      // The card says that nobody could be loaded.
    }
    if (portal.card === card && profileId() === requestedId && connection.isCurrent(scope)) {
      person.set(found);
      activeUntil.sync();
    }
  }

  /** A guest may not read the directory, but the names they may mention. */
  async function findForGuest(
    app: ApplicationContext,
    client: GatewayBrowserClient,
    requestedId: string,
  ): Promise<PresenceViewer | null> {
    const sessionKey =
      host.closest<HTMLElement>("[data-chat-session-key]")?.dataset["chatSessionKey"];
    const { snapshot } = app.gateway;
    const { hello, selfUser } = snapshot;
    if (!hello || (!sessionKey && hasOperatorReadAccess(hello.auth ?? null))) {
      return null;
    }
    const name = label().replace(/^@/u, "").trim();
    const query = name.slice(0, 128);
    let params: UsersMentionableParams | undefined;
    if (sessionKey) {
      params = { sessionKey, query };
    } else if (
      readSessionMethodAccess(snapshot, { method: "sessions.create", sessionScope: true }).allowed
    ) {
      const { agentsList } = app.agents.state;
      const agentId =
        app.agentSelection.state.selectedId ?? resolveUiDefaultAgentId({ agentsList, hello });
      params = { agentId, query };
    }
    const people =
      params && selfUser?.identity?.id !== requestedId
        ? await readMentionablePeople(hello, client, params)
        : null;
    const user = people?.users.find((candidate) => candidate.profileId === requestedId);
    guest = { type: "profile", id: requestedId };
    return {
      id: requestedId,
      identity: guest,
      name: user?.displayName || name || t("presence.card.person"),
      avatarUrl: user?.avatarUrl,
      watchedSessions: [],
    };
  }

  const state = computed((): PersonCardState => {
    revision();
    const known = person();
    if (!known || !context) {
      return { status: known === undefined ? "loading" : "unavailable", name: label() };
    }
    const sessionData = data();
    const payload = sessionData?.presencePayload;
    const presence = projectPresencePayload(payload).users.find((user) =>
      presenceMatchesProfile(user, known.identity),
    );
    const defaults = {
      agentsList: context.agents.state.agentsList,
      hello: context.gateway.snapshot.hello,
    };
    return {
      user: {
        ...known,
        name: presence?.name ?? known.name,
        avatarUrl: presence?.avatarUrl ?? known.avatarUrl,
        isGuest: presence?.isGuest ?? known.isGuest,
        watchedSessions: presence?.watchedSessions ?? [],
        entries: presence?.entries ?? (payload ? [] : undefined),
      },
      ariaName: known.name,
      sessionData,
      watchAgentId: resolveUiDefaultAgentId(defaults),
      mainKey: resolveUiConfiguredMainKey(defaults),
      globalScope: isUiGlobalScopeConfigured(defaults),
      routing: personActivityRouting(context, close),
      openSession: (row, agentId, navigation) => {
        const { client, hello } = context.gateway.snapshot;
        const route = context.router.getState().location;
        const face = resolveSessionPreferredFace(row);
        if (!connection.capture()) {
          return;
        }
        close();
        runSessionNavigationIntent(host, {
          agentId,
          face,
          sessionKey: row.key,
          commit: () => {
            const { snapshot } = context.gateway;
            if (
              context.router.getState().location !== route ||
              snapshot.phase !== "connected" ||
              snapshot.client !== client ||
              snapshot.hello !== hello
            ) {
              return false;
            }
            prepareSessionNavigationHandoff(context.gateway, navigation.pathname, row.key);
            context.navigate(face, navigation);
            selectApplicationSession({
              selection: context.agentSelection,
              gateway: context.gateway,
              sessionKey: row.key,
              agentId,
            });
            return true;
          },
        });
      },
    };
  });

  if (context) {
    activity = observePersonActivityData(context, refresh);
    data.set(activity.data);
    void loadPerson(context);
  }
  activeUntil.connect();
  const unmount = mountPersonActivityCard(card, state, options.injector, () => portal.position());
  portal.position();
  return () => {
    activeUntil.disconnect();
    activity?.dispose();
    unmount();
  };
}
