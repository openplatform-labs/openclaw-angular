import type { ModelAuthStatusProfile } from "@openclaw-src/gateway/server-methods/models-auth-status.types.ts";
import type { UsageSummary } from "@openclaw-src/infra/provider-usage.types.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { mount, type } from "../../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { eventually, settle } from "../../agents/state/testing/page-fixture";
import { AccountSummary } from "../login/account-summary";
import { accountSummary, type ProviderProfilesInput } from "../state/provider-profiles";
import { providerCard } from "../state/testing/provider-fixtures";
import { ProviderProfilesView } from "./provider-profiles";

prepareJsdomForCarbon();
beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "elementFromPoint");
});

const oauth = (
  profileId: string,
  overrides: Partial<ModelAuthStatusProfile> = {},
): ModelAuthStatusProfile => ({ profileId, type: "oauth", status: "ok", ...overrides });

function orderedCard(
  orders: ModelProviderCard["profileOrders"],
  overrides: Partial<ModelProviderCard> = {},
): ModelProviderCard {
  const entries = Object.entries(orders).flatMap(([owner, ids]) =>
    ids.map((id) => [id, owner] as const),
  );
  return providerCard({
    profiles: entries.map(([id]) => oauth(id)),
    profileProviderIds: Object.fromEntries(entries),
    profileOrders: orders,
    ...overrides,
  });
}
const pair = { openai: ["openai:one", "openai:two"] };
const shared = () =>
  orderedCard(
    {
      "credential-owner": ["account:one", "account:two", "account:three"],
      "other-owner": ["account:other"],
    },
    { id: "route-one" },
  );

const input = (overrides: Partial<ProviderProfilesInput> = {}): ProviderProfilesInput => ({
  busy: {},
  canMutate: true,
  mutationBlockedReason: null,
  profileOrders: {},
  onProfileOrderChange: vi.fn(),
  onClearConfigOrder: vi.fn(),
  onRenameProfile: vi.fn(async () => true),
  onRequestLogout: vi.fn(),
  ...overrides,
});

function show(card: ModelProviderCard, view = input()) {
  const page = mount(ProviderProfilesView, { card, view });
  return {
    ...page,
    account: (id: string) => page.query(`[data-profile-id="${id}"]`),
    accountText: (id: string) => page.text(page.get(`[data-profile-id="${id}"]`)),
    order: () => page.all("[data-profile-id]").map((row) => row.dataset["profileId"]),
    grips: () => page.all<HTMLButtonElement>(".model-providers__profile-grip"),
  };
}

const key = (target: Element, name: string) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }),
  );

function pointer(target: Element, name: string, at = { x: 20, y: 75 }): void {
  const event = new MouseEvent(name, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: at.x,
    clientY: at.y,
  });
  Object.defineProperty(event, "pointerId", { value: 7 });
  target.dispatchEvent(event);
}

/** Four rows below each other, and the third one under the pointer. */
function showForDrag(view: ProviderProfilesInput) {
  const page = show(shared(), view);
  const rows = page.all("[data-profile-id]");
  let top = 0;
  for (const [index, row] of rows.entries()) {
    const height = [80, 120, 100, 100][index]!;
    const start = top;
    vi.spyOn(row, "getBoundingClientRect").mockImplementation(() => {
      const offset = Number.parseFloat(row.style.translate.split(" ")[1] ?? "0");
      return new DOMRect(0, start + offset, 100, height);
    });
    top += height;
  }
  const target = page.account("account:three")!;
  const hitTest = vi.fn((): Element | null => target);
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: hitTest });
  const grip = page.grips()[0]!;
  return {
    ...page,
    rows,
    row: rows[0]!,
    grip,
    target,
    hitTest,
    drag() {
      pointer(grip, "pointerdown");
      pointer(grip, "pointermove", { x: 40, y: 285 });
    },
    drop: () => pointer(grip, "pointerup", { x: 40, y: 285 }),
  };
}

