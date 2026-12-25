/** Fixtures of the ui/src tests. They have no generated declarations. */
declare module "@ui/app/overlays-access.test-support.ts" {
  import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
  export type RequestFn = (
    ...args: Parameters<GatewayBrowserClient["request"]>
  ) => Promise<unknown>;
  export function flushMicrotasks(): Promise<void>;
}

declare module "@ui/app/update-run.test-support.ts" {
  import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
  import type { RequestFn } from "@ui/app/overlays-access.test-support.ts";
  export function updateRunHarness(request: RequestFn): {
    gateway: ApplicationGateway;
    update(patch: Partial<ApplicationGatewaySnapshot>): void;
    emitEvent(event: string, payload: unknown): void;
  };
}

declare module "@ui/../../node-version.mjs" {
  export function formatNodeSecurityWarning(value: unknown): string | null;
}
