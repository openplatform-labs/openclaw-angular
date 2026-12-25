import type { SessionSystemPromptReport } from "@openclaw-src/config/sessions/session-system-prompt-report.js";
import type { GatewaySessionRow, ModelAuthStatusProvider } from "@ui/api/types.ts";
import type { ProviderUsageDisplayProps } from "@ui/lib/provider-quota-summary.ts";
import { onTestFinished, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";

/** Test support only. */
export const workspaceFile = (path: string, chars = 16_000) => ({
  name: "AGENTS.md",
  path,
  missing: false,
  rawChars: chars,
  injectedChars: chars,
  truncated: false,
});

export const contextReportFixture: SessionSystemPromptReport = {
  source: "run",
  generatedAt: 1,
  systemPrompt: { chars: 40_000, projectContextChars: 16_000, nonProjectContextChars: 24_000 },
  injectedWorkspaceFiles: [workspaceFile("/private/workspace/AGENTS.md")],
  skills: { promptChars: 8_000, entries: [{ name: "review", blockChars: 8_000 }] },
  tools: {
    listChars: 0,
    schemaChars: 12_000,
    entries: [{ name: "exec", summaryChars: 400, schemaChars: 12_000 }],
  },
};

export const usageResult = (
  key: string,
  sessionId = key,
  contextWeight: SessionSystemPromptReport = contextReportFixture,
) => ({ sessions: [{ key: `agent:main:${key}`, sessionId, contextWeight }] });

export function usageGateway(
  request: RequestHandler,
  scopes: readonly string[] = ["operator.admin"],
) {
  const client = gatewayClient(request);
  const hello = gatewayHello(["sessions.usage"], scopes);
  return { ...createGatewayFixture({ client, hello }), client };
}

export const sessionRow = (overrides: Partial<GatewaySessionRow> = {}): GatewaySessionRow => ({
  key: "main",
  kind: "direct",
  updatedAt: null,
  totalTokens: 1_000,
  contextTokens: 200_000,
  ...overrides,
});

type ProviderUsage = NonNullable<ModelAuthStatusProvider["usage"]>;

export function planProvider(
  provider: string,
  displayName: string,
  windows: readonly (readonly [string, number, number?])[],
  options: { type?: "oauth" | "token"; usage?: Partial<ProviderUsage> } = {},
): ModelAuthStatusProvider {
  return {
    provider,
    displayName,
    status: "ok",
    profiles: [{ profileId: provider, type: options.type ?? "oauth", status: "ok" }],
    usage: {
      providerId: provider,
      authProfileId: provider,
      windows: windows.map(([label, usedPercent, resetAt]) => ({ label, usedPercent, resetAt })),
      ...options.usage,
    },
  };
}

export const planUsage = (providers: ModelAuthStatusProvider[]): ProviderUsageDisplayProps => ({
  modelAuthStatusResult: { ts: 1, providers },
});

export const measuredPrompt = (promptTokens: number) => ({
  contextUsage: { state: "available", promptTokens, totalTokens: promptTokens + 10 },
});

/** Fake timers that leave promises alone. */
export function useFakeClock() {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
}
