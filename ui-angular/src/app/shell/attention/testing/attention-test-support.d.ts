/**
 * Tests and fixtures of ui/src. They have no generated declarations. The other members of
 * overlays-access.test-support.ts are in shell/updates/testing.
 */
declare module "@ui/app/approval-deep-link.test.ts";
declare module "@ui/app/exec-approval.test.ts";

declare module "@ui/app/overlays-access.test-support.ts" {
  import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
  import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
  import type { RequestFn } from "@ui/app/overlays-access.test-support.ts";
  export function client(request: RequestFn): GatewayBrowserClient;
  export function createGatewayHarness(
    client: GatewayBrowserClient | null,
    connected?: boolean,
  ): {
    gateway: ApplicationGateway;
    update(patch: Partial<ApplicationGatewaySnapshot>): void;
    emitEvent(event: string, payload: unknown): void;
    emitApproval(id: string, createdAtMs: number): void;
  };
}

declare module "@ui/components/sidebar-inbox.test-support.ts" {
  import type { MentionInboxItem } from "@openclaw/gateway-protocol";
  export function inboxMention(id: string): MentionInboxItem;
}

declare module "@ui/components/sidebar-attention-store.test-support.ts" {
  export function cronPage(id?: string): Record<string, unknown>;
}
