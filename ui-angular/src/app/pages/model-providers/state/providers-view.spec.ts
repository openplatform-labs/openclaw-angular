import { signal } from "@angular/core";
import { describe, expect, it } from "vitest";
import type { LoginProvider } from "./login-providers";
import { createProviderCatalog, createProviderList, createProvidersLayout } from "./providers-view";
import { loginOption, providerCard } from "./testing/provider-fixtures";

type LayoutView = ReturnType<Parameters<typeof createProvidersLayout>[0]>;
type ListView = ReturnType<Parameters<typeof createProviderList>[0]>;
type CatalogInput = ReturnType<Parameters<typeof createProviderCatalog>[0]>;

const usable = providerCard({ apiKey: { source: "env" }, catalogStatus: "ready" });
const unconnected = providerCard({
  id: "anthropic",
  displayName: "Anthropic",
  credentialProviderIds: ["anthropic"],
  modelCount: 0,
  availableModelCount: 0,
});

function layout(overrides: Partial<LayoutView> = {}) {
  const view = signal<LayoutView>({
    addProviderOpen: false,
    canMutate: true,
    cards: [],
    configBusy: false,
    configuredModels: [],
    decisionModels: [],
    defaultModels: { primary: "", fallbacks: [], utilityModel: null },
    error: null,
    fastModeOverridden: false,
    loading: false,
    loginBusy: false,
    modelRequired: false,
    providerDetailsReady: true,
    providerUsageFailed: false,
    providerUsageStalled: false,
    thinkingOverridden: false,
    ...overrides,
  });
  return { view, page: createProvidersLayout(view) };
}

describe("layout", () => {
  it("leads a new user with the catalog and holds the defaults until a model exists", () => {
    const { page, view } = layout({ loading: true, cards: [unconnected] });
    expect(page.sections()).toEqual([]);
    view.update((state) => ({ ...state, loading: false }));
    expect(page.sections()).toEqual(["catalog", "providers"]);
    expect(page.defaults()).toBeNull();
    view.update((state) => ({
      ...state,
      configuredModels: [{ provider: "openai", id: "gpt", name: "GPT", available: true }],
    }));
    expect(page.defaults()).toBe("below");
    view.update((state) => ({ ...state, thinkingOverridden: true }));
    expect(page.defaults()).toBe("above");
  });

  it("does not change places while the page reads again", () => {
    const { page, view } = layout({ cards: [usable] });
    expect(page.sections()).toEqual(["providers", "catalog"]);
    view.update((state) => ({ ...state, loading: true, cards: [] }));
    expect(page.sections()).toEqual(["providers", "catalog"]);
    expect(page.showProviders()).toBe(false);
    view.update((state) => ({ ...state, loading: false }));
    expect(page.sections()).toEqual(["catalog", "providers"]);
  });

  it("reports a sign-in without a usable model", () => {
    const { page, view } = layout({ cards: [usable], modelRequired: true });
    expect(page.signedInNoModels()).toBe(true);
    expect([...page.connected()]).toEqual(["openai"]);
    view.update((state) => ({ ...state, cards: [unconnected] }));
    expect(page.signedInNoModels()).toBe(false);
    expect(page.connected().size).toBe(0);
  });

  it.each<Partial<LayoutView>>([
    { canMutate: false },
    { configBusy: true },
    { loginBusy: true },
    { addProviderOpen: true },
  ])("blocks connecting for %o", (state) => {
    expect(layout().page.catalogDisabled()).toBe(false);
    expect(layout(state).page.catalogDisabled()).toBe(true);
  });
});

describe("provider list", () => {
  it("filters both groups and keeps the search field once shown", () => {
    const view = signal<ListView>({
      cards: [usable, unconnected],
      providerQuery: "anthropic",
      refreshing: false,
      updatedAt: 1,
    });
    const list = createProviderList(view);
    expect(list.searchable()).toBe(true);
    expect(list.connected()).toEqual([]);
    expect(list.unconnected().map(({ id }) => id)).toEqual(["anthropic"]);
    list.setSearch(" OPEN ");
    view.update((state) => ({ ...state, refreshing: true }));
    expect(list.search()).toBe(" OPEN ");
    expect(list.connected().map(({ id }) => id)).toEqual(["openai"]);
    expect(list.updated()).toBeUndefined();
    list.setSearch("nothing");
    expect(list.noMatches()).toBe(true);
    list.setSearch("");
    expect(list.searchable()).toBe(true);
  });
});

describe("provider catalog", () => {
  const provider = (id: string, overrides: Partial<LoginProvider> = {}): LoginProvider => ({
    id,
    label: id,
    choices: [],
    authProviders: [id],
    apiKeyProviders: [],
    ...overrides,
  });
  const many = Array.from({ length: 10 }, (_, index) => provider(`provider-${index}`));

  it("shows popular providers first, then all, and searches all of them", () => {
    const input = signal<CatalogInput>({ providers: many, connected: new Set(), first: false });
    const catalog = createProviderCatalog(input);
    expect(catalog.entries()).toHaveLength(8);
    expect(catalog.canShowAll()).toBe(true);
    catalog.toggleShowAll();
    expect(catalog.entries()).toHaveLength(10);
    catalog.toggleShowAll();
    catalog.setQuery("PROVIDER-9");
    expect(catalog.entries().map((entry) => entry.provider.id)).toEqual(["provider-9"]);
    expect(catalog.canShowAll()).toBe(false);
    input.update((state) => ({
      ...state,
      providers: [...many, provider("star", { featured: true })],
    }));
    catalog.setQuery("");
    expect(catalog.entries().map((entry) => entry.provider.id)).toEqual(["star"]);
  });

  it("takes the query of the address only on a page without providers", () => {
    const input = signal<CatalogInput>({
      providers: many,
      connected: new Set(),
      first: true,
      providerQuery: "provider-3",
    });
    const catalog = createProviderCatalog(input);
    expect(catalog.entries()).toHaveLength(1);
    catalog.setQuery("provider-4");
    input.update((state) => ({ ...state, connected: new Set(["x"]) }));
    expect(catalog.query()).toBe("provider-4");
    input.update((state) => ({ ...state, providerQuery: "provider-5" }));
    expect(catalog.query()).toBe("provider-5");
    input.update((state) => ({ ...state, first: false }));
    expect(catalog.query()).toBe("");
  });

  it("names each way to connect once", () => {
    const catalog = createProviderCatalog(() => ({
      providers: [
        provider("openai", {
          choices: [
            { ...loginOption("a", "openai", "Browser", "oauth"), authProvider: "openai" },
            { ...loginOption("b", "openai", "Device", "oauth"), authProvider: "openai" },
          ],
          apiKeyProviders: ["openai"],
        }),
      ],
      connected: new Set(["openai"]),
      first: false,
    }));
    const [connected, ...ways] = catalog.entries()[0]?.summary.split(" · ") ?? [];
    expect(connected).toBe("Connected");
    expect(ways).toHaveLength(2);
  });
});
