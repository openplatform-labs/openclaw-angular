import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { INSTALL_POLICY_WARNING_ACKNOWLEDGEMENT_REQUIRED } from "@openclaw/gateway-protocol/install-policy-warning-error-details";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginDiscoveryEntry } from "@ui/lib/plugins/index.ts";
import type { PluginDiscoverySelection } from "@ui/pages/plugins/discovery-selection.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPageInjector, gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../agents/state/testing/page-fixture";
import { createPluginCatalogCard, type PluginCatalogCardInput } from "./catalog-card";
import { createPluginCatalogFilters } from "./catalog-filters";
import { createPluginCatalogResults, type PluginCatalogInput } from "./catalog-results";
import { formatCompactCount, pluginMonogram } from "./presentation";
import { catalogEntry, catalogInput, INSTALLED, inventoryItem } from "./testing/catalog-fixtures";
import { createDiscoveryDetail, createPlugin } from "./testing/plugin-fixtures";

beforeEach(() => i18n.setLocale("en"));

const ids = (items: readonly PluginDiscoveryEntry[] | undefined) => items?.map(({ id }) => id);

function mountResults(initial: PluginCatalogInput) {
  const input = signal(initial);
  const catalog = runInInjectionContext(createPageInjector(), () =>
    createPluginCatalogResults(input),
  );
  TestBed.tick();
  return {
    catalog,
    set(next: PluginCatalogInput) {
      input.set(next);
      TestBed.tick();
    },
    section: (id: string) => ids(catalog.sections().find((section) => section.id === id)?.items),
    listed: () => {
      const results = catalog.results();
      return results && !results.split ? ids(results.items) : undefined;
    },
  };
}

describe("catalog by category", () => {
  it("puts pinned plugins first and shows eight", () => {
    const items = Array.from({ length: 9 }, (_, index) =>
      catalogEntry(`popular-${index}`, { catalog: { downloads: 100 - index } }),
    );
    const pin = catalogEntry("pin", { catalog: { downloads: 0, categoryRanks: { tools: 0 } } });
    const { section } = mountResults(catalogInput({ result: { items: [...items, pin] } }));
    expect(section("tools")).toEqual(["pin", ...ids(items.slice(0, 7))!]);
  });

  it("keeps shown plugins in place while others arrive", () => {
    const ranked = (id: string, downloads: number) => catalogEntry(id, { catalog: { downloads } });
    const first = ranked("first", 30);
    const third = ranked("third", 10);
    const page = mountResults(
      catalogInput({ result: { items: [first, ranked("second", 20), third] } }),
    );
    expect(page.section("tools")).toEqual(["first", "second", "third"]);
    page.set(
      catalogInput({ result: { items: [ranked("top", 100), ranked("next", 90), first, third] } }),
    );
    expect(page.section("tools")).toEqual(["first", "top", "third", "next"]);
  });

  it("leaves installed plugins out except where they are featured or pinned", () => {
    const installed = catalogEntry("installed", { local: INSTALLED });
    const listed = catalogEntry("in-inventory", { catalog: { categories: ["channels"] } });
    const pin = catalogEntry("pin", {
      catalog: { categories: ["channels", "tools"], categoryRanks: { channels: 0 } },
      local: INSTALLED,
    });
    const { catalog, section } = mountResults(
      catalogInput(
        {
          featured: [installed, listed],
          trending: [listed],
          result: { items: [installed, listed, pin, catalogEntry("tool")] },
        },
        { inventory: [inventoryItem({ catalogId: listed.id })] },
      ),
    );
    expect(section("featured")).toEqual(["installed", "in-inventory"]);
    expect(section("trending")).toBeUndefined();
    expect(section("channels")).toEqual(["pin"]);
    expect(section("tools")).toEqual(["tool"]);
    expect(catalog.showsInstalledLabel(pin, "channels")).toBe(true);
    expect(catalog.showsInstalledLabel(pin, "tools")).toBe(false);
  });

  it("keeps the content while it is read again and beside a failure", async () => {
    const page = mountResults(catalogInput());
    const read = Promise.withResolvers<{ error: unknown } | null>();
    const reads = { browse: read.promise, categories: null, more: null };
    page.set(catalogInput({ reads }));
    expect(page.catalog.phase()).toBe("grouped");
    page.set(catalogInput({ reads, error: "Catalog down" }));
    read.resolve({ error: new Error("Catalog down") });
    await eventually(() => expect(page.catalog.error()).toBe("Catalog down"));
    expect(page.section("tools")).toEqual(["tool"]);
    expect(page.catalog.empty()).toBeNull();
  });
});

