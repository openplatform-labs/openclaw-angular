import { i18n } from "@ui/i18n/index.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { SidebarPagesMenu, SidebarPluginSection } from "./sidebar-pages-menu";
import { startMenus } from "./testing/menus-fixture";

const entry = (key: string) => `.sidebar-pages [data-sidebar-entry="${key}"]`;

async function openPages(inputs: Parameters<typeof startMenus>[0] = {}) {
  const navigated = vi.fn();
  const onNavigate = vi.fn();
  const update = vi.fn((next: string[]) =>
    harness.inputs.update((current) => ({ ...current, sidebarEntries: next })),
  );
  const harness = await startMenus({
    view: SidebarPagesMenu,
    viewInputs: () => ({ navigated }),
    ...inputs,
    inputs: {
      sidebarEntries: [],
      onUpdateSidebarEntries: update,
      onNavigate,
      enabledRouteIds: ["usage", "meetings", "cron", "sessions"],
      ...inputs.inputs,
    },
  });
  return { ...harness, navigated, onNavigate, update };
}

describe("the list of pages", () => {
  it("has the pages that are available, by title, without the sessions", async () => {
    const { all, inputs, settle, get } = await openPages();
    const keys = () => all(".sidebar-pages [data-sidebar-entry]").map((row) => row.dataset);
    const titles = all(".sidebar-pages .nav-item__text").map((text) => text.textContent ?? "");
    expect(keys()).toHaveLength(3);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
    const usage = get(entry("route:usage"));
    inputs.update((value) => ({ ...value, activeRouteId: "usage", enabledRouteIds: ["usage"] }));
    await settle();
    expect(keys()).toHaveLength(1);
    expect(get(entry("route:usage"))).toBe(usage);
    expect(usage.querySelector("a")?.getAttribute("aria-current")).toBe("page");
  });

  it("keeps the focused row through updates of the sessions and of the language", async () => {
    await i18n.setLocale("en");
    onTestFinished(() => i18n.setLocale("en"));
    const { emit, get, settle } = await openPages();
    const usage = get(entry("route:usage"));
    const link = usage.querySelector("a")!;
    link.focus();
    await emit("sessions.changed", { sessionKey: "agent:main:main", reason: "patch" });
    await i18n.setLocale("de");
    await settle();
    expect(get(entry("route:usage"))).toBe(usage);
    expect(usage.querySelector(".nav-item__text")?.textContent).toBe("Nutzung");
    expect(document.activeElement).toBe(link);
  });

  it("pins and unpins a page", async () => {
    const { get, click, update } = await openPages();
    const pin = get(entry("route:usage")).parentElement!.querySelector<HTMLElement>(
      ".sidebar-pages__pin",
    )!;
    expect(pin.getAttribute("aria-label")).toBe("Pin");
    await click(pin);
    expect(update).toHaveBeenLastCalledWith(["route:usage"]);
    expect(pin.getAttribute("aria-label")).toBe("Unpin");
    expect(pin.classList).toContain("sidebar-pages__pin--pinned");
    await click(pin);
    expect(update).toHaveBeenLastCalledWith([]);
  });

  it("tells what was chosen before the link goes there", async () => {
    const { get, click, navigated, onNavigate } = await openPages();
    await click(get(entry("route:usage")).querySelector("a")!);
    expect(navigated).toHaveBeenCalledExactlyOnceWith({ type: "route", route: "usage" });
    expect(onNavigate).toHaveBeenCalledWith("usage", undefined);
  });

  it("starts and ends a drag of a page", async () => {
    const { get, host } = await openPages();
    const page = get(entry("route:usage"));
    expect(page.getAttribute("draggable")).toBe("true");
    const setData = vi.fn();
    page.dispatchEvent(
      Object.assign(new Event("dragstart", { bubbles: true }), {
        dataTransfer: { setData, getData: () => "", types: [], effectAllowed: "" },
      }),
    );
    expect(setData).toHaveBeenCalled();
    expect(host.owner.sessionOrganizer.draggingSidebarEntry).toBe("route:usage");
    page.dispatchEvent(new Event("dragend", { bubbles: true }));
    expect(host.owner.sessionOrganizer.draggingSidebarEntry).toBeNull();
  });
});

describe("the pages of plugins", () => {
  const signal = new AbortController().signal;
  const openPage = vi.fn();
  const page = (id: string, label: string, parent?: string) => ({
    key: `fleet/${id}`,
    pluginId: "fleet",
    value: { id, label, parent, page: { id } },
    host: { navigation: { pageHref: () => `/plugin/fleet/${id}`, openPage } },
    signal,
  });

  async function startPlugins(options: Parameters<typeof startMenus>[0]) {
    const harness = await startMenus(options);
    const entries = [page("overview", "Fleet"), page("ships", "Ships", "overview")];
    // SAFETY: the sidebar reads only the members above.
    vi.spyOn(harness.host.owner, "pluginNavigation").mockReturnValue(
      entries as unknown as ReturnType<typeof harness.host.owner.pluginNavigation>,
    );
    harness.inputs.update((value) => ({
      ...value,
      activeRouteId: "plugin",
      activePluginTabId: "fleet/ships",
    }));
    await harness.settle();
    return harness;
  }

  it("lists a page but not the ones below it", async () => {
    const { all, get, click } = await startPlugins({
      view: SidebarPagesMenu,
      inputs: { enabledRouteIds: ["usage"] },
    });
    expect(
      all(".sidebar-pages [data-sidebar-entry]").map((row) =>
        row.getAttribute("data-sidebar-entry"),
      ),
    ).toEqual(["route:usage", "plugin:fleet/overview"]);
    await click(get(entry("plugin:fleet/overview")).querySelector("a")!);
    expect(openPage).toHaveBeenLastCalledWith({ id: "overview" });
  });

  it("shows the open page with those beside it in the place of the sessions", async () => {
    const { all, get } = await startPlugins({ view: SidebarPluginSection });
    expect(get(".sidebar-plugin-section").getAttribute("aria-label")).toBe("Fleet");
    expect(all(".sidebar-plugin-section .nav-item__text").map((text) => text.textContent)).toEqual([
      "Fleet",
      "Ships",
    ]);
  });
});
