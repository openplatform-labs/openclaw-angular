/** The types of a test helper of ui/src that has no declarations here. */
declare module "@ui/pages/plugin/logbook.test-support.ts" {
  import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
  import type {
    LogbookCardPayload,
    LogbookStatusPayload,
    LogbookTimelinePayload,
  } from "@ui/pages/plugin/logbook-types.ts";

  export function logbookClient(
    request: (method: string, params: unknown) => Promise<unknown>,
  ): GatewayBrowserClient;
  export function logbookStatus(
    today: string,
    overrides?: Partial<LogbookStatusPayload>,
  ): LogbookStatusPayload;
  export function logbookTimeline(
    day: string,
    cards?: Partial<LogbookCardPayload>[],
    trackedMs?: number,
  ): LogbookTimelinePayload;
}
