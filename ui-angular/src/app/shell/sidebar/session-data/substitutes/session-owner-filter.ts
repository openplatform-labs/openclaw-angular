import { DestroyRef, effect, untracked, type Injector } from "@angular/core";
import { gatewayCredentialScope } from "@openclaw/gateway-client/browser";
import type { SessionsListResult } from "@ui/api/types.ts";
import { readBootRecordProfileId } from "@ui/app/boot-record.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { isRestrictedSessionGuest } from "@ui/app/operator-access.ts";
import {
  loadStoredSidebarSessionOwnerFilter,
  storeSidebarSessionOwnerFilter,
  type SidebarSessionOwnerFilter,
} from "@ui/components/app-sidebar-session-types.ts";
import { adapterInjector } from "../../../../core/adapters/owner-context";

/**
 * Substitute for ui/src/components/session-owner-filter.ts. The class is that of the source; the
 * query runs in an Angular effect.
 */

type ScopedFilter = SidebarSessionOwnerFilter & { scope: string | null };

/** Whose sessions the sidebar lists, stored per Gateway and signed-in profile. */
export class SessionOwnerFilter {
  private value: ScopedFilter = { ownerId: null, involvingMe: false, scope: null };
  private userIntent = false;
  /** Presentation scope in which the user chose before the Gateway named the profile. */
  private unscopedChoiceScope?: number;
  private ownerFacet: { agentId: string; multiple: boolean } | null = null;

  constructor(
    private readonly getGateway: () => ApplicationGateway | undefined,
    private readonly notify: () => void,
  ) {}

  get selfUserId(): string | undefined {
    const gateway = this.getGateway();
    return gateway && (resolvedProfileId(gateway) ?? rememberedProfileId(gateway));
  }

  /** The Gateway has several people, and none of the known facts says who this one is. */
  get awaitingProfile(): boolean {
    const gateway = this.getGateway();
    return (
      gateway !== undefined &&
      profileUnresolved(gateway) &&
      !this.selfUserId &&
      this.unscopedChoiceScope !== gatewayPresentationScope(gateway).key
    );
  }

  read(): ScopedFilter {
    const gateway = this.getGateway();
    const selfUserId = this.selfUserId;
    const scope =
      gateway && selfUserId ? JSON.stringify([gateway.connection.gatewayUrl, selfUserId]) : null;
    const retired =
      this.unscopedChoiceScope !== undefined &&
      this.unscopedChoiceScope !== (gateway && gatewayPresentationScope(gateway).key);
    if (scope === this.value.scope && !retired) {
      return this.value;
    }
    // A choice made before the profile was known now belongs to that profile.
    this.value =
      this.value.scope === null && this.unscopedChoiceScope !== undefined && !retired
        ? { ...this.value, scope }
        : { ...storedFilter(gateway, selfUserId), scope };
    this.unscopedChoiceScope = undefined;
    this.userIntent = false;
    this.ownerFacet = null;
    return this.value;
  }

  hasMultipleOwners(agentId: string): boolean {
    this.read();
    return this.ownerFacet?.agentId === agentId && this.ownerFacet.multiple;
  }

  observeOwnerFacet(agentId: string, owners: SessionsListResult["owners"]): void {
    this.read();
    if (owners === undefined) {
      return;
    }
    const selfUserId = this.selfUserId;
    this.ownerFacet = {
      agentId,
      multiple: owners.some((owner) => owner.type !== "human" || owner.id !== selfUserId),
    };
  }

  /** Whether the user, rather than a profile change, set the filter since the last call. */
  takeUserIntent(): boolean {
    const intent = this.userIntent;
    this.userIntent = false;
    return intent;
  }

  set(ownerId: string | null, involvingMe = false): void {
    this.read();
    this.value = {
      ownerId: involvingMe ? null : ownerId?.trim() || null,
      involvingMe,
      scope: this.value.scope,
    };
    this.userIntent = true;
    const gateway = this.getGateway();
    const selfUserId = gateway && resolvedProfileId(gateway);
    if (gateway && selfUserId) {
      storeSidebarSessionOwnerFilter(gateway.connection.gatewayUrl, selfUserId, this.value);
    } else if (gateway && profileUnresolved(gateway)) {
      this.unscopedChoiceScope = gatewayPresentationScope(gateway).key;
    }
    this.notify();
  }
}

