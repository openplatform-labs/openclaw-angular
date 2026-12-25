import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelsPairingRequest } from "@ui/api/types.ts";
import type { ChannelsProps } from "./channel-props";
import { createWhatsAppFirstMessage, whatsAppSetupChat } from "./whatsapp-setup";

const binding = (agentId: string, match: object = {}) => ({
  agentId,
  match: { channel: "whatsapp", ...match },
});

describe("whatsAppSetupChat", () => {
  it.each([
    ["no config", null, { agentId: undefined }],
    ["one matching binding", { bindings: [binding("writer")] }, { agentId: "writer" }],
    [
      "a wildcard account",
      { bindings: [binding("writer", { accountId: "*" })] },
      { agentId: "writer" },
    ],
    [
      "another account",
      { bindings: [binding("writer", { accountId: "work" })] },
      { agentId: undefined },
    ],
    ["two agents", { bindings: [binding("writer"), binding("main")] }, null],
    ["a peer rule", { bindings: [binding("writer", { peer: { id: "1" } })] }, null],
    ["separate chats per sender", { session: { dmScope: "per-peer" } }, null],
    ["broadcast", { broadcast: { strategy: "parallel" } }, null],
  ])("with %s", (_name, config, expected) => {
    expect(whatsAppSetupChat(config, "default")).toEqual(expected);
  });
});

describe("waiting for the first WhatsApp message", () => {
  const POLL_MS = 2_000;
  type Account = { accountId: string; lastConnectedAt?: number; lastDirectDispatchAt?: number };
  const request = (accountId: string) =>
    ({ channel: "whatsapp", accountId, senderId: "+4712345678" }) as ChannelsPairingRequest;

  function open(config: Record<string, unknown> = {}) {
    vi.useFakeTimers();
    const account = signal<Account>({ accountId: "default", lastConnectedAt: 100 });
    const actions = {
      onRefresh: vi.fn(),
      onPairingRefresh: vi.fn(),
      allowWhatsApp: vi.fn(async () => true),
    };
    const controls = () =>
      ({
        channels: {
          channelsSnapshot: {
            channels: { whatsapp: { self: { e164: "+4798765432" } } },
            channelAccounts: { whatsapp: [account()] },
            channelDefaultAccountId: { whatsapp: "default" },
          },
          pairingSnapshot: { requests: [request("default"), request("work")] },
          pairingError: "not approved",
        },
        config: { configSnapshot: { config: { channels: { whatsapp: config } }, hash: "h" } },
        wizardHost: { allowWhatsApp: actions.allowWhatsApp },
        onRefresh: actions.onRefresh,
        onPairingRefresh: actions.onPairingRefresh,
      }) as unknown as ChannelsProps;
    const step = TestBed.runInInjectionContext(() =>
      createWhatsAppFirstMessage({ controls, accountId: () => "default" }),
    );
    TestBed.tick();
    return { ...actions, step, account };
  }

  afterEach(() => vi.useRealTimers());

  it("polls until a message arrived after the account connected", () => {
    const { step, account, onRefresh, onPairingRefresh } = open();
    expect(step.phone()).toBe("+47 987 65 432");
    vi.advanceTimersByTime(POLL_MS);
    expect(onRefresh).toHaveBeenCalledExactlyOnceWith(false);
    expect(onPairingRefresh).not.toHaveBeenCalled();
    account.update((row) => ({ ...row, lastDirectDispatchAt: 50 }));
    expect(step.received()).toBe(false);
    account.update((row) => ({ ...row, lastDirectDispatchAt: 150 }));
    expect(step.received()).toBe(true);
    TestBed.tick();
    vi.advanceTimersByTime(POLL_MS * 3);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("also reads who asks for access when WhatsApp has its own number", async () => {
    const { step, onPairingRefresh, allowWhatsApp } = open({ selfChatMode: false });
    vi.advanceTimersByTime(POLL_MS);
    expect(onPairingRefresh).toHaveBeenCalledTimes(1);
    expect(step.requests()).toEqual([request("default")]);
    allowWhatsApp.mockResolvedValueOnce(false);
    await step.allow(request("default"));
    expect(step.failure()).toBe("not approved");
    await step.allow(request("default"));
    expect(step.failure()).toBeNull();
    expect(step.allowed()).toBe("+47 12345678");
  });

  it("does not poll for direct messages that are switched off, or after the step closed", () => {
    const off = open({ dmPolicy: "disabled" });
    vi.advanceTimersByTime(POLL_MS * 2);
    expect(off.onRefresh).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const closed = open();
    TestBed.resetTestingModule();
    vi.advanceTimersByTime(POLL_MS * 2);
    expect(closed.onRefresh).not.toHaveBeenCalled();
  });
});
