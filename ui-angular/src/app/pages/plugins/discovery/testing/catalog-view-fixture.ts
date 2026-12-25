import { Component, inject, Injector, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { PluginDiscoveryEntry } from "@ui/lib/plugins/index.ts";
import { vi } from "vitest";
import { gatewayClient } from "../../../../core/adapters/testing/gateway-fixture";
import type { PluginCatalogCardInput } from "../../state/catalog-card";
import { createPluginCatalogResults, type PluginCatalogInput } from "../../state/catalog-results";
import type { PluginsPageModel } from "../../state/plugins-page-state";
import type { PluginsView } from "../../state/plugins-view";
import { PluginCatalogResultsView } from "../catalog-results";

// Test support only: the catalog over an input that a test changes, without a gateway.

export type CatalogState = PluginCatalogInput & {
  iconUrls?: Record<string, string>;
  catalogIconUrls?: Record<string, string>;
  canInstall?: boolean;
  signInAllowed?: boolean;
};

const state = signal<CatalogState | null>(null);
const current = () => {
  const value = state();
  if (!value) {
    throw new Error("The catalog has no state yet.");
  }
  return value;
};

@Component({
  imports: [PluginCatalogResultsView],
  template: `<app-plugin-catalog-results
    [page]="page"
    [view]="view"
    (openEntry)="opened($event)"
  />`,
})
class CatalogHost {
  readonly actions = {
    install: vi.fn<PluginCatalogCardInput["onInstall"]>(),
    retryInstall: vi.fn<PluginCatalogCardInput["onRetryInstall"]>(),
    continueInstall: vi.fn<NonNullable<PluginCatalogCardInput["onContinueInstall"]>>(),
    signIn: vi.fn<NonNullable<PluginCatalogCardInput["onSignIn"]>>(),
    refresh: vi.fn(),
    loadMore: vi.fn(),
    ensureCategories: vi.fn(),
    updateQuery: vi.fn<(query: string) => void>(),
    selectIntent: vi.fn<(intent: string) => void>(),
    selectCategory: vi.fn<(category: string | null) => void>(),
    clearFilters: vi.fn(),
  };
  readonly opened = vi.fn<(id: string) => void>();

  // SAFETY: the catalog reads these members of the page and nothing else.
  readonly page = {
    context: { basePath: "" },
    discovery: {
      read: () => current().discovery,
      refresh: this.actions.refresh,
      loadMore: this.actions.loadMore,
      ensureCategories: this.actions.ensureCategories,
    },
    icons: {
      register: () => () => undefined,
      installed: { isLoading: () => false },
      catalog: { isLoading: () => false },
    },
    read: () => ({
      iconUrls: current().iconUrls ?? {},
      catalogIconUrls: current().catalogIconUrls ?? {},
    }),
    registerInstallAction: () => () => undefined,
    updateDiscoveryQuery: this.actions.updateQuery,
  } as unknown as PluginsPageModel;

  // SAFETY: as above. The results are the real ones.
  readonly view = {
    results: runInInjectionContext(inject(Injector), () => createPluginCatalogResults(current)),
    installTitle: () => undefined,
    cardInput: (plugin: PluginDiscoveryEntry): PluginCatalogCardInput => {
      const { canInstall = true, signInAllowed = true, ...input } = current();
      return {
        ...input,
        plugin,
        client: gatewayClient(),
        canInstall,
        onInstall: this.actions.install,
        onRetryInstall: this.actions.retryInstall,
        onContinueInstall: this.actions.continueInstall,
        ...(signInAllowed ? { onSignIn: this.actions.signIn } : {}),
      };
    },
    selectIntent: this.actions.selectIntent,
    selectCategory: this.actions.selectCategory,
    clearFilters: this.actions.clearFilters,
  } as unknown as PluginsView;
}

export async function renderCatalog(initial: CatalogState) {
  state.set(initial);
  const fixture = TestBed.createComponent(CatalogHost);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const find = <T extends Element = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector);
  const texts = (selector: string) =>
    [...root.querySelectorAll(selector)].map((element) => element.textContent?.trim());
  return {
    root,
    find,
    texts,
    ...fixture.componentInstance.actions,
    opened: fixture.componentInstance.opened,
    async update(next: CatalogState): Promise<void> {
      state.set(next);
      await fixture.whenStable();
    },
    settle: () => fixture.whenStable(),
    /** The plugins on the page, without outlines. */
    ids: (scope: ParentNode = root) =>
      [...scope.querySelectorAll<HTMLElement>("article.plugin-catalog-card")].map(
        (card) => card.dataset["pluginId"],
      ),
    section: (id: string) => find(`[data-catalog-section="${id}"]`),
    chips: () => texts(".plugin-catalog-chips button"),
    button(label: string): HTMLElement {
      const match = [...root.querySelectorAll<HTMLElement>("button, cds-button")].find(
        (element) => element.textContent?.trim() === label,
      );
      if (!match) {
        throw new Error(`There is no button "${label}".`);
      }
      return match;
    },
  };
}
