import { signal, type Signal } from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { SessionOwnerOption } from "@ui/lib/session-owner.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { parkedSignal } from "../../../core/adapters/owner-signal";
import {
  createSessionOwners,
  type SessionOwners,
} from "../../../pages/chat/session-features/session-owners";
import { useOptionalApplication } from "./application-context";

export type SessionOwnerSnapshot = {
  readonly self: SessionOwnerOption | null;
  /** The user first, then agents, then people. */
  readonly owners: readonly SessionOwnerOption[];
  /** Another number means that a search in the list starts over. */
  readonly searchGeneration: number;
  readonly connected: boolean;
  readonly loading: boolean;
  readonly error: string | null;
};

export type SessionOwnerMenu = {
  /** Loads the people, and decides whether there is anyone to assign the session to. */
  open(): void;
  load(): void;
  readonly showAssignmentRow: Signal<boolean>;
  readonly snapshot: Signal<SessionOwnerSnapshot>;
};

const NO_OWNERS = { self: null, owners: [], loading: false, error: null };

/** Substitute for ui/src/components/session-owner-menu.ts. Needs an injection context. */
export function createSessionOwnerMenu(presented: () => boolean = () => true): SessionOwnerMenu {
  const context = useOptionalApplication();
  const owners = context && createSessionOwners(context);
  return ownerMenuOf(owners, () => context?.gateway, presented);
}

/** The same menu over owners that something else loads. Needs an injection context. */
export function ownerMenuOf(
  owners: SessionOwners | undefined,
  gateway: () => ApplicationGateway | undefined,
  presented: () => boolean = () => true,
): SessionOwnerMenu {
  const connection = createGatewayPage({ gateway });
  const reloads = signal(0);
  const showAssignmentRow = signal(false);
  let opened = false;
  const load = () => {
    if (opened) {
      reloads.update((value) => value + 1);
    }
    opened = true;
    owners?.load();
  };
  return {
    load,
    open: () => {
      load();
      showAssignmentRow.set(owners?.choices()?.showAssignment ?? false);
    },
    showAssignmentRow: showAssignmentRow.asReadonly(),
    snapshot: parkedSignal((): SessionOwnerSnapshot => {
      const { self, owners: choices, loading, error } = owners?.choices() ?? NO_OWNERS;
      return {
        self,
        owners: choices,
        loading,
        error,
        connected: connection.connected(),
        searchGeneration: connection.epoch() + reloads(),
      };
    }, presented),
  };
}
