import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow, ModelCatalogResult } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createContextUsage, type ContextUsageOptions } from "./context-usage";
import { resolveQuotaRows } from "./quota";
import {
  planProvider,
  planUsage,
  sessionRow,
  usageGateway,
  usageResult,
  useFakeClock,
} from "./testing/context-fixture";

type Overrides = Omit<ContextUsageOptions, "session"> & {
  session?: Partial<GatewaySessionRow> | null;
  /** Null follows the account that the Gateway chooses. */
  authProfileId?: string | null;
};

function mountUsage({ session = {}, authProfileId, ...overrides }: Overrides = {}) {
  const profileId = authProfileId ?? session?.modelProvider ?? "openai";
  const accountSelection: ModelCatalogResult["accountSelection"] =
    authProfileId === null
      ? { kind: "automatic", label: "Automatic" }
      : { kind: "shared", label: "Selected account", authProfileId: profileId };
  const options = signal<ContextUsageOptions>({
    accountSelection,
    ...(session ? { session: sessionRow(session) } : {}),
    ...overrides,
  });
  const usage = runInInjectionContext(createPageInjector(), () => createContextUsage(options));
  usage.setOpen(true);
  TestBed.tick();
  const table = () => usage.panel()?.context?.usage;
  const row = (id: "run" | "session" = "run") => table()?.rows.find((entry) => entry.id === id);
  return {
    options,
    usage,
    table,
    texts: (id?: "run" | "session") => row(id)?.cells.map((cell) => cell.text),
    costTitle: () => row()?.cells.at(-1)?.title,
    columns: () => table()?.columns.map((column) => column.id),
  };
}

const assistant = (overrides: Record<string, unknown>) => ({
  role: "assistant",
  content: "hello",
  provider: "openai",
  ...overrides,
});
const user = { role: "user", content: "hi" };

describe("quota rows", () => {
  it.each([
    [0, "Dec 12, 1:30 PM"],
    [3, "Dec 15, 1:30 PM"],
    [20, "Jan 1, 1:30 PM"],
  ])("shows an unambiguous reset date %i days away", (days, expected) => {
    useFakeClock();
    vi.setSystemTime(new Date(2026, 11, 12, 9));
    const locale = vi.spyOn(i18n, "getLocale").mockReturnValue("en");
    onTestFinished(() => locale.mockRestore());
    const [row] = resolveQuotaRows({
      providers: ["google"],
      displayName: "Google",
      windows: [
        {
          label: "Month",
          usedPercent: 25,
          resetAt: new Date(2026, 11, 12 + days, 13, 30).getTime(),
        },
      ],
      budgets: [],
    });
    expect(row?.reset).toEqual({ text: expected, title: `Resets ${expected}` });
  });

  it("warns from 75 and 90 percent on", () => {
    const rows = resolveQuotaRows({
      providers: ["google"],
      displayName: "Google",
      windows: [74, 75, 90].map((usedPercent) => ({ label: "3h", usedPercent })),
      budgets: [],
    });
    expect(rows.map((row) => row.level)).toEqual(["normal", "warning", "danger"]);
    expect(rows[0]?.label).toBe("3-hour");
  });
});

