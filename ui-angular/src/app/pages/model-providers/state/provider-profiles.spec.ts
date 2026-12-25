import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import {
  accountSummary,
  createProviderProfiles,
  type ProviderProfilesInput,
} from "./provider-profiles";
import { providerStatus } from "./status-presentation";
import { providerCard } from "./testing/provider-fixtures";

type Profile = ModelProviderCard["profiles"][number];

const oauth = (profileId: string, overrides: Partial<Profile> = {}): Profile => ({
  profileId,
  type: "oauth",
  status: "ok",
  displayName: profileId,
  ...overrides,
});

function card(profiles: Profile[], overrides: Partial<ModelProviderCard> = {}): ModelProviderCard {
  return providerCard({
    profiles,
    profileOrders: { openai: profiles.map((profile) => profile.profileId) },
    profileOrderExplicitProviders: ["openai"],
    ...overrides,
  });
}

const usage = (percent: number) => ({
  updatedAt: 1,
  providers: [
    { provider: "openai", displayName: "OpenAI", windows: [{ label: "5h", usedPercent: percent }] },
  ],
});

function mount(initial: ModelProviderCard, overrides: Partial<ProviderProfilesInput> = {}) {
  const calls = {
    onProfileOrderChange: vi.fn<ProviderProfilesInput["onProfileOrderChange"]>(),
    onClearConfigOrder: vi.fn<ProviderProfilesInput["onClearConfigOrder"]>(),
    onRenameProfile: vi.fn<ProviderProfilesInput["onRenameProfile"]>(async () => true),
    onRequestLogout: vi.fn<ProviderProfilesInput["onRequestLogout"]>(),
    onSignInAgain: vi.fn<NonNullable<ProviderProfilesInput["onSignInAgain"]>>(),
  };
  const input = signal<ProviderProfilesInput & { card: ModelProviderCard }>({
    card: initial,
    busy: {},
    canMutate: true,
    mutationBlockedReason: null,
    profileOrders: {},
    ...calls,
    ...overrides,
  });
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) {
      destroyed = true;
      injector.destroy();
    }
  };
  onTestFinished(destroy);
  const profiles = runInInjectionContext(injector, () => createProviderProfiles(input));
  TestBed.tick();
  return {
    ...calls,
    profiles,
    destroy,
    set(patch: Partial<ProviderProfilesInput & { card: ModelProviderCard }>) {
      input.update((current) => ({ ...current, ...patch }));
      TestBed.tick();
    },
  };
}

type UsageRequest = { profileId: string; signal: AbortSignal } & PromiseWithResolvers<unknown>;

function usageGateway() {
  const requests: UsageRequest[] = [];
  const client = gatewayClient((method, params, options) => {
    expect(method).toBe("codex.accountUsage");
    // SAFETY: the test below checks the parameters of these requests.
    const { profileId } = params as { profileId: string };
    const request = {
      profileId,
      signal: options?.signal ?? new AbortController().signal,
      ...Promise.withResolvers<unknown>(),
    };
    requests.push(request);
    return request.promise;
  });
  return { client, requests };
}

describe("account limits", () => {
  it("compares accounts and keeps a reading while a new revision loads", async () => {
    const { client, requests } = usageGateway();
    const scope = { client, agentId: "main", revision: 0 };
    const page = mount(card([oauth("one"), oauth("two")]), { accountUsage: scope });
    expect(requests.map(({ profileId }) => profileId)).toEqual(["one", "two"]);
    expect(page.profiles.chart()?.tracks.map(({ label }) => label)).toEqual(["5h", "Week"]);
    requests[0]?.resolve(usage(95));
    requests[1]?.reject(new Error("no access"));
    await vi.waitFor(() => expect(page.profiles.chart()?.loading).toBe(false));
    expect(page.profiles.chart()?.tracks).toMatchObject([
      {
        label: "5h",
        segments: [
          { id: "one", percent: 5, tone: "error" },
          { id: "two", percent: null },
        ],
      },
    ]);
    expect(page.profiles.chart()?.failures).toMatchObject([{ id: "two" }]);

    // The page passes a new object on every change. Only a new revision reads again.
    page.set({ accountUsage: { ...scope } });
    expect(requests).toHaveLength(2);
    page.set({ accountUsage: { ...scope, revision: 1 } });
    expect(requests).toHaveLength(4);
    expect(page.profiles.chart()?.tracks[0]?.segments[0]?.percent).toBe(5);
    requests[2]?.resolve(usage(40));
    await vi.waitFor(() => expect(page.profiles.chart()?.tracks[0]?.segments[0]?.percent).toBe(60));
  });

  it("drops the readings of another agent and stops with the page", async () => {
    const { client, requests } = usageGateway();
    const page = mount(card([oauth("one")]), {
      accountUsage: { client, agentId: "main", revision: 0 },
    });
    expect(page.profiles.chart()).toBeNull();
    page.set({ accountUsage: { client, agentId: "ops", revision: 0 } });
    expect(requests[0]?.signal.aborted).toBe(true);
    requests[0]?.resolve(usage(10));
    requests[1]?.resolve(usage(80));
    await vi.waitFor(() =>
      expect(page.profiles.rows()[0]?.usage?.snapshot?.windows[0]?.usedPercent).toBe(80),
    );
    page.set({ accountUsage: { client, agentId: "ops", revision: 1 } });
    page.destroy();
    expect(requests[2]?.signal.aborted).toBe(true);
  });

  it("asks for no limits without the scope", () => {
    const { requests } = usageGateway();
    const page = mount(card([oauth("one"), oauth("two")]), { accountUsage: null });
    expect(requests).toEqual([]);
    expect(page.profiles.chart()).toBeNull();
    expect(page.profiles.rows()).toHaveLength(2);
  });
});

