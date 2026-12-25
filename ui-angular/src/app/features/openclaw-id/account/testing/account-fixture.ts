import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { OPENCLAW_ID_CALLBACK_KEY_PREFIX } from "@ui/lib/openclaw-id/callback-contract.ts";
import type { OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { vi } from "vitest";
import { selectOpenClawIdMenuValue } from "../menu/select-menu-value";
import { openClawIdAccount } from "../substitutes/account";

/** Test support only. The fixtures of ui/src/components/openclaw-id/account-menu.test.tsx. */

export function status(overrides: Partial<OpenClawIdStatusResult> = {}): OpenClawIdStatusResult {
  return {
    status: { state: "on" },
    link: { linked: false },
    channel: "local_operator",
    remoteAccessSetup:
      (overrides.channel === undefined ? "local_operator" : overrides.channel) === "local_operator"
        ? "local"
        : null,
    accountSignIn: "popup",
    owner: true,
    connection: { kind: "local" },
    ownerDeviceCount: 2,
    services: {
      issuerUrl: "https://issuer.example.test",
      discoveryUrl: "https://discovery.example.test",
      loaderDomain: "claws.example.test",
      clientId: "control-ui",
    },
    ...overrides,
  };
}

export const linked = { linked: true, hostname: "studio-e61zr.crabd.xyz" };
export const account = {
  sub: "never-display-this-id",
  email: "owner@example.test",
  name: "Owner",
  exp: 4_102_444_800,
};

type Request = (method: string, params: Record<string, unknown>) => unknown;

/** A client whose requests a test can look at. */
export function clientOf(answer: Request) {
  const request = vi.fn(async (method: string, params?: unknown) =>
    answer(method, (params ?? {}) as Record<string, unknown>),
  );
  const client: GatewayBrowserClient = createTestGatewayClient(request);
  return { client, request };
}

/** Signs in with the window of OpenClaw ID, as the menu does. */
export async function signIn(current: OpenClawIdStatusResult) {
  const popup = { location: { href: "" }, close: vi.fn() };
  // SAFETY: the sign-in only moves and closes the window.
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  const { client, request } = clientOf((_method, params) =>
    params["action"] === "account_begin"
      ? { authorizationUrl: "https://issuer.example.test/authorize", state: "s1" }
      : { account, idToken: "test-token" },
  );
  selectOpenClawIdMenuValue("openclaw-id:sign-in", { status: current, client, basePath: "" });
  await vi.waitFor(() => {
    if (!popup.location.href.includes("issuer.example.test")) {
      throw new Error("The window has not left for OpenClaw ID.");
    }
  });
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: `${OPENCLAW_ID_CALLBACK_KEY_PREFIX}s1`,
      newValue: JSON.stringify({ state: "s1", code: "test-code", error: null }),
    }),
  );
  await vi.waitFor(() => {
    if (!openClawIdAccount()) {
      throw new Error("Nobody is signed in.");
    }
  });
  return request;
}
