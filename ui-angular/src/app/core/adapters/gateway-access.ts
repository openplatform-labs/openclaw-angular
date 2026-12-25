import { computed, inject, Injectable, type Signal } from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  hasOperatorReadAccess,
  hasOperatorSelfReadAccess,
  readGatewayOperatorAccess,
} from "@ui/app/operator-access.ts";
import {
  canCallGatewayMethod,
  canPresentGatewayMethod,
  isGatewayMethodAdvertised,
  type GatewayMethodOperatorScope,
} from "@ui/lib/gateway-methods.ts";
import { GatewayService } from "../gateway/gateway.service";

export type { GatewayMethodOperatorScope };

export type GatewayMethodAccess = Readonly<{
  /** Connected, advertised and in scope. Enable the action. */
  allowed: boolean;
  /** Advertised and in scope, connected or not. Keep the action visible, disabled if needed. */
  presentable: boolean;
  /** Null when allowed. */
  cause: "disconnected" | "method-unavailable" | "missing-scope" | null;
}>;

/** Pass requireAdvertisement: false only for methods the gateway leaves out by design. */
export type GatewayMethodAccessOptions = { requireAdvertisement?: boolean };

type AccessSnapshot = Pick<ApplicationGatewaySnapshot, "client" | "hello" | "phase">;

export function readGatewayMethodAccess(
  snapshot: AccessSnapshot | null | undefined,
  method: string,
  scope: GatewayMethodOperatorScope,
  options: GatewayMethodAccessOptions = {},
): GatewayMethodAccess {
  const presentable = canPresentGatewayMethod(snapshot, method, scope, options);
  if (canCallGatewayMethod(snapshot, method, scope, options)) {
    return { allowed: true, presentable, cause: null };
  }
  const connected = Boolean(snapshot?.client) && snapshot?.phase === "connected";
  const advertised =
    options.requireAdvertisement === false ||
    (snapshot ? isGatewayMethodAdvertised(snapshot, method) === true : false);
  return {
    allowed: false,
    presentable,
    cause: !connected ? "disconnected" : advertised ? "missing-scope" : "method-unavailable",
  };
}

/**
 * Hides or disables actions; the gateway still decides. Two rules differ when the hello has no
 * auth: `operator` grants read, write and admin but not pairing, while a method check denies.
 */
@Injectable({ providedIn: "root" })
export class GatewayAccessService {
  private readonly gateway = inject(GatewayService);

  readonly operator = computed(() => {
    const snapshot = this.gateway.snapshot();
    const auth = snapshot.hello?.auth ?? null;
    return {
      ...readGatewayOperatorAccess(snapshot),
      canRead: hasOperatorReadAccess(auth),
      canReadOwn: hasOperatorSelfReadAccess(auth),
    };
  });

  /** Tracks the connection when called in a template, computed or effect. */
  check(
    method: string,
    scope: GatewayMethodOperatorScope,
    options?: GatewayMethodAccessOptions,
  ): GatewayMethodAccess {
    return readGatewayMethodAccess(this.gateway.snapshot(), method, scope, options);
  }

  canCall(
    method: string,
    scope: GatewayMethodOperatorScope,
    options?: GatewayMethodAccessOptions,
  ): boolean {
    return this.check(method, scope, options).allowed;
  }

  /** The same check as a signal that changes only when the answer does. */
  method(
    method: string,
    scope: GatewayMethodOperatorScope,
    options?: GatewayMethodAccessOptions,
  ): Signal<GatewayMethodAccess> {
    return computed(() => this.check(method, scope, options), {
      equal: (left, right) =>
        left.allowed === right.allowed &&
        left.presentable === right.presentable &&
        left.cause === right.cause,
    });
  }
}
