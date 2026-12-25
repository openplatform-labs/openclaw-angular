import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";
import { GatewayPageBinding, type GatewayPageChange } from "@ui/lib/gateway-page-binding.ts";
import { APPLICATION_GATEWAY } from "../gateway/gateway.service";
import { adapterInjector, type AdapterOptions } from "./owner-context";

export type { GatewayConnectionScope, GatewayPageChange };

export type GatewayPageOptions = AdapterOptions & {
  /** Defaults to the application gateway. */
  gateway?: () => ApplicationGateway | null | undefined;
  /** Another client, account or gateway: clear everything the page shows. */
  onIdentityChange?: (change: GatewayPageChange) => void;
  /** The connection the pending requests belong to is gone. Also called on destruction. */
  invalidateRequests?: (change: GatewayPageChange) => void;
  /** Connected for the first time, again, or as another identity. */
  ensureInitialData?: (change: GatewayPageChange) => void;
  onSnapshot?: (change: GatewayPageChange) => void;
  /** The document became visible or the window got focus. */
  onPageActivation?: () => void;
};

export type GatewayPage = {
  readonly gateway: Signal<ApplicationGateway | null>;
  readonly snapshot: Signal<ApplicationGatewaySnapshot | null>;
  readonly client: Signal<ApplicationGatewaySnapshot["client"]>;
  readonly connected: Signal<boolean>;
  readonly epoch: Signal<number>;
  /** Take before a request; null while not connected. */
  capture(this: void): GatewayConnectionScope | null;
  /** Check after each await, before applying a result. */
  isCurrent(this: void, scope: GatewayConnectionScope): boolean;
  /** Retires every captured scope without a connection change. */
  invalidate(this: void): void;
  isRouteDataCurrent(
    this: void,
    data: { gateway: ApplicationGateway; gatewaySnapshot: ApplicationGatewaySnapshot },
  ): boolean;
};

/**
 * Binds a page to the gateway connection. Binding happens in the first effect run, so option
 * callbacks may use the returned object; until then the page reads as not connected. Later
 * gateway changes reach the callbacks synchronously, with the signals already updated.
 */
export function createGatewayPage(options: GatewayPageOptions = {}): GatewayPage {
  const injector = adapterInjector(createGatewayPage, options);
  const applicationGateway = options.gateway ? undefined : injector.get(APPLICATION_GATEWAY);
  const getGateway = options.gateway ?? (() => applicationGateway);
  const revision = signal(0);
  const publish = () => revision.update((value) => value + 1);
  const relay = (callback: ((change: GatewayPageChange) => void) | undefined) =>
    callback &&
    ((change: GatewayPageChange) => {
      publish();
      callback(change);
    });
  const binding = new GatewayPageBinding(publish, {
    getGateway: () => untracked(getGateway),
    onIdentityChange: relay(options.onIdentityChange),
    invalidateRequests: relay(options.invalidateRequests),
    ensureInitialData: relay(options.ensureInitialData),
    onSnapshot: relay(options.onSnapshot),
    onPageActivation: options.onPageActivation,
  });
  const source = computed(() => getGateway() ?? null);
  let bound = false;
  effect(
    () => {
      const gateway = source();
      untracked(() => {
        if (bound) {
          binding.refresh(gateway);
        } else {
          bound = true;
          binding.connect(gateway);
        }
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => binding.dispose());
  const read = <T>(value: () => T, equal: (left: T, right: T) => boolean = Object.is) =>
    computed(
      () => {
        revision();
        return value();
      },
      { equal },
    );
  return {
    gateway: read(() => binding.gateway),
    // A gateway may publish the same snapshot object after changing it.
    snapshot: read(
      () => binding.snapshot,
      () => false,
    ),
    client: read(() => binding.client),
    connected: read(() => binding.connected),
    epoch: read(() => binding.epoch),
    capture: () => binding.capture(),
    isCurrent: (scope) => binding.isCurrent(scope),
    invalidate: () => {
      binding.invalidate();
      publish();
    },
    isRouteDataCurrent: (data) => binding.isRouteDataCurrent(data),
  };
}