function storedFilter(
  gateway: ApplicationGateway | undefined,
  selfUserId: string | undefined,
): SidebarSessionOwnerFilter {
  if (!gateway || !selfUserId) {
    return { ownerId: null, involvingMe: false };
  }
  const auth = gateway.snapshot.phase === "connected" ? gateway.snapshot.hello?.auth : undefined;
  return loadStoredSidebarSessionOwnerFilter(gateway.connection.gatewayUrl, selfUserId, {
    guest:
      typeof auth?.profileActivityViewerId === "string" || isRestrictedSessionGuest(auth ?? null),
  });
}

function resolvedProfileId(gateway: ApplicationGateway): string | undefined {
  if (gateway.snapshot.phase === "connected") {
    const viewerId = gateway.snapshot.hello?.auth?.profileActivityViewerId;
    if (viewerId !== undefined) {
      return viewerId ?? undefined;
    }
  }
  return gatewayPresentationScope(gateway).displayUser?.id.trim();
}

let remembered: { key: string; profileId: string | undefined } | undefined;

/** The profile that this browser last used with the same credentials, from the boot record. */
function rememberedProfileId(gateway: ApplicationGateway): string | undefined {
  const recoveryScope = profileUnresolved(gateway) && gateway.snapshot.hello?.auth?.recoveryScope;
  if (!recoveryScope) {
    remembered = undefined;
    return undefined;
  }
  const scope = gatewayCredentialScope(gateway.connection.gatewayUrl);
  const key = `${gateway.connectionRevision}\n${scope}\n${recoveryScope}`;
  if (remembered?.key !== key) {
    remembered = { key, profileId: readBootRecordProfileId(scope, recoveryScope) };
  }
  return remembered.profileId;
}

function profileUnresolved(gateway: ApplicationGateway): boolean {
  const { hello, selfUser } = gateway.snapshot;
  return (
    hello?.policy?.hasMultipleSessionSharingIdentities === true &&
    selfUser === undefined &&
    hello.auth?.profileActivityViewerId === undefined
  );
}

export type SessionOwnerFilterQueryHost = {
  isConnected: boolean;
  sidebarSessionOwnerFilter(): SidebarSessionOwnerFilter;
  sessionData: {
    resetSessionList(): void;
    refreshSidebarSessions(): Promise<void>;
    scheduleSidebarSessions(): Promise<void>;
    synchronizeSessionScope(): void;
    refreshSessionCatalogs(): Promise<void>;
  };
};

/**
 * Loads the session list again when the filter or its profile changes. `getHost` must track what
 * the filter depends on. A choice of the user loads at once; anything else waits its turn.
 */
export function createSessionOwnerFilterQuery(
  filter: Pick<SessionOwnerFilter, "read" | "takeUserIntent">,
  getHost: () => SessionOwnerFilterQueryHost,
  options?: { injector?: Injector },
): void {
  const injector = adapterInjector(createSessionOwnerFilterQuery, options);
  let previous: string | undefined;
  const query = effect(
    () => {
      const host = getHost();
      const { ownerId, involvingMe } = host.sidebarSessionOwnerFilter();
      const current = JSON.stringify([ownerId, involvingMe, filter.read().scope]);
      untracked(() => {
        const userIntent = filter.takeUserIntent();
        if (!host.isConnected) {
          previous = undefined;
          return;
        }
        if (previous === current) {
          return;
        }
        if (previous !== undefined) {
          host.sessionData.resetSessionList();
          host.sessionData.synchronizeSessionScope();
          void host.sessionData.refreshSessionCatalogs();
        }
        previous = current;
        void (userIntent
          ? host.sessionData.refreshSidebarSessions()
          : host.sessionData.scheduleSidebarSessions());
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    query.destroy();
    filter.takeUserIntent();
  });
}
