import { computed, inject, type Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { ownerSignal, type SubscribableOwner } from "../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";

export type BoardApplication = {
  /** Missing where a part is drawn outside the application, as in a test or the gallery. */
  readonly context: ApplicationContext | undefined;
  readonly gateway: Signal<ApplicationGatewaySnapshot | undefined>;
  /** Changes with every new connection. */
  readonly connectionRevision: Signal<number | undefined>;
  /** Reports every change, because the plugins change in place. */
  readonly plugins: Signal<ApplicationContext["plugins"] | undefined>;
};

export function injectBoardApplication(): BoardApplication {
  const context = inject(APPLICATION_CONTEXT, { optional: true }) ?? undefined;
  const gateway = follow(context?.gateway);
  return {
    context,
    // It may have changed in place, so every publication counts.
    gateway: computed(() => gateway()?.snapshot, { equal: () => false }),
    connectionRevision: computed(() => gateway()?.connectionRevision),
    plugins: follow(context?.plugins),
  };
}

function follow<T extends SubscribableOwner>(owner: T | undefined): Signal<T | undefined> {
  return ownerSignal(() => owner, {
    read: (current) => current,
    subscribe: (current, notify) => current && subscribeTogether(current, notify),
  });
}

type Subscription = { readonly listeners: Set<() => void>; readonly stop: () => unknown };
const subscriptions = new WeakMap<SubscribableOwner, Subscription>();

/** A board has many cells that follow the same two owners, which get one subscription for all. */
function subscribeTogether(owner: SubscribableOwner, listener: () => void): () => void {
  let subscription = subscriptions.get(owner);
  if (!subscription) {
    const listeners = new Set<() => void>();
    subscription = {
      listeners,
      stop: owner.subscribe(() => [...listeners].forEach((notify) => notify())),
    };
    subscriptions.set(owner, subscription);
  }
  const { listeners, stop } = subscription;
  listeners.add(listener);
  return () => {
    if (listeners.delete(listener) && listeners.size === 0) {
      subscriptions.delete(owner);
      stop();
    }
  };
}
