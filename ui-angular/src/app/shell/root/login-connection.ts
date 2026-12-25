import { computed, linkedSignal, type Signal } from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { resolveGatewayCredentialsForUrlEdit } from "@ui/app/settings.ts";
import type { GatewayService } from "../../core/gateway/gateway.service";

/** The state of the form on the login page. shell/login draws it. */
export type LoginConnectionState = Pick<
  ApplicationGatewaySnapshot,
  "lastError" | "lastErrorCode" | "lastErrorAuthReason" | "lastErrorPairing" | "reconnectAt"
> & {
  readonly connected: boolean;
  /** The attempt after `lastError` is under way. */
  readonly reconnectPending: boolean;
  readonly gatewayUrl: string;
  /** One field takes the token or the password. */
  readonly secret: string;
  readonly secretShown: boolean;
  readonly hasToken: boolean;
  readonly hasPassword: boolean;
};

export type LoginConnection = ReturnType<typeof createLoginConnection>;

/**
 * Edits of the address and the credentials. They last until the gateway client changes, so a
 * failed attempt keeps them. `pin` holds the login page while the connection is made.
 */
export function createLoginConnection(gateway: GatewayService, pin: () => void) {
  const saved = computed(
    () => {
      const { client } = gateway.snapshot();
      const { gatewayUrl, token, password } = gateway.store.connection;
      return { client, gatewayUrl, token, password };
    },
    { equal: (previous, next) => previous.client === next.client },
  );
  const gatewayUrl = linkedSignal(() => saved().gatewayUrl);
  const token = linkedSignal(() => saved().token);
  const password = linkedSignal(() => saved().password);
  const secretShown = linkedSignal({ source: saved, computation: () => false });

  const state: Signal<LoginConnectionState> = computed(() => {
    const { phase, lastError, lastErrorCode, lastErrorAuthReason, lastErrorPairing, reconnectAt } =
      gateway.snapshot();
    return {
      connected: phase === "connected",
      lastError,
      lastErrorCode,
      lastErrorAuthReason,
      lastErrorPairing,
      reconnectAt,
      reconnectPending: lastError !== null && (phase === "connecting" || phase === "reconnecting"),
      gatewayUrl: gatewayUrl(),
      secret: token() || password(),
      secretShown: secretShown(),
      hasToken: token().trim() !== "",
      hasPassword: password().trim() !== "",
    };
  });

  return {
    state,
    /** Credentials follow only to an address of the same gateway. */
    setGatewayUrl(value: string): void {
      const credentials = resolveGatewayCredentialsForUrlEdit(gatewayUrl(), value, {
        token: token(),
        password: password(),
      });
      gatewayUrl.set(value);
      token.set(credentials.token);
      password.set(credentials.password);
    },
    setSecret(value: string): void {
      token.set(value);
      password.set("");
    },
    toggleSecret(): void {
      secretShown.update((shown) => !shown);
    },
    connect(): void {
      pin();
      gateway.connect({ gatewayUrl: gatewayUrl(), token: token(), password: password() });
    },
    /** The browser was approved as a device, whose own token replaces every other credential. */
    connectPaired(pairedUrl: string): void {
      pin();
      gateway.connect({ gatewayUrl: pairedUrl, token: "", password: "", bootstrapToken: "" });
    },
  };
}
