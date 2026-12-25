import type { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { buildUsageOverview } from "@openclaw-src/shared/usage-overview.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { SessionsUsageResult } from "@ui/pages/usage/data-types.ts";
import type {
  CostDailyEntry,
  UsageSessionEntry,
  UsageTotals,
} from "@ui/pages/usage/usage-state-types.ts";
import { vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { NavigationService } from "../../../../core/routing/navigation.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { UsagePageStore } from "../usage-page.store";

export type UsageParams = Record<string, unknown>;
export type UsageHandler = (
  method: string,
  params: UsageParams,
  options?: { signal?: AbortSignal },
) => unknown;

export function usageTotals(
  tokens: number,
  cost = 0,
  overrides: Partial<UsageTotals> = {},
): UsageTotals {
  return {
    input: tokens,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: tokens,
    totalCost: cost,
    inputCost: cost,
    outputCost: 0,
    cacheReadCost: 0,
    cacheWriteCost: 0,
    missingCostEntries: 0,
    cacheUnmeasuredInput: 0,
    ...overrides,
  };
}

export function usageDay(date: string, tokens: number, cost = 0): CostDailyEntry {
  return { ...usageTotals(tokens, cost), date };
}

/** A report as the Gateway answers it before any filter; the fixture projects it per request. */
export function usageResult(
  sessions: UsageSessionEntry[] = [],
  status: "fresh" | "partial" | "stale" | "refreshing" = "fresh",
  overrides: Partial<SessionsUsageResult> = {},
): SessionsUsageResult {
  const { totals, aggregates } = buildUsageOverview({
    rows: sessions,
    options: {},
    dayBucket: { mode: "utc-offset", utcOffsetMinutes: 0 },
  });
  return {
    updatedAt: Date.now(),
    startDate: "2026-08-07",
    endDate: "2026-08-07",
    sessions,
    totals: sessions.length ? totals : usageTotals(100, 1),
    aggregates: { ...aggregates, costDaily: aggregates.costDaily ?? [] },
    cacheStatus: {
      status,
      cachedFiles: 1,
      pendingFiles: status === "fresh" ? 0 : 1,
      staleFiles: status === "stale" ? 1 : 0,
    },
    ...overrides,
  };
}

function isUsageResult(value: unknown): value is SessionsUsageResult {
  return typeof value === "object" && value !== null && "sessions" in value && "totals" in value;
}

/** Applies text, day and session filters and paging the way the Gateway does. */
function project(result: unknown, params: UsageParams): unknown {
  if (!isUsageResult(result) || result.overview || params["key"]) {
    return result;
  }
  const strings = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value.map(String) : undefined;
  };
  const options = {
    query: typeof params["query"] === "string" ? params["query"] : undefined,
    selectedDays: strings("selectedDays"),
    selectedSessions: strings("selectedSessions"),
    offset: Number(params["offset"] ?? 0),
    limit: Number(params["limit"] ?? 50),
  };
  const slice = buildUsageOverview({
    rows: result.sessions,
    options,
    dayBucket: { mode: "utc-offset", utcOffsetMinutes: 0 },
  });
  const filtered = Boolean(
    options.query || options.selectedDays?.length || options.selectedSessions?.length,
  );
  const compact = params["projection"] === "overview";
  return {
    ...result,
    ...slice,
    ...(filtered ? {} : { totals: result.totals, aggregates: result.aggregates }),
    ...(compact
      ? {}
      : {
          sessions: result.sessions.filter((session) =>
            slice.sessions.some((row) => row.key === session.key),
          ),
        }),
  };
}

export function createUsageFixture(
  handler: UsageHandler,
  options: { snapshot?: Partial<ApplicationGatewaySnapshot>; scopeId?: string | null } = {},
) {
  const request = vi.fn<RequestHandler>(async (method, params, requestOptions) => {
    const values: UsageParams = { ...(params as UsageParams | undefined) };
    const answer = await handler(method, values, requestOptions);
    return method === "sessions.usage" ? project(answer, values) : answer;
  });
  const source = createGatewayFixture({
    client: gatewayClient(request),
    hello: null,
    ...options.snapshot,
  });
  const scopeListeners = new Set<() => void>();
  const selection = {
    state: { selectedId: null as string | null, scopeId: options.scopeId ?? null },
    intentRevision: 0,
    subscribe(listener: () => void) {
      scopeListeners.add(listener);
      return () => scopeListeners.delete(listener);
    },
  };
  const agentListeners = new Set<() => void>();
  const agents = {
    state: { agentsList: null as ApplicationContext["agents"]["state"]["agentsList"] },
    ensureList: vi.fn(async () => null),
    subscribe(listener: () => void) {
      agentListeners.add(listener);
      return () => agentListeners.delete(listener);
    },
  };
  const navigate = vi.fn(async () => true);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useValue: {
          basePath: "",
          gateway: source.gateway,
          agents,
          agentIdentity: { get: () => undefined, subscribe: () => () => undefined },
          agentSelection: selection,
        },
      },
      { provide: NavigationService, useValue: { navigate } },
    ],
  });
  let injector: EnvironmentInjector | undefined;
  return {
    request,
    navigate,
    agents,
    listeners: source.listeners,
    mount(): UsagePageStore {
      injector = createPageInjector([UsagePageStore]);
      return injector.get(UsagePageStore);
    },
    destroy() {
      injector?.destroy();
      injector = undefined;
    },
    setGateway: source.publish,
    setAgents(agentsList: typeof agents.state.agentsList) {
      agents.state = { agentsList };
      agentListeners.forEach((listener) => listener());
    },
    setScope(scopeId: string | null) {
      selection.state = { ...selection.state, scopeId };
      selection.intentRevision += 1;
      scopeListeners.forEach((listener) => listener());
    },
    publishUsage(usageUpdatedAt: number, { agentId = "main", failed = false } = {}) {
      const publications = source.gateway.snapshot.usagePublications;
      source.publish({
        usagePublications: {
          ...publications,
          [agentId]: {
            usageUpdatedAt,
            committedAt: failed ? (publications?.[agentId]?.committedAt ?? 0) : usageUpdatedAt,
            usageRefreshFailed: failed || undefined,
          },
        },
      });
    },
    calls(method = "sessions.usage") {
      return request.mock.calls
        .filter(([name]) => name === method)
        .map(([, params, requestOptions]) => ({
          params: { ...(params as UsageParams | undefined) },
          signal: requestOptions?.signal,
        }));
    },
  };
}

export type UsageFixture = ReturnType<typeof createUsageFixture>;

/** Focus and visibility decide whether automatic refreshes run. */
export function focusDocument() {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  return vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
}

/** Captures files instead of navigating to blob URLs, which the test DOM cannot do. */
export function captureDownloads() {
  const blobs = new Map<string, Blob>();
  const files: Array<{ name: string; content: Blob }> = [];
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: (blob: Blob) => {
        const url = `blob:usage-${blobs.size}`;
        blobs.set(url, blob);
        return url;
      },
      revokeObjectURL: () => undefined,
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const content = blobs.get(this.href);
    if (content) {
      files.push({ name: this.download, content });
    }
  });
  return files;
}
