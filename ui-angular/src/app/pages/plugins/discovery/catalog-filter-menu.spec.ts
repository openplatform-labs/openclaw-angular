import { Component, inject, Injector, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import {
  pluginDiscoverySelectionFromSearch,
  type PluginDiscoverySelection,
} from "@ui/pages/plugins/discovery-selection.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { focused, press, renderPage } from "../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { createPluginCatalogFilters } from "../state/catalog-filters";
import { PluginCatalogFilterMenu } from "./catalog-filter-menu";

prepareJsdomForPopovers();

@Component({
  imports: [PluginCatalogFilterMenu],
  template: `<app-plugin-catalog-filter-menu [filters]="filters" />`,
})
class Host {
  /** What the page knows, and what the menu was last given. */
  current = pluginDiscoverySelectionFromSearch("");
  readonly selection = signal(this.current);
  deferred = false;
  readonly update = vi.fn(
    (change: (current: PluginDiscoverySelection) => PluginDiscoverySelection) => {
      this.current = change(this.current);
      if (!this.deferred) {
        this.selection.set(this.current);
      }
    },
  );
  readonly filters = runInInjectionContext(inject(Injector), () =>
    createPluginCatalogFilters({ selection: this.selection, update: this.update }),
  );
}

beforeEach(() => i18n.setLocale("en"));
afterEach(() => TestBed.resetTestingModule());

async function mount(search: string) {
  const page = await renderPage(Host);
  const { host } = page;
  const show = async (next: string) => {
    host.current = pluginDiscoverySelectionFromSearch(next);
    host.selection.set(host.current);
    await page.settle();
  };
  await show(search);
  const trigger = page.get(".plugin-filter-menu__trigger");
  const rows = () => [...page.root.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  const name = (row: HTMLElement) =>
    row.getAttribute("aria-label") ?? row.textContent?.trim() ?? "";
  const item = (label: string) => {
    const row = rows().find((candidate) => name(candidate) === label);
    if (!row) {
      throw new Error(`There is no filter "${label}".`);
    }
    return row;
  };
  return {
    ...page,
    trigger,
    show,
    item,
    items: () =>
      rows().map((row) => ({ label: name(row), checked: row.getAttribute("aria-checked") })),
    name: () => trigger.getAttribute("aria-label"),
    async open() {
      trigger.click();
      await page.settle();
    },
    async click(label: string) {
      item(label).click();
      await page.settle();
    },
    async press(key: string) {
      press(key);
      await page.settle();
    },
  };
}

it("names the button with the number of active filters", async () => {
  const menu = await mount("");
  expect(menu.name()).toBe("Filter plugins");
  expect(menu.root.querySelector(".plugin-filter-menu__count")).toBeNull();
  await menu.show("?category=web&capabilities=web-fetch");
  expect(menu.name()).toBe("Filter plugins, 1 active");
  expect(menu.get(".plugin-filter-menu__count").textContent).toBe("1");
  await menu.show("?intent=official&capabilities=web-fetch,web-search");
  expect(menu.name()).toBe("Filter plugins, 3 active");
});

it("lists the selected capabilities first and stays open while filters change", async () => {
  const menu = await mount("?category=web&capabilities=web-search");
  await menu.open();
  expect(menu.trigger.getAttribute("aria-expanded")).toBe("true");
  expect(menu.items().slice(0, 2)).toEqual([
    { label: "Web search", checked: "true" },
    { label: "Text to speech", checked: "false" },
  ]);
  expect(menu.items().at(-2)).toEqual({ label: "Official only", checked: "false" });

  await menu.click("Web fetching");
  await menu.click("Official only");
  expect(menu.host.current).toEqual({
    intent: "official",
    category: "web",
    capabilities: "web-fetch,web-search",
  });
  expect(menu.item("Web fetching").getAttribute("aria-checked")).toBe("true");
  expect(menu.trigger.getAttribute("aria-expanded")).toBe("true");
  expect(menu.name()).toBe("Filter plugins, 3 active");
  expect(menu.items()[0]?.label).toBe("Web search");

  const clear = menu.item("Clear filters");
  clear.focus();
  await menu.press("Enter");
  expect(menu.host.current).toEqual({ intent: "all", category: "web", capabilities: undefined });
  expect(clear.getAttribute("aria-disabled")).toBe("true");
  expect(focused()).toBe(clear);
  const updates = menu.host.update.mock.calls.length;
  await menu.click("Clear filters");
  expect(menu.host.update).toHaveBeenCalledTimes(updates);
});

it("changes the selection of the page, not the one that was drawn last", async () => {
  const menu = await mount("?category=web");
  menu.host.deferred = true;
  await menu.open();
  await menu.click("Web fetching");
  await menu.click("Web search");
  await menu.click("Official only");
  expect(menu.name()).toBe("Filter plugins");
  expect(menu.host.current).toEqual({
    intent: "official",
    category: "web",
    capabilities: "web-fetch,web-search",
  });
});

it("moves from the search into the list and returns the focus on Escape", async () => {
  const menu = await mount("");
  await menu.open();
  const search = menu.root.querySelector<HTMLInputElement>('input[type="search"]')!;
  expect(focused()).toBe(search);
  search.value = "web";
  search.dispatchEvent(new InputEvent("input", { bubbles: true }));
  await menu.settle();
  expect(menu.items().map(({ label }) => label)).toEqual([
    "Web search",
    "Web fetching",
    "Web content extraction",
    "Official only",
    "Clear filters",
  ]);
  await menu.press("ArrowDown");
  expect(focused()).toBe(menu.item("Web search"));
  await menu.press("ArrowDown");
  await menu.press("Enter");
  expect(menu.host.current).toEqual({ intent: "all", category: null, capabilities: "web-fetch" });
  expect(menu.trigger.getAttribute("aria-expanded")).toBe("true");
  await menu.press("Escape");
  expect(menu.trigger.getAttribute("aria-expanded")).toBe("false");
  expect(focused()).toBe(menu.trigger);
});

it("says that no capability matches", async () => {
  const menu = await mount("");
  await menu.open();
  const search = menu.root.querySelector<HTMLInputElement>('input[type="search"]')!;
  search.value = "zzz";
  search.dispatchEvent(new InputEvent("input", { bubbles: true }));
  await menu.settle();
  expect(menu.get(".plugin-filter-menu__empty").textContent).toContain("zzz");
  expect(menu.items().map(({ label }) => label)).toEqual(["Official only", "Clear filters"]);
});

it("keeps a capability that only an address can select until the menu closes", async () => {
  const menu = await mount("?capabilities=storage");
  await menu.open();
  expect(menu.items()[0]).toEqual({ label: "storage", checked: "true" });
  const storage = menu.item("storage");
  storage.focus();
  await menu.press("Enter");
  expect(menu.host.current.capabilities).toBeUndefined();
  expect(focused()).toBe(storage);
  expect(storage.getAttribute("aria-checked")).toBe("false");
  await menu.press("ArrowDown");
  expect(focused()).toBe(menu.item("Text to speech"));
  await menu.press("Escape");
  await menu.open();
  expect(menu.items()[0]?.label).toBe("Text to speech");
  expect(menu.items().some(({ label }) => label === "storage")).toBe(false);
});