describe("an account", () => {
  it("says until when to sign in again, and then that it has to", () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 11, 5, 12).getTime());
    const deadline = new Date(2026, 11, 6, 12).getTime();
    const profile = oauth("test:plan", { refreshExpiresAt: deadline });
    const page = show(providerCard({ profiles: [profile] }));
    const update = (next: Partial<ModelAuthStatusProfile>) =>
      page.set("card", providerCard({ profiles: [{ ...profile, ...next }] }));
    expect(page.text()).toContain("Sign in again by Sun, Dec 6");

    update({ refreshExpiresAt: Date.now() - 1, status: "expired", reasonCode: "expired" });
    expect(page.text()).toContain("Sign-in expired");
    expect(page.text()).not.toMatch(/Access unconfirmed|Sign in again by/u);

    update({ status: "expired", reasonCode: "refresh_failed" });
    expect(page.text()).toContain("Access unconfirmed");
    expect(page.text()).toContain("Sign in again by Sun, Dec 6");

    update({ refreshExpiresAt: Date.now(), status: "expired", reasonCode: "refresh_failed" });
    expect(page.text()).toContain("Sign-in expired");
    expect(page.text()).not.toMatch(/Access unconfirmed|Sign in again by/u);
  });

  it("names itself by its kind, with a number only where two are alike", () => {
    const token = { type: "token", status: "static" } as const;
    const ids = ["openai:token-a", "openai:oauth", "openai:token-b", "openai:named"];
    const page = show(
      providerCard({
        profiles: [
          oauth(ids[0]!, token),
          oauth(ids[1]!),
          oauth(ids[2]!, token),
          oauth(ids[3]!, { ...token, email: "ops@example.com" }),
        ],
        profileOrders: { openai: ids },
      }),
    );
    expect(page.texts(".model-providers__profile-copy strong")).toEqual([
      "Access token 1",
      "Signed-in account",
      "Access token 2",
      "ops@example.com",
    ]);
  });

  it("is renamed in its place, and the focus comes back", async () => {
    let answer = false;
    const onRenameProfile = vi.fn(async () => answer);
    const profile = oauth("openai:one", { displayName: "Studio", renameSupported: true });
    const page = show(providerCard({ profiles: [profile] }), input({ onRenameProfile }));
    const rename = () => page.button("Rename Studio");
    const field = () => page.get<HTMLInputElement>("app-account-name-editor input");
    const form = () => page.get<HTMLFormElement>("app-account-name-editor form");
    const submit = async () => {
      form().dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
      await settle();
    };
    rename().click();
    await settle();
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe("Studio");
    expect(field().selectionEnd).toBe("Studio".length);
    const outside = vi.fn();
    document.addEventListener("keydown", outside, { once: true });
    key(field(), "Escape");
    await settle();
    expect(outside).not.toHaveBeenCalled();
    document.removeEventListener("keydown", outside);
    expect(page.query("app-account-name-editor")).toBeNull();
    expect(document.activeElement).toBe(rename());

    rename().click();
    await settle();
    type(field(), "Office");
    await submit();
    expect(onRenameProfile).toHaveBeenCalledOnce();
    expect(field().value).toBe("Office");
    answer = true;
    await submit();
    expect(page.query("app-account-name-editor")).toBeNull();
    expect(document.activeElement).toBe(rename());
  });

  it("offers a new sign-in where it helps, and not while another one runs or without rights", () => {
    const failed = oauth("openai:failed@example.com", {
      email: "failed@example.com",
      status: "expired",
      reasonCode: "refresh_failed",
    });
    const card = providerCard({ profiles: [failed] });
    const view = input({ canSignInAgain: () => true, onSignInAgain: vi.fn() });
    const page = show(card, view);
    const again = () => page.query<HTMLButtonElement>("[data-models-sign-in-again]");
    expect(again()?.textContent?.trim()).toBe("Sign in again");
    expect(again()?.getAttribute("aria-label")).toBe("Sign in again as failed@example.com");
    page.set("view", { ...view, loginBusy: true });
    expect(again()?.disabled).toBe(true);
    page.set("view", { ...view, canMutate: false, mutationBlockedReason: "Read-only" });
    expect(again()?.disabled).toBe(true);
    expect(again()?.title).toBe("Read-only");
    page.set("view", { ...view, canSignInAgain: () => false });
    expect(again()).toBeNull();
    expect(page.accountText(failed.profileId)).toContain("Access unconfirmed");
  });

  it.each([undefined, "auth-rejected"] as const)(
    "is judged by itself, in the row and before a sign-in, with the models %s",
    (catalogStatus) => {
      const expiring = oauth("example:short", {
        status: "expiring",
        expiry: { at: 4_000_000, remainingMs: 3_600_000, label: "1h" },
      });
      const expired = oauth("example:elapsed", {
        status: "expired",
        expiry: { at: 1, remainingMs: -1, label: "0m" },
      });
      const refreshing = oauth("example:refreshing", { status: "expired", reasonCode: "expired" });
      const failed = oauth("example:failed", { status: "expired", reasonCode: "refresh_failed" });
      const missing = oauth("example:missing", {
        status: "missing",
        reasonCode: "missing_credential",
      });
      const external = oauth("example:external", {
        expiry: { at: 1, remainingMs: -1, label: "0m" },
        status: "expired",
        externallyManaged: true,
        source: "external",
      });
      const token = oauth("example:static", {
        type: "token",
        status: "expired",
        reasonCode: "expired",
      });
      const healthy = oauth("example:healthy");
      const card = providerCard({
        id: "example",
        ...(catalogStatus ? { catalogStatus } : {}),
        profiles: [expiring, expired, refreshing, failed, missing, external, token, healthy],
      });
      const rows = show(card, input({ canSignInAgain: () => true, onSignInAgain: vi.fn() }));
      expect(
        rows
          .all("[data-models-sign-in-again]")
          .map((button) => button.getAttribute("data-models-sign-in-again")),
      ).toEqual([expiring, expired, failed, missing].map(({ profileId }) => profileId));
      const summary = mount(AccountSummary, { summary: accountSummary([card]), disabled: false });
      for (const page of [rows, summary]) {
        const said = (profile: ModelAuthStatusProfile) =>
          page.text(page.get(`[data-profile-id="${profile.profileId}"]`));
        expect(said(expiring)).toContain("Account access expires in 1h");
        expect(said(expired)).toContain("Access token expired");
        expect(said(expired).match(/Access unconfirmed/gu)).toHaveLength(1);
        expect(said(refreshing)).toContain("Refreshing");
        expect(said(refreshing)).not.toContain("Sign in again");
        expect(said(failed)).toContain("Access unconfirmed");
        expect(said(failed)).not.toContain("Access token expired");
        expect(said(missing)).toContain("A credential needs attention");
        expect(said(external)).toContain(page === rows ? "External CLI" : "Managed externally");
        expect(said(external)).toContain("Access token expired");
        expect(said(external)).not.toContain("Signed in");
        expect(said(token)).toContain("Expired");
        expect(said(healthy)).not.toMatch(/expires|expired/u);
      }
    },
  );
});

