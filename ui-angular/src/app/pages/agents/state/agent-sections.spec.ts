import { signal } from "@angular/core";
import type { ChannelsStatusSnapshot } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createInitialCronState } from "@ui/lib/cron/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAgentCronRun,
  createDefaultAgentAction,
  describeAgentChannels,
  type AgentCronRunInput,
  type AgentDefaultInput,
} from "./agent-sections";

beforeEach(() => i18n.setLocale("en"));

describe("default agent", () => {
  it("shows a write until it ends or the page is left", async () => {
    const write = Promise.withResolvers<void>();
    const onSetDefault = vi.fn(() => write.promise);
    let retirement = Promise.withResolvers<void>();
    const input = signal<AgentDefaultInput>({
      selectedAgentId: "writer",
      access: { canUpdateConfig: true },
      config: { configSaving: false },
      readData: () => ({ agentsList: null }),
      onSetDefault,
      presentationRetired: () => retirement.promise,
    });
    const action = createDefaultAgentAction(input);
    expect(action.enabled()).toBe(true);
    const done = action.setDefault();
    void action.setDefault();
    expect(onSetDefault).toHaveBeenCalledExactlyOnceWith("writer");
    expect(action.enabled()).toBe(false);
    const left = retirement;
    retirement = Promise.withResolvers<void>();
    left.resolve();
    input.update((current) => ({ ...current }));
    expect(action.enabled()).toBe(true);
    await done;
    input.update((current) => ({ ...current, access: { canUpdateConfig: false } }));
    await action.setDefault();
    expect(onSetDefault).toHaveBeenCalledOnce();
  });
});

describe("agent jobs", () => {
  it("starts one job at a time for an agent and not without permission", async () => {
    const [first, second] = [createInitialCronState(), createInitialCronState()];
    const run = Promise.withResolvers<undefined>();
    let scope = first;
    const onRunNow = vi.fn<AgentCronRunInput["onRunNow"]>(() => ({
      scope,
      completion: run.promise,
      append: false,
    }));
    const input = signal<AgentCronRunInput>({ canRunNow: true, onRunNow, readState: () => scope });
    const jobs = createAgentCronRun(input);
    const done = jobs.run("daily");
    void jobs.run("daily");
    expect(onRunNow).toHaveBeenCalledExactlyOnceWith("daily");
    scope = second;
    input.update((current) => ({ ...current }));
    expect(jobs.enabled()).toBe(true);
    run.reject(new Error("failed"));
    await expect(done).resolves.toBeUndefined();
    input.update((current) => ({ ...current, canRunNow: false }));
    await jobs.run("daily");
    expect(onRunNow).toHaveBeenCalledOnce();
  });
});

describe("agent channels", () => {
  it("trusts a probe only without a runtime status", () => {
    const snapshot: ChannelsStatusSnapshot = {
      ts: 0,
      channelOrder: ["telegram"],
      channelLabels: { telegram: "Telegram" },
      channels: {},
      channelAccounts: {
        telegram: [
          { accountId: "a", configured: true, enabled: true, probe: { ok: true } },
          { accountId: "b", configured: true, connected: false, probe: { ok: true } },
        ],
        slack: [],
      },
      channelDefaultAccountId: {},
    };
    const [telegram, slack] = describeAgentChannels(snapshot, {
      channels: { telegram: { dmPolicy: "pairing" } },
    });
    expect(telegram).toMatchObject({ label: "Telegram", needsSetup: false });
    expect(telegram?.status).toEqual({ kind: "ok", label: expect.stringContaining("1") });
    expect(telegram?.details.join(" ")).toContain("pairing");
    expect(slack).toMatchObject({ needsSetup: true, status: { kind: "muted" } });
    expect(describeAgentChannels(null, null)).toEqual([]);
  });
});
