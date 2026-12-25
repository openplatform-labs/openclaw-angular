import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginDiscoveryCategory } from "@ui/lib/plugins/index.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  catalogEntry,
  catalogInput,
  INSTALLED,
  inventoryItem,
} from "../state/testing/catalog-fixtures";
import { renderCatalog } from "./testing/catalog-view-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const observed = new Map<Element, (entries: IntersectionObserverEntry[]) => void>();
/** Scrolls an element into view. */
const reveal = (element: Element) =>
  observed.get(element)?.([
    { target: element, isIntersecting: true } as unknown as IntersectionObserverEntry,
  ]);

beforeEach(async () => {
  await i18n.setLocale("en");
  observed.clear();
  globalThis.IntersectionObserver = class {
    readonly #deliver: (entries: IntersectionObserverEntry[]) => void;
    constructor(callback: IntersectionObserverCallback) {
      this.#deliver = (entries) => callback(entries, this as unknown as IntersectionObserver);
    }
    observe(element: Element) {
      observed.set(element, this.#deliver);
    }
    unobserve(element: Element) {
      observed.delete(element);
    }
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

const categories = (entries: readonly [slug: string, label: string, icon: string][]) =>
  entries.map(([slug, label, icon], order): PluginDiscoveryCategory => ({
    slug,
    label,
    icon,
    description: label,
    order,
  }));
const never = new Promise<null>(() => undefined);
const NO_READS = { browse: null, categories: null, more: null };

describe("the catalog by category", () => {
  it("draws the shelves in order and opens all of one", async () => {
    const page = await renderCatalog(catalogInput());
    expect(page.texts("h2")).toEqual(["Featured", "Trending", "Tools"]);
    expect(page.ids(page.section("tools")!)).toEqual(["tool"]);
    const viewAll = (id: string) => page.section(id)!.querySelector<HTMLElement>("cds-button")!;
    viewAll("tools").click();
    expect(page.selectCategory).toHaveBeenCalledExactlyOnceWith("tools");
    viewAll("trending").click();
    expect(page.selectIntent).toHaveBeenCalledExactlyOnceWith("trending");
  });

  it("marks the chosen chip and leaves the category Other out", async () => {
    const page = await renderCatalog(
      catalogInput({
        category: "web",
        categories: categories([
          ["web", "Web", "globe"],
          ["other", "Other", "package"],
          ["media", "Media", "package"],
        ]),
      }),
    );
    expect(page.chips()).toEqual(["All", "Featured", "Trending", "Web", "Media"]);
    expect(page.texts('button[aria-pressed="true"]')).toEqual(["Web"]);
    page.button("Media").click();
    expect(page.selectCategory).toHaveBeenCalledExactlyOnceWith("media");
    page.button("Featured").click();
    expect(page.selectIntent).toHaveBeenCalledExactlyOnceWith("featured");
  });

  it("prefers the icon that templates use for the same category", async () => {
    const page = await renderCatalog(
      catalogInput({
        categories: categories([
          ["research", "Research", "globe"],
          ["constructor", "Constructor", "constructor"],
          ["package", "Package", "package"],
        ]),
      }),
    );
    const [research, constructor, box] = [
      ...page.root.querySelectorAll(".plugin-catalog-chips button svg"),
    ]
      .slice(3)
      .map((svg) => svg.innerHTML);
    expect(research).not.toBe(box);
    expect(constructor).toBe(box);
  });

  it("keeps places free for plugins that are still being read", async () => {
    const [channels, tools] = catalogInput().discovery.categories;
    const discovery = {
      categories: [channels!, { ...tools!, previewCursor: "more" }],
      continuablePreviews: ["tools"],
    };
    const page = await renderCatalog(catalogInput({ ...discovery, result: { items: [] } }));
    const outlines = () =>
      page.section("tools")?.querySelectorAll(".plugin-catalog-card--skeleton").length;
    expect(outlines()).toBe(8);
    await page.update(catalogInput({ ...discovery, result: { items: [catalogEntry("known")] } }));
    expect(outlines()).toBe(7);
    const known = page.find('[data-plugin-id="known"]');
    await page.update(catalogInput({ result: { items: [catalogEntry("known")] } }));
    expect(outlines()).toBe(0);
    expect(page.find('[data-plugin-id="known"]')).toBe(known);
  });

  it("keeps the cards and the focus while other parts change", async () => {
    const page = await renderCatalog(catalogInput());
    const card = page.find('[data-plugin-id="tool"]');
    const search = page.find("cds-search");
    await page.update(catalogInput({ remoteError: "Registry temporarily unavailable" }));
    expect(page.root.textContent).toContain("Registry temporarily unavailable");
    await page.update(
      catalogInput({
        result: { items: [catalogEntry("tool", { catalog: { name: "Renamed" } })] },
      }),
    );
    expect(page.find('[data-plugin-id="tool"]')).toBe(card);
    expect(card?.querySelector("h3")?.textContent?.trim()).toBe("Renamed");
    expect(page.find("cds-search")).toBe(search);
  });

  it("outlines the promoted shelves before the first answer", async () => {
    const page = await renderCatalog(
      catalogInput({
        result: null,
        featured: [],
        trending: [],
        reads: { ...NO_READS, browse: never },
      }),
    );
    expect(page.texts("h2")).toEqual(["Featured", "Trending"]);
    expect(page.root.querySelectorAll('.plugin-catalog-grid[role="status"]')).toHaveLength(2);
    expect(page.find("app-panel-empty-state")).toBeNull();
  });
});

describe("the categories", () => {
  it("keeps the first three usable while the rest loads", async () => {
    const page = await renderCatalog(
      catalogInput({ categories: [], reads: { ...NO_READS, categories: never } }),
    );
    expect(page.chips()).toEqual(["All", "Featured", "Trending"]);
    expect(page.find(".plugin-catalog-chip--skeleton")).not.toBeNull();
    expect(page.texts('.plugin-catalog-chips [role="status"]')).toHaveLength(1);
    expect(page.ids(page.section("featured")!)).toEqual(["featured"]);
  });

  it("offers to read them again after a failure", async () => {
    const page = await renderCatalog(
      catalogInput({ categories: [], categoriesError: "Categories unavailable" }),
    );
    expect(page.texts('[role="alert"]')).toEqual([
      expect.stringContaining("Categories unavailable"),
    ]);
    page.button("Try again").click();
    expect(page.ensureCategories).toHaveBeenCalledExactlyOnceWith(true);
  });
});

describe("a list of results", () => {
  it.each(["", "tool"])("gives way to a notice while disconnected (query %j)", async (query) => {
    const page = await renderCatalog(catalogInput({ query }));
    const search = page.find("cds-search");
    await page.update(
      catalogInput({ query, remoteError: "ClawHub unavailable" }, { connected: false }),
    );
    expect(page.root.textContent).toContain("Plugin catalog unavailable");
    expect(page.root.textContent).not.toContain("ClawHub unavailable");
    expect(page.ids()).toEqual([]);
    expect(page.find("cds-search")).toBe(search);
    await page.update(catalogInput({ query }));
    expect(page.find('[data-plugin-id="tool"]')).not.toBeNull();
  });

  it("separates official from community plugins when a search finds both", async () => {
    const items = [
      catalogEntry("community-first", { catalog: { official: false } }),
      catalogEntry("official"),
    ];
    const page = await renderCatalog(catalogInput({ query: "integration", result: { items } }));
    expect(page.texts("h2")).toEqual(["Official", "Community"]);
    expect(page.ids(page.section("official")!)).toEqual(["official"]);
    expect(page.ids(page.section("community")!)).toEqual(["community-first"]);
    await page.update(catalogInput({ query: "integration", result: { items: [items[1]!] } }));
    expect(page.texts("h2")).toEqual([]);
    expect(page.ids(page.find(".plugin-catalog-grid--results")!)).toEqual(["official"]);
  });

  it("offers to clear the filters when nothing matches", async () => {
    const page = await renderCatalog(
      catalogInput({ capabilities: "web-fetch", result: { items: [] } }),
    );
    expect(page.find("app-panel-empty-state")?.textContent).toContain(
      i18n.t("pluginsPage.noDiscoveryResults"),
    );
    page.button("Clear filters").click();
    expect(page.clearFilters).toHaveBeenCalledOnce();
    await page.update(
      catalogInput({
        category: "web",
        result: { items: [catalogEntry("a", { local: INSTALLED })] },
      }),
    );
    expect(page.find("app-panel-empty-state")?.textContent).toContain(
      "Everything here is already installed.",
    );
    expect(page.find("app-panel-empty-state cds-button")).toBeNull();
  });

  it("does not report no matches when a source failed", async () => {
    const page = await renderCatalog(
      catalogInput({ query: "matrix", result: { items: [] }, remoteError: "ClawHub unavailable" }),
    );
    expect(page.find("app-panel-empty-state")).toBeNull();
    expect(page.find("app-inline-alert")?.textContent).toContain("ClawHub unavailable");
    page.button("Try again").click();
    expect(page.refresh).toHaveBeenCalledOnce();
  });

  it("keeps its cards beside a failed read", async () => {
    const page = await renderCatalog(catalogInput({ category: "tools" }));
    const card = page.find('[data-plugin-id="tool"]');
    await page.update(catalogInput({ category: "tools", error: "Catalog unavailable" }));
    expect(page.texts('[role="alert"]')).toEqual([expect.stringContaining("Catalog unavailable")]);
    expect(page.find('[data-plugin-id="tool"]')).toBe(card);
    page.button("Try again").click();
    expect(page.refresh).toHaveBeenCalledOnce();
  });

  it("fills the window with outlines while it loads", async () => {
    const page = await renderCatalog(
      catalogInput({ query: "x", result: null, reads: { ...NO_READS, browse: never } }),
    );
    const outline = page.find('.plugin-catalog-grid[role="status"]');
    expect(outline?.getAttribute("aria-label")).toBe(i18n.t("pluginsPage.loadingDiscovery"));
    expect(outline?.children.length).toBeGreaterThan(0);
  });
});

describe("further pages", () => {
  const list = { category: "tools" } as const;

  it("waits for a click after a sparse page", async () => {
    const page = await renderCatalog(
      catalogInput({
        capabilities: "web-fetch",
        result: { items: [], nextCursor: "sparse", manualContinuation: true },
      }),
    );
    expect(page.find("app-panel-empty-state")).toBeNull();
    page.button("Show more").click();
    expect(page.loadMore).toHaveBeenCalledOnce();
  });

  it("asks once for the next page when the end comes into view", async () => {
    const items = [catalogEntry("a"), catalogEntry("b")];
    const page = await renderCatalog(catalogInput({ ...list, result: { items, nextCursor: "2" } }));
    expect(page.loadMore).not.toHaveBeenCalled();
    reveal(page.find("app-catalog-page-sentinel")!);
    expect(page.loadMore).toHaveBeenCalledOnce();
    await page.update(
      catalogInput({ ...list, result: { items }, loadMoreError: "Pagination unavailable" }),
    );
    expect(page.texts('[role="alert"]')).toEqual([
      expect.stringContaining("Pagination unavailable"),
    ]);
    page.button("Try again").click();
    expect(page.loadMore).toHaveBeenCalledTimes(2);
  });

  it("says why capabilities could not be checked", async () => {
    const page = await renderCatalog(
      catalogInput({
        capabilities: "web-fetch",
        result: { items: [], capabilityFilterIncomplete: "unavailable" },
      }),
    );
    page.button(i18n.t("pluginsPage.retryCapabilityCheck")).click();
    expect(page.refresh).toHaveBeenCalledOnce();
    await page.update(
      catalogInput({
        capabilities: "web-fetch",
        result: { items: [], capabilityFilterIncomplete: "unsupported" },
      }),
    );
    page.button("Clear filters").click();
    expect(page.clearFilters).toHaveBeenCalledOnce();
  });
});

describe("a card", () => {
  const list = { query: "catalog", result: { items: [catalogEntry("catalog")] } };

  it("opens the plugin without leaving the page", async () => {
    const page = await renderCatalog(catalogInput(list));
    const link = page.find<HTMLAnchorElement>("a.plugin-catalog-card__primary-link")!;
    expect(link.getAttribute("href")).toContain("/plugins/");
    expect(link.getAttribute("aria-label")).toBe("catalog");
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(page.opened).toHaveBeenCalledExactlyOnceWith("catalog");
  });

  it("follows the state of the installed plugin", async () => {
    const page = await renderCatalog(
      catalogInput(list, {
        inventory: [inventoryItem({ catalogId: "catalog", enabled: false, state: "disabled" })],
      }),
    );
    const card = page.find('[data-plugin-id="catalog"]')!;
    const status = () => card.querySelector("[data-plugin-state]");
    expect(status()?.getAttribute("data-plugin-state")).toBe("disabled");
    await page.update(
      catalogInput(list, {
        inventory: [inventoryItem({ catalogId: "catalog", enabled: false, state: "needs-setup" })],
      }),
    );
    expect(status()?.textContent?.trim()).toBe("Needs setup");
    await page.update(catalogInput(list, { inventory: [] }));
    expect(status()).toBeNull();
    expect(card.querySelector("app-plugin-install-action button")).not.toBeNull();
    expect(page.find('[data-plugin-id="catalog"]')).toBe(card);
  });

  it("says Installed where most plugins are not", async () => {
    const pin = catalogEntry("pin", {
      catalog: { categories: ["web"], categoryRanks: { web: 0 } },
      local: INSTALLED,
    });
    const page = await renderCatalog(catalogInput({ category: "web", result: { items: [pin] } }));
    expect(page.texts("[data-plugin-state]")).toEqual(["Installed"]);
  });

  it("connects the account of an enabled plugin", async () => {
    const inventory = [
      inventoryItem({
        id: "installed",
        catalogId: "catalog",
        mcpAuth: [{ serverName: "docs", state: "requires-authorization" }],
      }),
    ];
    const page = await renderCatalog(catalogInput(list, { inventory }));
    expect(page.find("[data-plugin-state]")).toBeNull();
    page.button("Sign in").click();
    expect(page.signIn).toHaveBeenCalledExactlyOnceWith("installed", "docs");
    await page.update({ ...catalogInput(list, { inventory }), signInAllowed: false });
    expect(page.find("[data-plugin-state]")).not.toBeNull();
  });

  it("installs, and not without permission", async () => {
    const page = await renderCatalog(catalogInput(list));
    const install = () => page.find<HTMLButtonElement>("app-plugin-install-action button.action")!;
    expect(install().getAttribute("aria-label")).toBe("Install catalog");
    install().click();
    expect(page.install).toHaveBeenCalledExactlyOnceWith("catalog", undefined);
    await page.update({ ...catalogInput(list), canInstall: false });
    install().click();
    expect(page.install).toHaveBeenCalledOnce();
  });

  it("shows what the installation answered", async () => {
    const page = await renderCatalog(
      catalogInput(list, {
        messages: { "install:catalog": { kind: "error", text: "Package not found" } },
      }),
    );
    expect(page.texts('[role="alert"]')).toEqual(["Package not found"]);
  });

  it("prefers the icon of the installed package", async () => {
    const imageUrl = "https://example.com/icon.png";
    const page = await renderCatalog({
      ...catalogInput({
        query: "artwork",
        result: {
          items: [
            catalogEntry("installed", {
              catalog: { imageUrl },
              local: { ...INSTALLED, pluginId: "installed" },
            }),
            catalogEntry("official", { catalog: { imageUrl } }),
            catalogEntry("missing"),
          ],
        },
      }),
      iconUrls: { installed: "blob:package-icon" },
      catalogIconUrls: { [imageUrl]: "blob:catalog-icon" },
    });
    const source = (id: string) =>
      page.find(`[data-plugin-id="${id}"] img`)?.getAttribute("src") ?? null;
    expect(["installed", "official", "missing"].map(source)).toEqual([
      "blob:package-icon",
      "blob:catalog-icon",
      null,
    ]);
  });
});
