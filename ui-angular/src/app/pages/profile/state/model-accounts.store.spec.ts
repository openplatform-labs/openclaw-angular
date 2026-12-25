import type {
  UserModelAccount,
  UsersAuthConnectCatalogResult,
  UsersAuthConnectStatusResult,
  WizardStep,
} from "@openclaw/gateway-protocol";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NavigationService } from "../../../core/routing/navigation.service";
import {
  GATEWAY_DEFAULT_ACCOUNT,
  MODEL_ACCOUNTS_TARGET,
  ModelAccountsStore,
  type ModelAccountsTarget,
} from "./model-accounts.store";
import {
  createProfileGateway,
  createStore,
  profileClient,
  profileHello,
} from "./testing/profile-fixture";

const personal: UserModelAccount = {
  authProfileId: "openai:personal",
  provider: "openai",
  label: "Personal",
  authType: "oauth",
  selected: true,
};
const work = { ...personal, authProfileId: "openai:work", label: "Work", selected: false };
const catalog: UsersAuthConnectCatalogResult = {
  providers: [
    { id: "openai", label: "OpenAI", methods: [{ id: "browser", label: "Browser sign-in" }] },
    { id: "xai", label: "Grok", methods: [{ id: "api-key", label: "API key" }] },
  ],
};
const redirect: WizardStep = { id: "redirect", type: "text", message: "Paste the redirect URL" };

function inventory(accounts: UserModelAccount[]) {
  return {
    profileId: "profile-1",
    accounts,
    links: accounts
      .filter((account) => account.selected)
      .map(({ provider, authProfileId }) => ({ provider, authProfileId, updatedAt: 1 })),
  };
}

type Handler = (method: string, params?: unknown) => unknown;

