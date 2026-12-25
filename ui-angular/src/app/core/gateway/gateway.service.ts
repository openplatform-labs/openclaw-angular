import { computed, inject, Injectable, InjectionToken, type DestroyRef } from "@angular/core";
import type { GatewayBrowserClient, GatewayEventListener } from "@ui/api/gateway.ts";
import type {
  ApplicationGateway,
  ApplicationGatewayConnectOptions,
  ApplicationGatewayDeferredIntent,
} from "@ui/app/gateway.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { APPLICATION_RUNTIME } from "../runtime/application-runtime.token";
import { currentDestroyRef } from "../state/current-destroy-ref";
import { storeSignal } from "../state/store-signal";

export type GatewayEvent = Parameters<GatewayEventListener>[0];
export type GatewayRequestOptions = Parameters<GatewayBrowserClient["request"]>[2];

export const APPLICATION_GATEWAY = new InjectionToken<ApplicationGateway>("ApplicationGateway", {
  providedIn: "root",
  factory: () => inject(APPLICATION_RUNTIME).gateway,
});

/** Angular view of the existing gateway store. The store keeps ownership of all state. */
@Injectable({ providedIn: "root" })
export class GatewayService {
  readonly store = inject(APPLICATION_GATEWAY);
  readonly snapshot = storeSignal(this.store, () => this.store.snapshot, { equal: Object.is });

  readonly phase = computed(() => this.snapshot().phase);
  readonly connected = computed(() => this.phase() === "connected");
  readonly hello = computed(() => this.snapshot().hello);
  readonly lastError = computed(() => this.snapshot().lastError);
  readonly lastErrorCode = computed(() => this.snapshot().lastErrorCode);
  readonly reconnectAt = computed(() => this.snapshot().reconnectAt);
  readonly selfUser = computed(() => this.snapshot().selfUser);
  readonly sessionKey = computed(() => this.snapshot().sessionKey);
  readonly assistantAgentId = computed(() => this.snapshot().assistantAgentId);

  /** Null until a hello lists the gateway's methods. */
  isMethodAdvertised(method: string): boolean | null {
    return isGatewayMethodAdvertised({ hello: this.hello() }, method);
  }

  /**
   * Calls the current connection. Gateway failures reject with GatewayRequestError. The result
   * type is the caller's claim about the protocol; validate values that need it.
   */
  request<T = unknown>(
    method: string,
    params?: unknown,
    options?: GatewayRequestOptions,
  ): Promise<T> {
    const { client, phase } = this.store.snapshot;
    return client && phase === "connected"
      ? client.request<T>(method, params, options)
      : Promise.reject(new Error(`Gateway is not connected (${phase}): ${method}`));
  }

  /**
   * Listens to gateway events by name, or to all of them with "*". Stops when the calling
   * injection context is destroyed, or earlier through the returned function.
   */
  onEvent(
    event: string,
    listener: (event: GatewayEvent) => void,
    options: { includeMessageBodies?: boolean; destroyRef?: DestroyRef } = {},
  ): () => void {
    const destroyRef = options.destroyRef ?? currentDestroyRef();
    const unsubscribe = this.store.subscribeEvents(
      (received) => {
        if (event === "*" || received.event === event) {
          listener(received);
        }
      },
      { includeMessageBodies: options.includeMessageBodies },
    );
    const forget = destroyRef?.onDestroy(unsubscribe);
    return () => {
      forget?.();
      unsubscribe();
    };
  }

  connect(options?: ApplicationGatewayConnectOptions): void {
    this.store.connect(options);
  }

  /** Runs once connected; returns false when the store refuses the intent. */
  defer(intent: ApplicationGatewayDeferredIntent): boolean {
    return this.store.defer(intent);
  }

  setSessionKey(sessionKey: string): void {
    this.store.setSessionKey(sessionKey);
  }
}
