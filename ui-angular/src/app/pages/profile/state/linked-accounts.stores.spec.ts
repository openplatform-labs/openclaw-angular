import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ChannelAccountsStore,
  DiscordIdentityStore,
  type ChannelAccount,
} from "./linked-accounts.stores";
import {
  createProfileGateway,
  createStore,
  profileClient,
  profileHello,
} from "./testing/profile-fixture";

const account = (overrides: Partial<ChannelAccount> = {}): ChannelAccount => ({
  channelId: "telegram",
  accountId: "default",
  label: "Telegram",
  available: true,
  senderIds: [],
  ...overrides,
});

function openGateway(request: (method: string, params?: unknown) => unknown) {
  return createProfileGateway({
    client: profileClient(request),
    hello: profileHello(["operator.read"]),
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("ChannelAccountsStore", () => {
  it("names accounts, issues a code and reads again on identity changes", async () => {
    vi.useFakeTimers();
    let accounts = [account(), account({ accountId: "second" }), account({ channelId: "slack" })];
    const request = vi.fn((_method: string, params?: unknown) =>
      JSON.stringify(params).includes('"code"')
        ? { code: "SYNTH", expiresAt: Date.now() + 1_000 }
        : { accounts },
    );
    const source = openGateway(request);
    const { store, destroy } = createStore(ChannelAccountsStore, source.gateway);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.rows().map((row) => row.title)).toEqual([
      "Telegram · default",
      "Telegram · second",
      "Telegram",
    ]);
    await store.requestCode(account({ accountId: "second" }));
    expect(store.rows().map((row) => row.code?.code)).toEqual([undefined, "SYNTH", undefined]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(store.rows()[1]?.code).toBeNull();

    accounts = [account({ senderIds: ["42"] })];
    source.emitEvent("sessions.changed", { reason: "patch" });
    expect(request).toHaveBeenCalledTimes(2);
    source.emitEvent("sessions.changed", { reason: "profile-identity" });
    await vi.advanceTimersByTimeAsync(0);
    expect(store.rows()[0]?.linked).toBe(true);
    destroy();
    source.emitEvent("sessions.changed", { reason: "profile-identity" });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("reports a failed read and stays idle without an identity", async () => {
    const request = vi.fn(() => {
      throw new Error("Channels unavailable");
    });
    const source = openGateway(request);
    const { store } = createStore(ChannelAccountsStore, source.gateway);
    await vi.waitFor(() => expect(store.error()).toContain("Channels unavailable"));
    source.publish({ selfUser: null });
    expect([store.available(), store.error()]).toEqual([false, null]);
    expect(request).toHaveBeenCalledOnce();
  });
});

describe("DiscordIdentityStore", () => {
  const discord = (overrides: Partial<ChannelAccount> = {}) =>
    account({ channelId: "discord", label: "Discord", ...overrides });

  it("connects through a reserved window and polls until linked", async () => {
    vi.useFakeTimers();
    let accounts = [discord(), discord({ accountId: "second" })];
    const request = vi.fn((_method: string, params?: unknown) => {
      const text = JSON.stringify(params);
      if (text.includes('"start"')) {
        return { requestId: "request-1", authorizationUrl: "https://discord.example.test/auth" };
      }
      if (text.includes('"poll"')) {
        accounts = [discord({ senderIds: ["7"] })];
        return { status: "linked" };
      }
      return { accounts };
    });
    vi.spyOn(window, "open").mockReturnValue(null);
    const source = openGateway(request);
    const { store } = createStore(DiscordIdentityStore, source.gateway);
    await vi.advanceTimersByTimeAsync(0);
    expect([store.accountId(), store.canConnect()]).toEqual(["default", true]);
    store.selectAccount("second");
    expect(store.accountId()).toBe("second");
    store.selectAccount("default");
    await store.connect();
    expect(store.authorizationUrl()).toBe("https://discord.example.test/auth");
    store.selectAccount("second");
    expect(store.accountId()).toBe("default");
    const before = request.mock.calls.length;
    source.emitEvent("sessions.changed", { reason: "profile-identity" });
    expect(request).toHaveBeenCalledTimes(before);
    await vi.advanceTimersByTimeAsync(1_500);
    expect([store.linked(), store.authorizationUrl()]).toEqual([true, null]);
  });

  it("explains an account that cannot be linked", async () => {
    const source = openGateway(() => ({ accounts: [] }));
    const { store } = createStore(DiscordIdentityStore, source.gateway);
    expect(store.unavailable()).toBe(false);
    await vi.waitFor(() => expect(store.unavailable()).toBe(true));
    expect(store.canConnect()).toBe(false);
  });
});