describe("account order", () => {
  it("moves an account, unless the order is locked, partial or read-only", () => {
    const profiles = [oauth("one"), oauth("two"), oauth("three")];
    const page = mount(card(profiles));
    page.profiles.move("one", "three");
    expect(page.onProfileOrderChange).toHaveBeenLastCalledWith("openai", "openai", [
      "two",
      "three",
      "one",
    ]);
    const blocked = [
      { card: card(profiles, { profileOrderLocks: { openai: "auth-config" as const } }) },
      { card: card(profiles, { profileOrders: { openai: ["one"] } }) },
      { card: card(profiles), canMutate: false, mutationBlockedReason: "Read-only" },
    ];
    for (const patch of blocked) {
      page.set(patch);
      expect(page.profiles.rows()[0]?.reorder.enabled).toBe(false);
      expect(page.profiles.rows()[0]?.reorder.blocked).toBeTruthy();
      page.profiles.move("one", "three");
    }
    expect(page.onProfileOrderChange).toHaveBeenCalledTimes(1);
  });

  it("keeps API keys in place when a column of the chart moves", () => {
    const { client } = usageGateway();
    const page = mount(card([oauth("one"), oauth("key", { type: "api_key" }), oauth("two")]), {
      accountUsage: { client, agentId: "main", revision: 0 },
    });
    // Charted accounts have no row until they are opened.
    expect(page.profiles.rows().map(({ profile }) => profile.profileId)).toEqual(["key"]);
    expect(page.profiles.rows()[0]?.reorder.slots).toHaveLength(3);
    page.profiles.toggleAccount("two");
    expect(page.profiles.rows().map(({ profile }) => profile.profileId)).toEqual(["key", "two"]);
    const button = document.createElement("button");
    button.addEventListener("keydown", (event) => page.profiles.columns.moveByKey(event, 0));
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(page.onProfileOrderChange).toHaveBeenCalledWith("openai", "openai", [
      "two",
      "key",
      "one",
    ]);
  });
});

describe("column dragging", () => {
  function chart() {
    const track = document.createElement("div");
    const cells = [0, 100].map((left) => {
      const cell = document.createElement("button");
      cell.setPointerCapture = () => undefined;
      cell.hasPointerCapture = () => false;
      cell.getBoundingClientRect = () => new DOMRect(left, 0, 100, 20);
      track.append(cell);
      return cell;
    });
    track.getBoundingClientRect = () => new DOMRect(0, 0, 200, 20);
    document.body.append(track);
    onTestFinished(() => track.remove());
    return { track, cells };
  }
  const pointer = (type: string, clientX: number) =>
    new PointerEvent(type, { clientX, clientY: 10, pointerId: 1, isPrimary: true });
  function grab() {
    const { client } = usageGateway();
    const page = mount(card([oauth("one"), oauth("two")]), {
      accountUsage: { client, agentId: "main", revision: 0 },
    });
    const { track, cells } = chart();
    const { columns } = page.profiles;
    cells[0]?.addEventListener("pointerdown", (event) => columns.start(event, 0, track));
    cells[0]?.dispatchEvent(pointer("pointerdown", 50));
    return { page, columns };
  }

  it("drops a column where the pointer is and ignores the click that follows", () => {
    const { page, columns } = grab();
    window.dispatchEvent(pointer("pointermove", 140));
    expect([columns.grabbed(), columns.offset(0), columns.offset(1)]).toEqual([0, 90, -100]);
    window.dispatchEvent(pointer("pointerup", 140));
    expect(page.onProfileOrderChange).toHaveBeenCalledWith("openai", "openai", ["two", "one"]);
    expect(columns.grabbed()).toBeNull();
    expect(columns.acceptsClick(new MouseEvent("click", { detail: 1 }))).toBe(false);
    expect(columns.acceptsClick(new MouseEvent("click", { detail: 0 }))).toBe(true);
  });

  it("moves nothing after Escape or when the page closes", () => {
    const { page, columns } = grab();
    window.dispatchEvent(pointer("pointermove", 140));
    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    document.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    window.dispatchEvent(pointer("pointerup", 140));
    expect(columns.grabbed()).toBeNull();
    const second = grab();
    window.dispatchEvent(pointer("pointermove", 140));
    second.page.destroy();
    const later = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    document.dispatchEvent(later);
    expect(later.defaultPrevented).toBe(false);
    expect(page.onProfileOrderChange).not.toHaveBeenCalled();
    expect(second.page.onProfileOrderChange).not.toHaveBeenCalled();
  });
});