async function open(
  handle: Handler = (method) => {
    throw new Error(`Unexpected request: ${method}`);
  },
  options: {
    accounts?: UserModelAccount[];
    scopes?: string[];
    gatewayUrl?: string;
    step?: WizardStep;
    expiresInMs?: number;
  } = {},
) {
  let listed = inventory(options.accounts ?? []);
  let statusCalls = 0;
  const request = vi.fn<Handler>((method, params) => {
    switch (method) {
      case "users.listModelAccounts":
        return listed;
      case "users.authConnect.catalog":
        return catalog;
      case "users.authConnect.start":
        return {
          connectId: "connect-1",
          expiresAtMs: Date.now() + (options.expiresInMs ?? 60_000),
        };
      case "users.authConnect.status":
        if (statusCalls++ === 0) {
          return { status: "pending", step: options.step ?? redirect };
        }
    }
    return handle(method, params);
  });
  const client = () => profileClient(request, options.gatewayUrl);
  const source = createProfileGateway({ client: client(), hello: profileHello(options.scopes) });
  let profileId = "profile-1";
  let reconnect: string | null = null;
  let refresh = () => {};
  const target: ModelAccountsTarget = {
    read: () => ({
      gateway: source.gateway.snapshot,
      identityId: "profile-1",
      profileId,
      reconnect,
    }),
    subscribe: (listener) => source.gateway.subscribe(listener),
    subscribeRefresh: (listener) => {
      refresh = listener;
      return () => (refresh = () => {});
    },
  };
  const replace = vi.fn(async () => {
    reconnect = null;
    return true;
  });
  const { store, destroy } = createStore(ModelAccountsStore, source.gateway, [
    { provide: MODEL_ACCOUNTS_TARGET, useValue: target },
    { provide: NavigationService, useValue: { replace } },
  ]);
  await vi.advanceTimersByTimeAsync(0);
  return {
    store,
    source,
    request,
    replace,
    destroy,
    refresh: () => refresh(),
    list: (accounts: UserModelAccount[]) => (listed = inventory(accounts)),
    calls: (method: string) => request.mock.calls.filter(([called]) => called === method),
    replaceClient: () => source.publish({ client: client() }),
    setProfile(value: string) {
      profileId = value;
      source.publish({});
    },
    requestReconnect(provider: string) {
      reconnect = provider;
      source.publish({});
    },
    async start(provider = "openai") {
      store.openSignIn();
      await vi.advanceTimersByTimeAsync(0);
      store.selectProvider(provider);
      await store.startConnect();
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const chosen = (store: ModelAccountsStore) => store.rows()[0]?.value;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("ModelAccountsStore", () => {
  it.each<[string, Partial<ApplicationGatewaySnapshot>]>([
    ["identity", { selfUser: null }],
    ["write", { hello: profileHello(["operator.read"]) }],
  ])("explains the %s restriction", async (reason, patch) => {
    const h = await open(undefined, { accounts: [personal] });
    expect(h.store.unavailableReason()).toBeNull();
    h.source.publish(patch);
    expect(h.store.unavailableReason()).toBe(reason);
    expect(h.store.rows()).toEqual([]);
    h.store.openSignIn();
    expect(h.calls("users.authConnect.catalog")).toHaveLength(0);
  });

  it("keeps saved accounts, disabled, while disconnected", async () => {
    const h = await open(undefined, { accounts: [personal] });
    h.source.publish({ phase: "reconnecting" });
    expect(h.store.busy()).toBe(true);
    expect(chosen(h.store)).toBe(personal.authProfileId);
    h.source.publish({ phase: "connected" });
    h.setProfile("");
    expect(h.store.unavailableReason()).toBe("profile");
  });

  it("groups accounts, names duplicates and keeps unknown links", async () => {
    const twin = { ...work, label: "Personal" };
    const h = await open(undefined, { accounts: [personal, twin] });
    const row = h.store.rows()[0];
    expect(row?.options.map((option) => option.value)).toEqual([
      personal.authProfileId,
      twin.authProfileId,
      GATEWAY_DEFAULT_ACCOUNT,
    ]);
    expect(row?.options[0]?.description).toContain(personal.authProfileId);
    h.request.mockReturnValueOnce({ ...inventory([personal]), accounts: [] });
    h.refresh();
    await settle();
    expect(h.store.rows()[0]?.options).toHaveLength(2);
    expect(chosen(h.store)).toBe(personal.authProfileId);
  });

  it("distinguishes loading, empty and failed inventories", async () => {
    const h = await open();
    expect(h.store.inventoryPhase()).toBe("empty");
    const pending = Promise.withResolvers<unknown>();
    h.request.mockReturnValueOnce(pending.promise);
    h.refresh();
    expect([h.store.inventoryPhase(), h.store.busy()]).toEqual(["empty", true]);
    pending.reject(new Error("Inventory unavailable"));
    await settle();
    expect(h.store.inventoryPhase()).toBe("failed");
    expect(h.store.inventoryError()).toContain("Inventory unavailable");
  });

  it("refreshes on credential events and appends later pages", async () => {
    const h = await open(undefined, { accounts: [personal] });
    h.source.emitEvent("chat.metadata.changed", { authChanged: false });
    expect(h.calls("users.listModelAccounts")).toHaveLength(1);
    h.request.mockReturnValueOnce({ ...inventory([personal]), nextCursor: "page-2" });
    h.source.emitEvent("chat.metadata.changed");
    await settle();
    expect(h.store.hasMore()).toBe(true);
    h.request.mockReturnValueOnce({ ...inventory([work]), links: inventory([personal]).links });
    h.store.loadMore();
    await settle();
    expect(h.request).toHaveBeenLastCalledWith("users.listModelAccounts", {
      profileId: "profile-1",
      cursor: "page-2",
    });
    expect(h.store.rows()[0]?.options).toHaveLength(3);
    expect(h.store.hasMore()).toBe(false);
    h.destroy();
    h.source.emitEvent("chat.metadata.changed");
    expect(h.calls("users.listModelAccounts")).toHaveLength(3);
  });

  it("shows a choice at once and clears it optimistically", async () => {
    const selecting = Promise.withResolvers<unknown>();
    const clearing = Promise.withResolvers<unknown>();
    const h = await open(
      (method) => (method === "users.selectModelAccount" ? selecting.promise : clearing.promise),
      { accounts: [personal, work] },
    );
    const select = h.store.chooseAccount("openai", work.authProfileId);
    expect([chosen(h.store), h.store.saving()]).toEqual([work.authProfileId, true]);
    const saved = [
      { ...personal, selected: false },
      { ...work, selected: true },
    ];
    h.list(saved);
    selecting.resolve({ links: inventory(saved).links });
    await select;
    await settle();
    expect([chosen(h.store), h.store.saving()]).toEqual([work.authProfileId, false]);
    expect(h.store.notice()).toBe("selected");
    const clear = h.store.chooseAccount("openai", GATEWAY_DEFAULT_ACCOUNT);
    expect(chosen(h.store)).toBe(GATEWAY_DEFAULT_ACCOUNT);
    h.list([{ ...personal, selected: false }, work]);
    clearing.resolve({ links: [] });
    await clear;
    await settle();
    expect(h.store.notice()).toBe("cleared");
    expect(h.request).toHaveBeenCalledWith("users.unlinkAuthProfile", {
      profileId: "profile-1",
      provider: "openai",
    });
  });

  it.each(["rejection", "replacement"])("restores a choice after %s", async (outcome) => {
    const pending = Promise.withResolvers<unknown>();
    const h = await open(() => pending.promise, { accounts: [personal, work] });
    const change = h.store.chooseAccount("openai", work.authProfileId);
    if (outcome === "rejection") {
      pending.reject(new Error("Selection rejected"));
    } else {
      h.replaceClient();
      expect([h.store.saving(), chosen(h.store)]).not.toContain(work.authProfileId);
    }
    await change;
    await settle();
    expect([chosen(h.store), h.store.saving()]).toEqual([personal.authProfileId, false]);
    if (outcome === "rejection") {
      expect(h.store.error()).toContain("Selection rejected");
    } else {
      pending.resolve({ links: inventory([{ ...work, selected: true }]).links });
      await settle();
      expect(chosen(h.store)).toBe(personal.authProfileId);
    }
  });

  it("links a drafted id only for administrators", async () => {
    const reply = { links: inventory([{ ...work, selected: true }]).links };
    const plain = await open(() => reply);
    plain.store.setLinkDraft("openai:work");
    await plain.store.submitLink();
    expect(plain.calls("users.linkAuthProfile")).toHaveLength(0);
  });

  it("links a drafted id and clears the draft", async () => {
    const h = await open(() => ({ links: inventory([{ ...work, selected: true }]).links }), {
      scopes: ["operator.write", "operator.admin"],
    });
    h.store.setLinkDraft(" openai:work ");
    await h.store.submitLink();
    expect(h.request).toHaveBeenCalledWith("users.linkAuthProfile", {
      profileId: "profile-1",
      authProfileId: "openai:work",
    });
    expect(h.store.linkDraft()).toBe("");
  });

  it("discards an inventory reply for the previous profile", async () => {
    const h = await open();
    const old = Promise.withResolvers<unknown>();
    h.request.mockReturnValueOnce(old.promise);
    h.refresh();
    h.setProfile("profile-2");
    await settle();
    old.resolve(inventory([personal]));
    await settle();
    expect(h.store.rows()).toEqual([]);
  });

  it("polls the sign-in and reports the new account", async () => {
    const h = await open(() => ({
      status: "connected",
      authProfileId: personal.authProfileId,
      links: inventory([personal]).links,
    }));
    await h.start();
    expect(h.store.step()?.id).toBe("redirect");
    h.list([personal]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(h.store.connecting()).toBe(false);
    expect(h.store.notice()).toBe("connected");
    expect(chosen(h.store)).toBe(personal.authProfileId);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.calls("users.authConnect.status")).toHaveLength(2);
  });

  it("cancels while an answer is pending and ignores the late completion", async () => {
    const answer = Promise.withResolvers<UsersAuthConnectStatusResult>();
    const h = await open((method) =>
      method === "users.authConnect.answer" ? answer.promise : { status: "cancelled" },
    );
    await h.start();
    void h.store.answerStep("redirect", "https://example.test/callback");
    expect(h.store.cancelBusy()).toBe(false);
    await expect(h.store.cancelSignIn()).resolves.toBe(true);
    answer.resolve({ status: "connected", authProfileId: "x", links: [] });
    await settle();
    expect(h.store.notice()).toBe("cancelled");
    expect(h.store.signIn()).toBeNull();
  });

  it("drops a sensitive answer when it is submitted", async () => {
    const saving = Promise.withResolvers<unknown>();
    const step: WizardStep = { id: "key", type: "text", title: "API key", sensitive: true };
    const h = await open(() => saving.promise, { step });
    await h.start("xai");
    h.store.setStepValue("key", "synthetic-key");
    void h.store.answerStep("key", "synthetic-key");
    expect(h.store.stepValue()).toBeUndefined();
    expect(h.request).toHaveBeenLastCalledWith("users.authConnect.answer", {
      profileId: "profile-1",
      connectId: "connect-1",
      stepId: "key",
      value: "synthetic-key",
    });
    saving.resolve({ status: "cancelled" });
    await settle();
  });

  it("offers a manual status check after polling fails", async () => {
    const check = Promise.withResolvers<unknown>();
    let polls = 0;
    const h = await open(() => {
      if (++polls === 1) {
        throw new Error("Gateway disconnected");
      }
      return check.promise;
    });
    await h.start();
    h.store.setStepValue("redirect", "https://example.test/callback");
    await vi.advanceTimersByTimeAsync(10_000);
    expect([polls, h.store.canCheckStatus()]).toEqual([1, true]);
    const checking = h.store.checkStatus();
    expect([h.store.checkingStatus(), h.store.canCheckStatus()]).toEqual([true, true]);
    check.reject(new Error("Still disconnected"));
    await checking;
    expect(h.store.checkingStatus()).toBe(false);
    expect(h.store.canCheckStatus()).toBe(true);
    expect(h.store.stepValue()).toBe("https://example.test/callback");
  });

  it("opens the requested provider after the active sign-in ends", async () => {
    const h = await open(() => ({ status: "cancelled" }));
    await h.start();
    h.requestReconnect("xai");
    expect(h.replace).not.toHaveBeenCalled();
    await h.store.cancelSignIn();
    await settle();
    expect(h.store.signInProvider()?.id).toBe("xai");
    expect(h.replace).toHaveBeenCalledExactlyOnceWith("profile", {
      hash: "#settings-profile-model-accounts",
    });
  });

  it("shows the gateway address without credentials", async () => {
    const h = await open(undefined, {
      gatewayUrl: "wss://synthetic-user:synthetic-pw@test.invalid/control?token=synthetic#x",
    });
    expect(h.store.gatewayEndpoint()).toBe("wss://test.invalid/control");
    expect(h.store.personLabel()).toBe("Ada");
  });
});