describe("catalog results", () => {
  it("shows a first read as loading and a lost connection without old results", async () => {
    const read = Promise.withResolvers<null>();
    const reads = { browse: read.promise, categories: null, more: null };
    const page = mountResults(catalogInput({ result: null, reads }));
    expect(page.catalog.phase()).toBe("loading");
    expect(page.catalog.empty()).toBeNull();
    page.set(catalogInput({ query: "tool", remoteError: "down" }, { connected: false }));
    expect(page.catalog.phase()).toBe("disconnected");
    expect(page.catalog.results()).toBeNull();
    expect(page.catalog.remoteError()).toBeNull();
  });

  it("keeps a plugin that was installed from this list until the list changes", () => {
    const discovery = { category: "tools" };
    const page = mountResults(
      catalogInput(discovery, { busy: { "install:tool": "install" as const } }),
    );
    expect(page.listed()).toEqual(["tool"]);
    const items = [
      catalogEntry("other", { local: INSTALLED }),
      catalogEntry("tool", { local: INSTALLED }),
    ];
    page.set(catalogInput({ ...discovery, result: { items } }));
    expect(page.listed()).toEqual(["tool"]);
    page.set(catalogInput({ category: "channels", result: { items } }));
    expect(page.listed()).toEqual([]);
    expect(page.catalog.empty()).toMatchObject({ allInstalled: true, canClearFilters: false });
  });

  it("separates official and community plugins only when a search finds both", () => {
    const official = catalogEntry("official");
    const community = catalogEntry("community", { catalog: { official: false } });
    const page = mountResults(
      catalogInput({ query: "x", result: { items: [community, official] } }),
    );
    expect(page.catalog.results()).toMatchObject({
      split: true,
      official: [{ id: "official" }],
      community: [{ id: "community" }],
    });
    page.set(catalogInput({ query: "x", result: { items: [community] } }));
    expect(page.listed()).toEqual(["community"]);
  });

  it("does not claim that nothing matches while a source or a page is missing", () => {
    const filtered = { capabilities: "web-fetch", result: { items: [] } };
    const page = mountResults(catalogInput({ ...filtered, remoteError: "ClawHub unavailable" }));
    expect(page.catalog.empty()).toBeNull();
    page.set(
      catalogInput({
        ...filtered,
        result: { items: [], nextCursor: "sparse", manualContinuation: true },
      }),
    );
    expect(page.catalog.empty()).toBeNull();
    expect(page.catalog.continuation()).toEqual({ kind: "manual", cursor: "sparse" });
    page.set(catalogInput(filtered));
    expect(page.catalog.empty()).toMatchObject({ allInstalled: false, canClearFilters: true });
  });

  it("offers one retry when the capability check and the next page both failed", () => {
    const result = {
      items: [catalogEntry("tool")],
      capabilityFilterIncomplete: "unavailable" as const,
      nextCursor: "next",
    };
    const filters = { capabilities: "web-fetch", result };
    const page = mountResults(catalogInput(filters));
    expect(page.catalog.capabilityNotice()).toMatchObject({ canRetry: true });
    page.set(catalogInput({ ...filters, loadMoreError: "Page down" }));
    expect(page.catalog.capabilityNotice()).toMatchObject({ canRetry: false });
    expect(page.catalog.continuation()).toEqual({ kind: "failed", error: "Page down" });
  });
});

describe("catalog filters", () => {
  it("does not move the options that were selected when the menu opened", () => {
    const selection = signal<PluginDiscoverySelection>({
      intent: "official",
      category: "tools",
      capabilities: "web-fetch,storage",
    });
    const filters = runInInjectionContext(createPageInjector(), () =>
      createPluginCatalogFilters({ selection, update: (change) => selection.update(change) }),
    );
    filters.open();
    const pinned = () => filters.capabilities().pinned.map(({ checked, slug }) => [slug, checked]);
    expect(filters.count()).toBe(3);
    expect(pinned()).toEqual([
      ["web-fetch", true],
      ["storage", true],
    ]);
    filters.toggleCapability("storage");
    expect(pinned()).toEqual([
      ["web-fetch", true],
      ["storage", false],
    ]);
    filters.setQuery("no such thing");
    expect(filters.emptyText()).toContain("no such thing");
    filters.clear();
    expect(selection()).toEqual({ intent: "all", category: "tools", capabilities: undefined });
  });
});