describe("the order", () => {
  it("cannot be changed where the config decides it", () => {
    const sources = ["config", "external", "saved", "inherited"] as const;
    const card = orderedCard(
      {
        "openai-config": ["openai:configured", "openai:codex"],
        openai: ["openai:saved", "openai:inherited"],
      },
      { profileOrderLocks: { "openai-config": "provider-config" } },
    );
    card.profiles.forEach((profile, index) => {
      profile.source = sources[index]!;
    });
    card.profiles[1]!.displayName = "Codex import";
    card.profileOrders["openai-config"] = ["openai:configured"];
    const page = show(card);
    expect(page.grips()).toHaveLength(2);
    for (const id of ["openai:configured", "openai:codex"]) {
      expect(page.account(id)?.querySelector(".model-providers__profile-grip")).toBeNull();
    }
    expect(page.query(".model-providers__profile-logout")).toBeNull();
    for (const text of [
      "Provider config",
      "Codex import",
      "Shared account",
      "Priority is managed by provider configuration",
    ]) {
      expect(page.text()).toContain(text);
    }
    expect(page.findButton("Clear custom order")).toBeNull();
  });

  it.each<[string, ModelProviderCard, number]>([
    [
      "Priority is managed by auth.order",
      orderedCard(pair, { profileOrderLocks: { openai: "auth-config" } }),
      0,
    ],
    [
      "Clear custom order",
      orderedCard(pair, {
        profileOrders: { openai: ["openai:removed", "openai:one"] },
        profileOrderStoredProviders: ["openai"],
      }),
      2,
    ],
    [
      "Priority is inherited or managed across provider routes",
      orderedCard(
        { "shared-owner": ["shared:one", "shared:two"] },
        {
          id: "route-one",
          profileOrders: { "shared-owner": ["shared:one", "shared:two", "shared:three"] },
        },
      ),
      0,
    ],
  ])("says %s and does not move", (message, card, count) => {
    const onProfileOrderChange = vi.fn();
    const page = show(card, input({ onProfileOrderChange }));
    expect(page.text()).toContain(message);
    expect(page.grips()).toHaveLength(count);
    expect(page.grips().every((grip) => grip.disabled)).toBe(true);
    for (const grip of page.grips()) {
      pointer(grip, "pointerdown");
      key(grip, "ArrowDown");
    }
    expect(onProfileOrderChange).not.toHaveBeenCalled();
  });

  it.each(["Escape", "pointercancel", "lostpointercapture", "outside", "other-owner"])(
    "stays after a drag that ends with %s, and the next drag works",
    (ending) => {
      const onProfileOrderChange = vi.fn();
      const page = showForDrag(input({ onProfileOrderChange }));
      const exitSettings = vi.fn();
      const shortcut = (event: KeyboardEvent) => event.defaultPrevented || exitSettings();
      document.addEventListener("keydown", shortcut);
      page.drag();
      expect(page.row.style.translate).toBe("20px 210px");
      if (ending === "Escape") {
        key(document.body, "Escape");
        expect(exitSettings).not.toHaveBeenCalled();
      } else if (ending === "outside") {
        const elsewhere = document.createElement("div");
        elsewhere.className = "model-providers__profile";
        elsewhere.dataset["profileId"] = "account:three";
        elsewhere.dataset["profileProvider"] = "credential-owner";
        document.body.append(elsewhere);
        page.hitTest.mockReturnValue(elsewhere);
      } else if (ending === "other-owner") {
        page.hitTest.mockReturnValue(page.account("account:other"));
      } else {
        pointer(page.grip, ending);
      }
      document.removeEventListener("keydown", shortcut);
      page.drop();
      expect(onProfileOrderChange).not.toHaveBeenCalled();
      expect(page.rows.every((row) => row.style.translate === "")).toBe(true);

      page.hitTest.mockReturnValue(page.target);
      page.drag();
      page.drop();
      expect(onProfileOrderChange).toHaveBeenCalledExactlyOnceWith(
        "route-one",
        "credential-owner",
        ["account:two", "account:three", "account:one"],
      );
    },
  );

  it("lets go of an account that disappears while it is dragged", () => {
    const onProfileOrderChange = vi.fn();
    const page = showForDrag(input({ onProfileOrderChange }));
    page.drag();
    const card = shared();
    page.set("card", {
      ...card,
      profiles: card.profiles.filter(({ profileId }) => profileId !== "account:one"),
      profileOrders: {
        ...card.profileOrders,
        "credential-owner": ["account:two", "account:three"],
      },
    });
    expect(page.row.isConnected).toBe(false);
    expect(page.rows.every((row) => row.style.translate === "")).toBe(true);
    expect(page.query(".model-providers__profiles--sorting")).toBeNull();
    page.hitTest.mockClear();
    const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    const stopPropagation = vi.spyOn(escape, "stopPropagation");
    document.dispatchEvent(escape);
    page.drop();
    expect(escape.defaultPrevented).toBe(false);
    expect(stopPropagation).not.toHaveBeenCalled();
    expect(page.hitTest).not.toHaveBeenCalled();
    expect(onProfileOrderChange).not.toHaveBeenCalled();
  });

  it("does not change without the right to write", () => {
    const onProfileOrderChange = vi.fn();
    const page = showForDrag(
      input({ canMutate: false, mutationBlockedReason: "Read-only", onProfileOrderChange }),
    );
    expect(page.grip.disabled).toBe(true);
    pointer(page.grip, "pointerdown");
    pointer(page.grip, "pointerup");
    key(page.grip, "ArrowDown");
    expect(onProfileOrderChange).not.toHaveBeenCalled();
  });

  it("changes by keyboard and keeps the focus on the same handle", async () => {
    const view = input({
      onProfileOrderChange: vi.fn((_card: string, provider: string, order: string[] | null) => {
        page.fixture.componentRef.setInput("view", {
          ...view,
          profileOrders: { [provider]: order ?? [] },
        });
      }),
    });
    const page = show(shared(), view);
    const grip = page.grips()[0]!;
    const row = grip.closest("[data-profile-id]");
    grip.focus();
    expect(page.all(".model-providers__profile-position")).toEqual([]);
    expect(grip.getAttribute("aria-keyshortcuts")).toBe("ArrowUp ArrowDown");
    for (const [arrow, ...order] of [
      ["ArrowDown", "account:two", "account:one", "account:three", "account:other"],
      ["ArrowUp", "account:one", "account:two", "account:three", "account:other"],
      ["ArrowDown", "account:two", "account:one", "account:three", "account:other"],
      ["ArrowDown", "account:two", "account:three", "account:one", "account:other"],
    ] as const) {
      key(grip, arrow);
      await settle();
      expect(page.order()).toEqual(order);
      expect(document.activeElement).toBe(grip);
      expect(grip.closest("[data-profile-id]")).toBe(row);
      expect(page.all(".model-providers__profile-position")).toHaveLength(3);
    }
    key(grip, "ArrowDown");
    expect(view.onProfileOrderChange).toHaveBeenCalledTimes(4);
  });
});

