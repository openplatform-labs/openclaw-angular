import { computed, DestroyRef, inject, type Signal, signal, untracked } from "@angular/core";
import { openMemberKit } from "@ui/lib/openclaw-id/member-kit.ts";
import {
  changeMembership,
  type Membership,
  type MembershipMutation,
} from "@ui/lib/openclaw-id/membership.ts";
import type { AccessRequest } from "@ui/pages/access/access-host.ts";
import { roleText } from "@ui/pages/access/access-text.ts";
import { peopleError, type PeopleError } from "@ui/pages/access/people-error.ts";
import { ACCESS_HOST, accessConnection } from "../access-host.token";

type Options = {
  inventory: Signal<Membership>;
  refresh: () => Promise<void>;
};

/**
 * Changes of the membership, one at a time. Each of them names the revision that the page shows, so
 * the Gateway refuses it when something changed meanwhile. Port of the logic in
 * ui/src/pages/access/membership-panel.tsx; needs an injection context.
 */
export function createMembershipActions({ inventory, refresh }: Options) {
  const host = inject(ACCESS_HOST);
  const connection = accessConnection(host);
  const busy = signal(false);
  const error = signal<PeopleError | null>(null);
  const notice = signal("");
  const owner = computed(() => inventory().role === "owner");
  const disabled = computed(
    () => busy() || !connection().connected || (owner() && !connection().canAdmin),
  );
  let active = false;
  let disposed = false;
  let stopKit: (() => void) | undefined;

  inject(DestroyRef).onDestroy(() => {
    disposed = true;
    stopKit?.();
  });

  const allowed = () => {
    const { connected, canAdmin } = host.connection;
    return connected && (untracked(owner) ? canAdmin : true);
  };

  async function run<T>(
    action: (gateway: AccessRequest, inventory: Membership) => Promise<T>,
    approval = false,
  ): Promise<T | undefined> {
    if (active || disposed || host.signal.aborted || !allowed()) return undefined;
    active = true;
    busy.set(true);
    notice.set("");
    error.set(null);
    const { client, revision } = host.connection;
    const valid = () =>
      !disposed &&
      !host.signal.aborted &&
      host.connection.connected &&
      host.connection.client === client &&
      host.connection.revision === revision;
    let result: T | undefined;
    try {
      result = await action(host.bindRequest(), untracked(inventory));
    } catch (failure) {
      if (valid()) {
        error.set(peopleError(failure, approval ? "approve" : "update", host.redact));
      }
    } finally {
      if (valid()) await refresh();
      active = false;
      if (valid()) busy.set(false);
    }
    return valid() ? result : undefined;
  }

  const apply = (change: MembershipMutation): Promise<true | undefined> =>
    run(
      (gateway, current) => changeMembership(gateway, current, change),
      change.action === "approve",
    );

  /** Opens the window that makes a recovery kit. It sends back the public key only. */
  function openKit(): void {
    stopKit?.();
    const snapshot = untracked(inventory);
    const gateway = host.bindRequest();
    const fail = (key: string) => error.set({ message: roleText(key), diagnostic: "" });
    error.set(null);
    notice.set("");
    stopKit = openMemberKit(snapshot, (recoveryKey) => {
      if (disposed) return;
      const current = untracked(inventory);
      if (
        !recoveryKey ||
        snapshot.digest !== current.digest ||
        snapshot.revision !== current.revision ||
        active
      ) {
        fail("kitFailed");
        return;
      }
      void run(() =>
        changeMembership(gateway, snapshot, { action: "setRecoveryKey", recoveryKey }),
      ).then((saved) => {
        if (!disposed && saved) notice.set(roleText("kitRegistered"));
      });
    });
    if (!stopKit) fail("kitPopup");
  }

  return {
    error: error.asReadonly(),
    notice: notice.asReadonly(),
    busy: busy.asReadonly(),
    disabled,
    /** The connection works, but it may not change the membership. */
    blocked: computed(() => connection().connected && owner() && !connection().canAdmin),
    run,
    apply,
    openKit,
  };
}
