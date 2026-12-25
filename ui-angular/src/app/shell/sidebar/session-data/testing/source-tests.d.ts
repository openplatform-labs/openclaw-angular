/** Tests of ui/src modules, which a spec imports to run them against the substitutes. */
declare module "@ui/components/*.test.ts";

/** Fixtures of those tests. They have no generated declarations. */
declare module "@ui/app/bootstrap.test-support.ts" {
  import type { BootRecord } from "@ui/app/boot-record.ts";
  export function makeBootRecord(scope: string, overrides?: Partial<BootRecord>): BootRecord;
}

declare module "@ui/lib/sessions/session-capability.test-support.ts" {
  import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
  export function sessionsResult(rows: GatewaySessionRow[], ts: number): SessionsListResult;
}

declare module "@ui/lib/session-pull-requests.test-support.ts" {
  import type { Mock } from "vitest";
  import type { GatewayBrowserClient, GatewayHelloOk } from "@ui/api/gateway.ts";
  import type { ApplicationGateway } from "@ui/app/gateway.ts";
  export function createHello(scopes?: string[]): GatewayHelloOk;
  export function createGatewayHarness(): {
    gateway: ApplicationGateway;
    request: Mock<GatewayBrowserClient["request"]>;
    emit(payload: unknown, event?: string): void;
  };
}