describe("the limits", () => {
  const usage = (...windows: [label: string, usedPercent: number][]) => ({
    updatedAt: 1,
    providers: [
      {
        provider: "openai",
        displayName: "OpenAI",
        windows: windows.map(([label, usedPercent]) => ({ label, usedPercent })),
      },
    ],
  });
  const profileOf = (params: unknown) => String(Object(params).profileId);

  it.each<{ labels: string[]; credits: number | undefined }>([
    { labels: ["Week"], credits: 0 },
    { labels: ["5h"], credits: undefined },
    { labels: [], credits: 12.75 },
    { labels: [], credits: undefined },
    { labels: ["5h", "Week", "30d"], credits: 4 },
  ])("keeps a place for windows $labels and credits $credits", async ({ labels, credits }) => {
    const slow = createDeferred();
    const client = gatewayClient(async (_method, params) => {
      if (profileOf(params) === pair.openai[1]) {
        await slow.promise;
      }
      const reading = usage(...labels.map((label): [string, number] => [label, 25]));
      return {
        ...reading,
        providers: reading.providers.map((provider) => ({
          ...provider,
          billing:
            credits === undefined ? [] : [{ type: "balance", amount: credits, unit: "credits" }],
        })),
      };
    });
    const page = show(
      orderedCard(pair),
      input({ accountUsage: { client, agentId: "main", revision: 0 } }),
    );
    const waiting = ".model-providers__usage-segment[aria-hidden=true]";
    const amounts = () => page.texts(".model-providers__credit .amount");
    await eventually(() => expect(amounts().filter((text) => text === "")).toHaveLength(1));
    for (const track of page.all(".model-providers__usage-track")) {
      expect(track.firstElementChild?.matches(waiting)).toBe(false);
    }
    expect(page.all(waiting)).toHaveLength(new Set(["5h", "Week", ...labels]).size);
    slow.resolve();
    const amount = credits === undefined ? "—" : String(credits);
    await eventually(() => expect(amounts()).toEqual([amount, amount]));
    expect(
      page.all(".window[role=group]").map((group) => group.getAttribute("aria-label")),
    ).toEqual([...labels, "Credits"]);
    expect(page.query(waiting)).toBeNull();
  });

  it("moves a key between folded subscriptions and shows the details of the chosen one", async () => {
    const failed = oauth("openai:failed@example.com", {
      logoutSupported: true,
      email: "failed@example.com",
      status: "expired",
      reasonCode: "refresh_failed",
    });
    const apiKey = oauth("openai:key", { type: "api_key", status: "static" });
    const healthy = oauth("openai:other", { email: "other@example.com" });
    const profiles = [failed, apiKey, healthy];
    const client = gatewayClient(async (_method, params) => {
      const partial = profileOf(params) === failed.profileId;
      return {
        updatedAt: 1,
        providers: [
          {
            provider: "openai",
            displayName: "OpenAI",
            windows: [],
            plan: "Pro",
            ...(partial ? { error: "Partial reading" } : {}),
            billing: partial
              ? [{ type: "balance", amount: 0, unit: "credits" }]
              : [{ type: "spend", amount: 42, unit: "credits" }],
          },
        ],
      };
    });
    const view = input({
      accountUsage: { client, agentId: "main", revision: 0 },
      canSignInAgain: () => true,
      onSignInAgain: vi.fn(),
    });
    const page = show(
      orderedCard(
        { openai: profiles.map(({ profileId }) => profileId) },
        { profiles, logoutTargets: [{ provider: "openai", profileIds: [failed.profileId] }] },
      ),
      view,
    );
    await eventually(() =>
      expect(page.texts(".model-providers__credit .amount")).toEqual(["0", "—"]),
    );
    expect(page.text()).not.toContain("No live usage data");
    const priority = page
      .account(apiKey.profileId)!
      .querySelector<HTMLElementTagNameMap["cds-select"]>("cds-select")!;
    const slots = [
      ...priority.querySelectorAll<HTMLElementTagNameMap["cds-select-item"]>("cds-select-item"),
    ];
    expect(slots.find((slot) => slot.selected)?.textContent?.trim()).toBe("Priority 2");
    for (const [slot, expected] of [
      [0, [apiKey, failed, healthy]],
      [2, [failed, healthy, apiKey]],
    ] as const) {
      priority.dispatchEvent(
        new CustomEvent("cds-select-selected", {
          bubbles: true,
          detail: { value: slots[slot]!.value },
        }),
      );
      expect(view.onProfileOrderChange).toHaveBeenLastCalledWith(
        "openai",
        "openai",
        expected.map(({ profileId }) => profileId),
      );
    }
    expect(page.account(failed.profileId)).toBeNull();
    const name = page.get<HTMLButtonElement>(".model-providers__segment-name");
    expect(name.textContent).toContain("Access unconfirmed");
    name.click();
    await settle();
    expect(name.getAttribute("aria-expanded")).toBe("true");
    expect(page.get("small[role=status]").textContent).toContain("Partial reading");
    expect(page.grips()).toEqual([]);
    page.button("Sign in again as failed@example.com").click();
    page
      .account(failed.profileId)!
      .querySelector<HTMLButtonElement>(".model-providers__profile-logout")!
      .click();
    expect(view.onSignInAgain).toHaveBeenCalledWith("openai", "failed@example.com");
    expect(view.onRequestLogout).toHaveBeenCalledWith(
      expect.objectContaining({ target: { provider: "openai", profileIds: [failed.profileId] } }),
    );
    const said = page.accountText(failed.profileId);
    expect(said).toContain("Pro");
    expect(said).not.toMatch(/0 credits|Access unconfirmed|Partial reading/u);
    expect(page.account(healthy.profileId)).toBeNull();
  });

  it("tells the exact limit of the segment someone presses, until Escape", async () => {
    const client = gatewayClient(async () => usage(["5h", 95]));
    const page = show(
      orderedCard(pair),
      input({ accountUsage: { client, agentId: "main", revision: 0 } }),
    );
    await eventually(() => expect(page.all("[data-account-segment]")).toHaveLength(2));
    const segment = page.get<HTMLButtonElement>("[data-account-segment]");
    expect(segment.textContent?.trim()).toBe("5%");
    segment.click();
    await settle();
    expect(segment.getAttribute("aria-pressed")).toBe("true");
    expect(page.get("small[role=status]").textContent).toBe(segment.getAttribute("aria-label"));
    key(segment, "Escape");
    await settle();
    expect(page.query("small[role=status]")).toBeNull();
  });

  it("moves a column by keyboard in both directions and keeps the focus on it", async () => {
    const client = gatewayClient(async () => usage(["5h", 95]));
    const view = input({
      accountUsage: { client, agentId: "main", revision: 0 },
      onProfileOrderChange: vi.fn((_card: string, provider: string, order: string[] | null) => {
        page.fixture.componentRef.setInput("view", {
          ...view,
          profileOrders: { [provider]: order ?? [] },
        });
      }),
    });
    const page = show(orderedCard(pair), view);
    await eventually(() => expect(page.all("[data-account-segment]")).toHaveLength(2));
    const shown = () =>
      page
        .all("[data-account-segment]")
        .map((segment) => segment.getAttribute("data-account-segment"));
    const [first, second] = shown();
    for (const selector of ["[data-account-segment]", ".model-providers__segment-name"]) {
      const control = page.get<HTMLButtonElement>(selector);
      control.focus();
      for (const [arrow, order] of [
        ["ArrowRight", [second, first]],
        ["ArrowLeft", [first, second]],
      ] as const) {
        key(control, arrow);
        await settle();
        expect(shown()).toEqual(order);
        expect(document.activeElement).toBe(control);
      }
    }
  });

  const reading = (usedPercent = 25, amount = 12): UsageSummary => ({
    updatedAt: 1,
    providers: [
      {
        provider: "openai",
        displayName: "OpenAI",
        plan: "Pro",
        windows: [{ label: "5h", usedPercent }],
        billing: [{ type: "balance", amount, unit: "credits" }],
      },
    ],
  });
  const single = () => providerCard({ profiles: [oauth("openai:account")] });

  it("reads again for a new revision without losing the old numbers, but not for another agent", async () => {
    let next: UsageSummary | Promise<UsageSummary> = reading();
    const request = vi.fn(async () => next);
    const client = gatewayClient(request);
    const view = input({ accountUsage: { client, agentId: "main", revision: 0 } });
    const page = show(single(), view);
    const left = () => page.query("[role=meter]")?.getAttribute("aria-valuenow");
    await eventually(() => expect(page.text()).toContain("12 credits"));
    expect(page.text()).toContain("Pro");
    expect(left()).toBe("75");
    page.set("view", { ...view, accountUsage: { ...view.accountUsage! } });
    expect(request).toHaveBeenCalledOnce();

    const meter = page.get("[role=meter]");
    const refresh = createDeferred<UsageSummary>();
    next = refresh.promise;
    page.set("view", { ...view, accountUsage: { client, agentId: "main", revision: 1 } });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(
      "codex.accountUsage",
      { agentId: "main", profileId: "openai:account" },
      expect.anything(),
    );
    expect(page.query("[role=meter]")).toBe(meter);
    expect(page.text()).toContain("12 credits");
    refresh.resolve(reading(90, 14));
    await eventually(() => expect(page.text()).toContain("14 credits"));
    expect(page.query("[role=meter]")).toBe(meter);
    expect(left()).toBe("10");

    const other = createDeferred<UsageSummary>();
    next = other.promise;
    page.set("view", { ...view, accountUsage: { client, agentId: "other", revision: 1 } });
    expect(page.text()).not.toContain("14 credits");
    expect(page.query("[role=meter]")).toBeNull();
    other.resolve(reading());
    await eventually(() => expect(page.text()).toContain("12 credits"));
  });

  it("says that there are no numbers, or why", async () => {
    const empty = show(
      single(),
      input({
        accountUsage: {
          client: gatewayClient(async () => usage()),
          agentId: "main",
          revision: 0,
        },
      }),
    );
    await eventually(() => expect(empty.text()).toContain("No live usage data"));
    const failed = show(
      single(),
      input({
        accountUsage: {
          client: gatewayClient(async () => {
            throw new Error("Account usage unavailable");
          }),
          agentId: "main",
          revision: 0,
        },
      }),
    );
    await eventually(() => expect(failed.text()).toContain("Account usage unavailable"));
  });
});
