/** Fixtures of the source tests, which have no generated declarations. */
declare module "@ui/pages/chat/tool-stream.test-helpers.ts" {
  import type { handleAgentEvent } from "@ui/pages/chat/tool-stream.ts";
  import type { ToolStreamEntry } from "@ui/pages/chat/tool-stream-contract.ts";
  type Host = Parameters<typeof handleAgentEvent>[0];
  type AgentEvent = NonNullable<Parameters<typeof handleAgentEvent>[1]>;
  export function createHost(overrides?: Partial<Host>): Host;
  export function agentEvent(
    runId: string,
    seq: number,
    stream: AgentEvent["stream"],
    data: AgentEvent["data"],
    sessionKey?: string,
  ): AgentEvent;
  export function publishedToolMessage(fields: Partial<ToolStreamEntry>): Record<string, unknown>;
}

declare module "@ui/lib/chat/session-diff-folds.test.ts";

declare module "@openclaw-src/agents/tools/tool-results.js" {
  export function jsonResult<T>(payload: T): {
    readonly content: { type: "text"; text: string }[];
    readonly details: T;
  };
}