describe("context usage", () => {
  it("reads provider costs only while the panel is open", () => {
    let costReads = 0;
    const message = (output: number) => ({
      role: "assistant",
      provider: "example",
      get cost() {
        costReads += 1;
        return { output };
      },
    });
    const { options, usage, texts, costTitle } = mountUsage({
      session: { estimatedCostUsd: 0.03 },
      messages: [message(0.01)],
    });
    expect(texts()).toContain("$0.03");
    expect(costTitle()).toBe("Output $0.01");
    expect(costReads).toBe(1);
    usage.setOpen(false);
    options.update((current) => ({ ...current, messages: [message(0.02)] }));
    usage.panel();
    expect(costReads).toBe(1);
    usage.setOpen(true);
    expect(costTitle()).toBe("Output $0.02");
    expect(costReads).toBe(2);
  });

  it("does nothing before it is opened", () => {
    const request = vi.fn(async () => usageResult("first"));
    const { gateway } = usageGateway(request);
    const usage = runInInjectionContext(createPageInjector(), () =>
      createContextUsage(signal({ session: sessionRow(), gateway })),
    );
    TestBed.tick();
    expect(usage.panel()).toBeNull();
    expect(usage.ring()?.percent).toBe(1);
    expect(request).not.toHaveBeenCalled();
  });

  it("comes back closed after there was nothing to show", async () => {
    const request = vi.fn(async () => usageResult("first"));
    const { gateway } = usageGateway(request);
    const session = sessionRow({ sessionId: "first" });
    const { options, usage } = mountUsage({ session, gateway });
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(usage.open()).toBe(true);
    options.update((current) => ({ ...current, session: undefined }));
    TestBed.tick();
    expect(usage.ring()).toBeNull();
    options.update((current) => ({ ...current, session: { ...session, totalTokens: 9_000 } }));
    TestBed.tick();
    expect(usage.ring()).not.toBeNull();
    expect(usage.open()).toBe(false);
    expect(usage.panel()).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("uses the last-run prompt budget with fresh usage", () => {
    const { usage } = mountUsage({
      session: {
        updatedAt: 2,
        totalTokens: 160_000,
        totalTokensFresh: true,
        contextBudgetStatus: {
          schemaVersion: 1,
          source: "pre-prompt-estimate",
          updatedAt: 2,
          provider: "ollama",
          model: "qwen3:8b",
          sessionId: "session-1",
          route: "fits",
          shouldCompact: false,
          estimatedPromptTokens: 160_000,
          contextTokenBudget: 200_000,
          promptBudgetBeforeReserve: 180_000,
          reserveTokens: 20_000,
          effectiveReserveTokens: 20_000,
          remainingPromptBudgetTokens: 20_000,
          overflowTokens: 0,
          toolResultReducibleChars: 0,
          messageCount: 2,
          unwindowedMessageCount: 2,
        },
      },
    });
    expect(usage.ring()).toMatchObject({ title: "Context: 89% used", warning: true });
    expect(usage.panel()?.context?.value).toContain("180k");
    expect(usage.panel()?.context?.heading).toBe("Prompt budget");
  });

  it.each([false, true])(
    "does not borrow a capacity when the one of the session is unknown (plan usage: %s)",
    (withPlanUsage) => {
      const { usage } = mountUsage({
        session: {
          modelProvider: "openai",
          model: "selected-model",
          totalTokens: 46_000,
          totalTokensFresh: true,
          contextTokens: undefined,
        },
        providerUsage: withPlanUsage
          ? planUsage([planProvider("openai", "OpenAI", [["Week", 72]])])
          : undefined,
      });
      expect(usage.panel()?.context).toBeNull();
      expect(usage.ring()?.label).toBe(withPlanUsage ? "Usage remaining" : undefined);
      expect(usage.panel()?.quota?.rows.map((row) => row.value)).toEqual(
        withPlanUsage ? ["72%"] : undefined,
      );
    },
  );

  it.each(["automatic", "unmeasured", "no-quota", "expired", "mixed"])(
    "hides subscription cost estimates when quota identity is %s",
    (scenario) => {
      const provider = planProvider("anthropic", "Claude", [["Week", 10]]);
      const [profile] = provider.profiles;
      if (scenario === "unmeasured") {
        delete provider.usage?.authProfileId;
      } else if (scenario === "no-quota" || scenario === "expired") {
        delete provider.usage;
      }
      if (scenario === "expired" && profile) {
        provider.status = "expired";
        profile.status = "expired";
      }
      if (scenario === "mixed") {
        provider.profiles.push({ profileId: "anthropic:api", type: "api_key", status: "static" });
      }
      const { usage, columns } = mountUsage({
        authProfileId: scenario === "automatic" || scenario === "mixed" ? null : "anthropic",
        session: { modelProvider: "anthropic", estimatedCostUsd: 0.02 },
        providerUsage: planUsage([provider]),
      });
      expect(columns()).toEqual(["input", "output"]);
      expect(usage.panel()?.quotaUnknown).toBe(
        scenario === "no-quota" || scenario === "expired" ? undefined : "Quota account unknown",
      );
    },
  );

  it("deduplicates provider aliases and hides cost estimates for subscriptions", () => {
    const resetAt = Date.now() + 2 * 3_600_000 + 45_000;
    const windows = [
      ["5h", 21.6, resetAt],
      ["Week", 25],
      ["Fable", 92],
    ] as const;
    const planned = {
      plan: "Max (20x)",
      billing: [{ type: "budget" as const, used: 157.85, limit: 400, unit: "USD" }],
    };
    const { usage, columns } = mountUsage({
      session: { estimatedCostUsd: 0.02, model: "claude-fable-5", modelProvider: "anthropic" },
      messages: [user],
      providerUsage: planUsage([
        planProvider("anthropic", "Claude", windows, { usage: planned }),
        planProvider("claude-cli", "Claude", windows, {
          usage: { ...planned, providerId: "anthropic" },
        }),
      ]),
    });
    const quota = usage.panel()?.quota;
    expect(quota?.plan).toBe("Max (20x)");
    expect(quota?.rows.map((row) => row.label)).toEqual([
      "5-hour",
      "Weekly",
      "Fable",
      "Usage credits",
    ]);
    expect(quota?.rows.map((row) => row.value)).toEqual([
      "22%",
      "25%",
      "92%",
      "$157.85 of $400.00",
    ]);
    expect(quota?.rows.slice(0, 3).every((row) => row.reset?.title.startsWith("Resets "))).toBe(
      true,
    );
    expect(quota?.rows[3]?.reset).toBeUndefined();
    expect(columns()).not.toContain("cost");
  });

  it("keeps distinct subscription accounts separate when selecting a provider", () => {
    const providers = ["anthropic", "claude-cli"].map((id, index) =>
      planProvider(id, "Claude", [["5h", 10]], {
        usage: {
          providerId: "anthropic",
          accountEmail: ["work@example.com", "personal@example.com"][index],
        },
      }),
    );
    for (const [modelProvider, account] of [
      ["anthropic", "work@example.com"],
      ["claude-cli", "personal@example.com"],
    ] as const) {
      const { usage } = mountUsage({
        session: { modelProvider },
        providerUsage: planUsage(providers),
      });
      expect(usage.panel()?.quota?.account).toBe(account);
    }
  });

  it("omits empty or invalid subscription quotas and clamps displayed window usage", () => {
    const providers = [
      planProvider("anthropic", "Claude", []),
      planProvider("openrouter", "Claude", [], {
        usage: {
          billing: [
            { type: "balance", amount: 10, unit: "USD" },
            { type: "budget", used: 5, limit: 0, unit: "USD" },
          ],
        },
      }),
      planProvider("openai", "Claude", [
        ["  Week  ", 140],
        [" Fractional ", 32.7],
        ["Negative", -10],
      ]),
    ];
    const rows = (modelProvider: string) =>
      mountUsage({ session: { modelProvider }, providerUsage: planUsage(providers) }).usage.panel()
        ?.quota?.rows;
    expect(rows("anthropic")).toBeUndefined();
    expect(rows("openrouter")).toBeUndefined();
    expect(rows("openai")?.map((row) => [row.label, row.value])).toEqual([
      ["Weekly", "100%"],
      ["Fractional", "33%"],
      ["Negative", "0%"],
    ]);
  });

  it("does not take a provider from transcript replies", () => {
    for (const modelProvider of ["openclaw", undefined]) {
      const { usage, costTitle } = mountUsage({
        session: { model: "gateway-injected", modelProvider, estimatedCostUsd: 0.03 },
        messages: [
          user,
          assistant({ cost: { input: 0.01, output: 0.02 }, responseModel: "gpt-5.5" }),
        ],
        providerUsage: planUsage([
          planProvider("anthropic", "Claude", [["Week", 25]]),
          planProvider("openai", "OpenAI", [["Week", 72]]),
        ]),
      });
      expect(usage.panel()?.quota).toBeNull();
      expect(costTitle()).toBe("Input $0.01 · Output $0.02");
    }
  });

  it("selects the authoritative account, and guesses none from the response order", () => {
    const account = (id: string, percent: number, identified: boolean) =>
      planProvider("openai", "OpenAI", [["Week", percent]], {
        usage: {
          accountEmail: `${id}@example.test`,
          ...(identified ? { authProfileId: `openai:${id}` } : {}),
        },
      });
    for (const order of [["one", "two"] as const, ["two", "one"] as const]) {
      const providers = (identified: boolean) =>
        planUsage(order.map((id) => account(id, id === "one" ? 10 : 80, identified)));
      const known = mountUsage({
        session: { modelProvider: "openai" },
        authProfileId: "openai:two",
        providerUsage: providers(true),
      }).usage.panel();
      expect(known?.quota?.account).toBe("two@example.test");
      expect(known?.quota?.rows[0]?.value).toBe("80%");
      const unknown = mountUsage({
        session: { modelProvider: "openai" },
        authProfileId: null,
        providerUsage: providers(false),
      }).usage.panel();
      expect(unknown?.quota).toBeNull();
      expect(unknown?.quotaUnknown).toBe("Quota account unknown");
    }
  });

  it("keeps context, token and cost details when only unrelated plan usage exists", () => {
    const { usage, table, texts } = mountUsage({
      session: {
        inputTokens: 800,
        outputTokens: 200,
        totalTokens: 46_000,
        estimatedCostUsd: 0.03,
        modelProvider: "openai",
      },
      providerUsage: planUsage([
        planProvider("github-copilot", "Copilot", [["Day", 41]], { type: "token" }),
      ]),
    });
    expect(usage.panel()?.quota).toBeNull();
    expect(usage.panel()?.context?.heading).toBe("Context window");
    expect(table()?.columns.map((column) => column.label)).toEqual(["Cost"]);
    expect(table()?.rows[0]).toMatchObject({ label: "Latest run", title: "In 800 · Out 200" });
    expect(texts()).toEqual(["$0.03"]);
  });

  it("leaves calls without a cache split out of the run cache rate", () => {
    const unmeasured = (state: string) =>
      assistant({
        usage: { input: 1_000, cacheRead: 0, cacheWrite: 0, cacheTelemetry: { state } },
      });
    const run = (...calls: unknown[]) =>
      mountUsage({ session: { estimatedCostUsd: 0.01 }, messages: [user, ...calls] })
        .texts()
        ?.join(" ");
    const measured = assistant({ usage: { input: 10, cacheRead: 990, cacheWrite: 0 } });
    const missing = assistant({ usage: { input: 1_000, cacheWrite: 0 } });
    expect(run(missing)).not.toContain("%");
    expect(run(missing, measured)).toContain("99.00%");
    expect(run(measured, unmeasured("available"))).toContain("49.50%");
    expect(run(measured, unmeasured("unavailable"))).toContain("99.00%");
    expect(run(unmeasured("unavailable"))).not.toContain("%");
  });

  it("keeps measured cache hits without borrowing interrupted call costs", () => {
    const messages = [
      user,
      assistant({
        usage: { input: 10, cacheRead: 990, cacheWrite: 0 },
        cost: { input: 0.01, output: 0.02 },
      }),
      assistant({
        usage: { input: 1000, usageReport: { state: "unavailable" } },
        cost: { output: 9 },
      }),
    ];
    const priced = mountUsage({ session: { estimatedCostUsd: 0.03 }, messages });
    expect(priced.texts()).toEqual(["99.00%", "$0.03"]);
    expect(priced.costTitle()).toBeUndefined();
    const unknown = mountUsage({ messages });
    expect(unknown.texts()).toEqual(["99.00%"]);
    expect(unknown.costTitle()).toBeUndefined();
  });

  it("uses measured tokens inside a mixed turn and keeps the most recent cost breakdown", () => {
    const view = mountUsage({
      session: { estimatedCostUsd: 0.03 },
      messages: [
        user,
        assistant({
          usage: { input: 1000, cacheRead: 0, cacheTelemetry: { state: "unavailable" } },
          cost: { output: 9 },
        }),
        assistant({
          usage: {
            input: 110,
            cacheRead: 90,
            cacheWrite: 0,
            cacheTelemetry: { state: "unavailable" },
            cacheUnmeasuredInput: 100,
            cost: { input: 0.01, output: 1 },
          },
          cost: { output: 0.02 },
        }),
      ],
    });
    expect(view.texts()).toEqual(["90.00%", "$0.03"]);
    expect(view.costTitle()).toBe("Input $0.01 · Output $0.02");
  });

  it("omits the cost tooltip when every recorded cost is zero", () => {
    const zero = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    const view = mountUsage({
      session: { estimatedCostUsd: 0 },
      messages: [user, assistant({ cost: zero, responseModel: "gpt-zero" })],
    });
    expect(view.costTitle()).toBeUndefined();
    expect(view.texts()).toContain("$0.00");
  });

  it("offers Compact in every state of the panel, with the reason when it is blocked", () => {
    const onCompact = vi.fn();
    const session = { totalTokens: 190_000 };
    const state = (overrides: Overrides) =>
      mountUsage({ session, onCompact, ...overrides }).usage.compact.view();
    const ready = {
      label: "Compact",
      title: "Summarizes older messages to free up space.",
      compacting: false,
      disabled: false,
      warning: false,
    };
    expect(mountUsage({ session }).usage.compact.view()).toBeNull();
    expect(state({})).toEqual(ready);
    expect(state({ session: { totalTokens: 40_000 } })).toEqual(ready);
    expect(state({ runActive: true })).toEqual({
      ...ready,
      disabled: true,
      title: "Available after this reply finishes.",
    });
    expect(state({ connected: false })).toEqual({ ...ready, disabled: true });
    expect(
      state({
        runActive: true,
        compactionStatus: { phase: "active", runId: "run-1", startedAt: 1, completedAt: null },
      }),
    ).toEqual({ ...ready, label: "Compacting", compacting: true, disabled: true });
    expect(onCompact).not.toHaveBeenCalled();
  });

  it("stays open and busy until the compaction request settles", async () => {
    const pending = Promise.withResolvers<void>();
    const onCompact = vi.fn(() => pending.promise);
    const { usage } = mountUsage({ session: { totalTokens: 190_000 }, onCompact });
    const first = usage.compact.run();
    await usage.compact.run();
    expect(onCompact).toHaveBeenCalledOnce();
    expect(usage.compact.view()).toMatchObject({ label: "Compacting", disabled: true });
    pending.resolve();
    await first;
    expect(usage.compact.view()).toMatchObject({ label: "Compact", disabled: false });
    expect(usage.open()).toBe(true);
  });

  it("warns on fresh high usage but keeps stale usage approximate", () => {
    expect(mountUsage({ session: { totalTokens: 190_000 } }).usage.ring()).toMatchObject({
      label: "Session context usage: 190k of 200k (95%)",
      warning: true,
    });
    expect(
      mountUsage({ session: { totalTokens: 190_000, totalTokensFresh: false } }).usage.ring(),
    ).toMatchObject({ label: "Session context usage: ~190k of 200k (~95%)", warning: false });
  });

  it("shows how long the prompt cache stays warm", () => {
    const now = Date.now();
    const cache = (overrides: Overrides) => mountUsage(overrides).table()?.promptCache;
    const warm = cache({ session: { promptCacheExpiresAt: now + 3 * 60_000 + 12_000 } });
    expect(warm).toMatchObject({ label: "Prompt cache", muted: false });
    expect(warm?.text).toMatch(/^warm for 3:1[12]$/);
    expect(cache({ session: { promptCacheExpiresAt: now + 2 * 3_600_000 } })?.text).toMatch(
      /^warm until \d/,
    );
    expect(cache({ session: { promptCacheExpiresAt: now - 1 } })).toMatchObject({
      text: "expired",
      muted: true,
    });
    expect(
      cache({ session: { promptCacheExpiresAt: now + 60_000 }, runActive: true }),
    ).toMatchObject({ text: "—", muted: true });
    expect(cache({})).toBeNull();
  });

  it("keeps one pending read while the token count moves, then shows its parts", async () => {
    const pending = Promise.withResolvers<unknown>();
    const request = vi.fn((_method: string, _params: unknown) => pending.promise);
    const { gateway } = usageGateway(request);
    const session = sessionRow({
      key: "agent:main:first",
      sessionId: "first",
      totalTokens: 50_000,
      contextTokens: 1_000_000,
    });
    const { options, usage } = mountUsage({ session, gateway });
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(usage.panel()?.context?.breakdown).toMatchObject({ loading: true, total: null });
    for (const totalTokens of [60_000, 70_000]) {
      options.update((current) => ({ ...current, session: { ...session, totalTokens } }));
      TestBed.tick();
    }
    expect(request).toHaveBeenCalledTimes(1);
    pending.resolve(usageResult("first"));
    await vi.waitFor(() =>
      expect(usage.panel()?.context?.breakdown?.categories.length).toBeGreaterThan(0),
    );
  });

  it("reads again on reopen when the token count moved and returned while it was closed", async () => {
    const request = vi.fn(async () => usageResult("first"));
    const { gateway } = usageGateway(request);
    const session = sessionRow({
      key: "agent:main:first",
      sessionId: "first",
      totalTokens: 50_000,
    });
    const { options, usage } = mountUsage({ session, gateway });
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    usage.setOpen(false);
    TestBed.tick();
    for (const totalTokens of [58_000, 50_000]) {
      options.update((current) => ({ ...current, session: { ...session, totalTokens } }));
      TestBed.tick();
    }
    expect(request).toHaveBeenCalledTimes(1);
    usage.setOpen(true);
    TestBed.tick();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  });

  it("keeps the total when the session is replaced and the report is of another one", async () => {
    const first = Promise.withResolvers<unknown>();
    const request = vi
      .fn<(method: string) => Promise<unknown>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(usageResult("second", "retired"));
    const { gateway } = usageGateway(request);
    const row = (key: string, sessionId: string, patch: Partial<GatewaySessionRow> = {}) =>
      sessionRow({
        key: `agent:main:${key}`,
        sessionId,
        totalTokens: 72_400,
        contextTokens: 1_000_000,
        ...patch,
      });
    const { options, usage } = mountUsage({ session: row("first", "first"), gateway });
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    options.update((current) => ({ ...current, session: row("second", "current") }));
    TestBed.tick();
    const breakdown = () => usage.panel()?.context?.breakdown;
    await vi.waitFor(() => expect(breakdown()?.total).not.toBeNull());
    first.resolve(usageResult("first"));
    await first.promise;
    expect(breakdown()).toMatchObject({
      total: { used: 72_400, limit: 1_000_000, label: "Context", text: "72.4k of 1M tokens" },
      categories: [],
    });
    options.update((current) => ({
      ...current,
      session: row("second", "current", { totalTokens: 80_000, totalTokensFresh: false }),
    }));
    expect(breakdown()?.total?.text).toBe("~80k of 1M tokens");
  });
});