describe("account actions", () => {
  it("keeps the name editor open until the name is saved", async () => {
    const page = mount(card([oauth("one", { renameSupported: true })]));
    page.onRenameProfile.mockResolvedValueOnce(false);
    page.profiles.startRename("one");
    page.profiles.editName("one", "Work");
    await expect(page.profiles.saveRename("one")).resolves.toBe(false);
    expect(page.profiles.rows()[0]?.rename).toEqual({ draft: "Work", saving: false });
    page.set({ busy: { "rename:one": true } });
    await expect(page.profiles.saveRename("one")).resolves.toBe(false);
    expect(page.onRenameProfile).toHaveBeenCalledTimes(1);
    page.set({ busy: {} });
    await expect(page.profiles.saveRename("one")).resolves.toBe(true);
    expect(page.profiles.rows()[0]?.rename?.draft).toBeNull();
  });

  it("signs out one account, and disconnects only where the provider offers it", () => {
    const target = {
      provider: "openai",
      profileIds: ["one", "two"],
      oauthAccountActions: { disconnect: { label: "Disconnect" } },
    };
    const profile = oauth("one", { logoutSupported: true });
    const page = mount(card([profile], { logoutTargets: [target] }));
    page.profiles.requestLogout("one", true);
    expect(page.onRequestLogout).toHaveBeenLastCalledWith({
      cardId: "openai",
      label: "one",
      target: { provider: "openai", profileIds: ["one"] },
      disconnect: { label: "Disconnect" },
    });
    const { oauthAccountActions: _, ...plain } = target;
    page.set({ card: card([profile], { logoutTargets: [plain] }) });
    page.profiles.requestLogout("one", true);
    page.set({ busy: { "logout:openai": true } });
    page.profiles.requestLogout("one");
    expect(page.onRequestLogout).toHaveBeenCalledTimes(1);
  });

  it("offers a new sign-in only for an account that needs it", () => {
    const page = mount(card([oauth("ok"), oauth("old", { status: "expired" })]), {
      canSignInAgain: () => true,
    });
    expect(page.profiles.rows().map(({ canSignInAgain }) => canSignInAgain)).toEqual([false, true]);
    page.profiles.signInAgain("ok");
    page.set({ loginBusy: true });
    page.profiles.signInAgain("old");
    expect(page.onSignInAgain).not.toHaveBeenCalled();
    page.set({ loginBusy: false });
    page.profiles.signInAgain("old");
    expect(page.onSignInAgain).toHaveBeenCalledWith("openai", "old");
  });

  it("offers a saved account of the failed provider as a replacement", () => {
    const cards = [
      card(
        [oauth("ada.l@example.com", { source: "saved" }), oauth("env", { source: "external" })],
        {
          profileProviderIds: { "ada.l@example.com": "openai", env: "openai" },
          apiKey: { source: "env", envVar: "OPENAI_API_KEY" },
        },
      ),
    ];
    const { accounts, keySources } = accountSummary(cards, "openai");
    expect(accounts.map(({ canUse, initials }) => [canUse, initials])).toEqual([
      [true, "AL"],
      [false, "EN"],
    ]);
    expect(keySources).toHaveLength(1);
    expect(accountSummary(cards).accounts.some(({ canUse }) => canUse)).toBe(false);
  });
});

describe("provider status", () => {
  it("reports the most urgent problem first", () => {
    const profiles = [oauth("one")];
    const low = { windows: [{ label: "Week", usedPercent: 92 }] };
    const limits = { provider: "anthropic" as const, displayName: "Anthropic", ...low };
    const ready = { id: "anthropic", catalogStatus: "ready" as const, usage: limits };
    expect(providerStatus(card(profiles, ready))?.label).toContain("Week");
    expect(providerStatus(card(profiles, { catalogStatus: "ready" }))?.kind).toBe("ok");
    expect(
      providerStatus(card(profiles, { ...ready, catalogStatus: "auth-rejected" })),
    ).toMatchObject({ kind: "danger" });
    expect(
      providerStatus(card(profiles, { auth: { kind: "missing" }, catalogStatus: "unavailable" })),
    ).toMatchObject({ kind: "danger" });
  });
});
