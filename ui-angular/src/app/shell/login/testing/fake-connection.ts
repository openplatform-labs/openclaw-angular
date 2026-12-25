import { signal } from "@angular/core";
import type { LoginConnection, LoginConnectionState } from "../../root/login-connection";

/** Test and gallery support. A connection that only keeps what is typed. */
export function fakeLoginConnection(initial: Partial<LoginConnectionState> = {}) {
  const state = signal<LoginConnectionState>({
    connected: false,
    lastError: null,
    lastErrorCode: null,
    reconnectPending: false,
    gatewayUrl: "ws://127.0.0.1:18789",
    secret: "",
    secretShown: false,
    hasToken: Boolean(initial.secret),
    hasPassword: false,
    ...initial,
  });
  const patch = (change: Partial<LoginConnectionState>) =>
    state.update((current) => ({ ...current, ...change }));
  const connection: LoginConnection = {
    state,
    setGatewayUrl: (gatewayUrl) => patch({ gatewayUrl }),
    setSecret: (secret) => patch({ secret, hasToken: secret.trim() !== "" }),
    toggleSecret: () => patch({ secretShown: !state().secretShown }),
    connect: () => undefined,
    connectPaired: () => undefined,
  };
  return { connection, patch };
}