describe("catalog card", () => {
  function mountCard(overrides: Partial<PluginCatalogCardInput> = {}) {
    const onInstall = vi.fn<PluginCatalogCardInput["onInstall"]>();
    const onContinueInstall = vi.fn<NonNullable<PluginCatalogCardInput["onContinueInstall"]>>();
    const onSignIn = vi.fn<NonNullable<PluginCatalogCardInput["onSignIn"]>>();
    const { discovery: _discovery, ...shared } = catalogInput();
    const input = signal<PluginCatalogCardInput>({
      ...shared,
      plugin: catalogEntry("tool"),
      client: gatewayClient(),
      canInstall: true,
      onInstall,
      onContinueInstall,
      onSignIn,
      onRetryInstall: () => {},
      ...overrides,
    });
    const card = runInInjectionContext(createPageInjector(), () => createPluginCatalogCard(input));
    TestBed.tick();
    return { card, input, onContinueInstall, onInstall, onSignIn };
  }

  it("installs a voice plugin only after its effect on dictation was read", async () => {
    const answer = Promise.withResolvers<unknown>();
    const request = vi.fn(() => answer.promise);
    const page = mountCard({
      plugin: catalogEntry("voice", { catalog: { categories: ["voice"] } }),
      client: gatewayClient(request),
    });
    page.card.install();
    expect(request).not.toHaveBeenCalled();
    page.card.reveal();
    TestBed.tick();
    page.card.install();
    expect(page.onInstall).not.toHaveBeenCalled();
    const detail = createDiscoveryDetail(createPlugin({ installed: false }));
    const disclosed = {
      ...detail,
      plugin: { ...detail.plugin, id: "voice" },
      detail: {
        ...detail.detail,
        contracts: {
          selectDictationOnInstall: ["whisper"],
          realtimeTranscriptionProviders: ["whisper"],
        },
      },
    };
    answer.resolve(disclosed);
    await eventually(() => expect(page.card.canInstall()).toBe(true));
    expect(page.card.notice()).toContain("whisper");
    page.card.install();
    expect(page.onInstall).toHaveBeenCalledExactlyOnceWith("voice", disclosed);
    page.input.update((current) => ({ ...current, client: gatewayClient(request) }));
    expect(page.card.canInstall()).toBe(false);
  });

  it("does not install without permission, twice, or over a saved installation", () => {
    for (const overrides of [
      { canInstall: false },
      { busy: { "install:tool": "install" as const } },
      {
        messages: {
          "install:tool": { kind: "warning" as const, text: "Saved", savedInstall: "tool" },
        },
      },
    ]) {
      const page = mountCard(overrides);
      page.card.install();
      expect(page.onInstall).not.toHaveBeenCalled();
    }
  });

  it("acknowledges the policy warning only when the reader continues", () => {
    const installRequest = { source: "clawhub", packageName: "tool" } as const;
    const messages = {
      "install:tool": {
        kind: "warning" as const,
        text: "Review",
        installPolicyWarning: {
          details: {
            installPolicyCode: INSTALL_POLICY_WARNING_ACKNOWLEDGEMENT_REQUIRED,
            targetName: "tool",
            targetType: "plugin" as const,
            requestMode: "install" as const,
            reason: "Review",
          },
          request: installRequest,
        },
      },
    };
    const page = mountCard({ messages });
    page.card.continueInstall();
    expect(page.onContinueInstall).toHaveBeenCalledExactlyOnceWith("tool", {
      ...installRequest,
      acknowledgeInstallPolicyWarning: true,
    });
    const denied = mountCard({ messages, canInstall: false });
    denied.card.continueInstall();
    expect(denied.onContinueInstall).not.toHaveBeenCalled();
  });

  it("offers to sign in while an enabled plugin has an open account", () => {
    const inventory = [
      inventoryItem({
        catalogId: "tool",
        mcpAuth: [
          { serverName: "done", state: "authorized" },
          { serverName: "open", state: "requires-authorization" },
        ],
      }),
    ];
    const page = mountCard({ inventory });
    expect(page.card.installedState()).toBe("enabled");
    page.card.connect();
    expect(page.onSignIn).toHaveBeenCalledExactlyOnceWith("inventory-plugin", "open");
    const busy = mountCard({ inventory, signInBusy: true });
    busy.card.connect();
    expect(busy.onSignIn).not.toHaveBeenCalled();
  });
});

describe("presentation", () => {
  it.each([
    [999, "999"],
    [1_500, "1.5k"],
    [99_960, "100k"],
    [150_400, "150k"],
    [999_499, "999k"],
    [999_500, "1m"],
    [2_500_000, "2.5m"],
    [999_499_999, "999m"],
    [999_500_000, "1b"],
    [2_500_000_000, "2.5b"],
  ])("formats %s as %s", (value, expected) => {
    expect(formatCompactCount(value)).toBe(expected);
  });

  it("takes a monogram from the first two words", () => {
    expect(["work board tool", "slack", " "].map(pluginMonogram)).toEqual(["WB", "SL", ""]);
  });
});
