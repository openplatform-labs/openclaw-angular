import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  loadStoredHiddenSessionCatalogIds,
  loadStoredSidebarSessionSortMode,
  loadStoredSidebarSessionStatusFilter,
  loadStoredSidebarSessionsGrouping,
  loadStoredSidebarSessionsShowCron,
  loadStoredSidebarSessionsShowPreview,
} from "@ui/components/app-sidebar-session-types.ts";
import { ToastService } from "../../../core/toasts/toast.service";
import { row } from "../session-data/testing/sidebar-fixture";
import { automationsFiltered } from "../views/substitutes/automations-filter";
import { startMenus } from "./testing/menus-fixture";

afterEach(() => localStorage.clear());

async function openSort(options: Parameters<typeof startMenus>[0] = {}) {
  const onNavigate = vi.fn();
  const harness = await startMenus({
    rows: () => [row("notes", { category: "Research" })],
    ...options,
    inputs: { onNavigate, ...options.inputs },
  });
  const toggle = async () => {
    harness.menus.togglePositionedMenu("sessionSort", harness.trigger);
    await harness.settle();
  };
  await toggle();
  const status = (index: number) =>
    harness.all("#sidebar-sessions-status button")[index] ?? expect.fail("no such status");
  const choose = async (picker: string, option: string) => {
    await harness.click(`#sidebar-sessions-${picker}`);
    const choice = harness
      .all('[role="option"]')
      .find((element) => element.checkVisibility() && element.textContent?.trim() === option);
    await harness.click(choice ?? expect.fail(`no option ${option}`));
  };
  return { ...harness, onNavigate, toggle, status, choose };
}

describe("the menu of the session list", () => {
  it("applies each choice at once, stays open and starts at the chosen status", async () => {
    const { status, find, get, click, choose, toggle } = await openSort();
    expect(document.activeElement).toBe(status(0));
    expect(find("#sidebar-sessions-reset")).toBeNull();
    const panel = get(".sidebar-session-filter-panel");

    await click(status(2));
    expect(loadStoredSidebarSessionStatusFilter()).toBe("archived");
    await click("#sidebar-sessions-cron");
    expect(get("#sidebar-sessions-cron").getAttribute("aria-checked")).toBe("true");
    expect(loadStoredSidebarSessionsShowCron()).toBe(true);
    await click("#sidebar-sessions-preview");
    expect(loadStoredSidebarSessionsShowPreview()).toBe(true);
    await choose("sort", "Created");
    expect(loadStoredSidebarSessionSortMode()).toBe("created");
    expect(find("#sidebar-sessions-project-groups")).toBeNull();
    await choose("group", "Project");
    expect(loadStoredSidebarSessionsGrouping()).toBe("project");
    expect(get("#sidebar-sessions-project-groups").getAttribute("aria-checked")).toBe("false");
    expect(get(".sidebar-session-filter-panel")).toBe(panel);

    await toggle();
    expect(find(".sidebar-session-sort-menu")).toBeNull();
    await toggle();
    expect(document.activeElement).toBe(status(2));
  });

  it("resets the filters and the display, with the focus on Active", async () => {
    const { status, click, find, choose } = await openSort();
    await click(status(3));
    await click("#sidebar-sessions-system");
    await choose("group", "None");
    await click("#sidebar-sessions-reset");
    expect(loadStoredSidebarSessionStatusFilter()).toBe("active");
    expect(loadStoredSidebarSessionsGrouping()).toBe("category");
    expect(document.activeElement).toBe(status(0));
    expect(find("#sidebar-sessions-reset")).toBeNull();
  });

  it("keeps the hidden grouping when it resets the sessions of all agents", async () => {
    const harness = await openSort();
    await harness.choose("group", "Project");
    harness.inputs.update((value) => ({ ...value, sidebarAgentsMode: "roster" as const }));
    await harness.settle();
    expect(harness.find("#sidebar-sessions-group")).toBeNull();
    expect(harness.find("#sidebar-sessions-empty")).toBeNull();
    await harness.click("#sidebar-sessions-preview");
    await harness.click("#sidebar-sessions-reset");
    expect(loadStoredSidebarSessionsGrouping()).toBe("project");
  });

  it("goes to all sessions and to the sources of sessions", async () => {
    const { all, click, find, toggle, onNavigate } = await openSort();
    const [sessions] = all("a.sidebar-session-filter-footer");
    expect(sessions?.getAttribute("href")).toBe("/sessions");
    await click(sessions!);
    expect(onNavigate).toHaveBeenLastCalledWith("sessions");
    expect(find(".sidebar-session-sort-menu")).toBeNull();
    await toggle();
    await click("#sidebar-sessions-sources");
    expect(onNavigate).toHaveBeenLastCalledWith("appearance", {
      search: "?section=__appearance__",
      hash: "#settings-session-sources",
    });
    expect(find(".sidebar-session-sort-menu")).toBeNull();
  });
});

describe("the filters of the other lists", () => {
  it("applies one choice for people, closes and gives the focus back", async () => {
    const { host, menus, trigger, settle, click, find, all } = await startMenus();
    menus.togglePositionedMenu("peopleFilter", trigger);
    await settle();
    await click("#sidebar-people-sort");
    await click(
      all('[role="option"]').find((option) => option.textContent?.trim() === "Name") ??
        expect.fail("no option"),
    );
    expect(host.owner.people.sortMode).toBe("name");
    expect(find(".sidebar-people-filter-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    menus.togglePositionedMenu("peopleFilter", trigger);
    await settle();
    await click("#sidebar-people-reset");
    expect(host.owner.people.sortMode).toBe("presence");
  });

  it("shows the filter of the automations", async () => {
    const { menus, trigger, settle, all, click, find } = await startMenus();
    menus.togglePositionedMenu("automationsFilter", trigger);
    await settle();
    await click(
      all(".sidebar-session-filter-panel .picker-select__trigger")[0] ?? expect.fail("no picker"),
    );
    const states = all('[role="option"]').filter((option) => option.checkVisibility());
    await click(states.at(-1) ?? expect.fail("no option"));
    expect(automationsFiltered()).toBe(true);
    expect(find(".sidebar-session-filter-panel")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("the menu of a session source", () => {
  async function openCatalog(options: Parameters<typeof startMenus>[0] = {}) {
    const harness = await startMenus(options);
    harness.menus.toggleCatalogViewMenu("claude", harness.trigger);
    await harness.settle();
    return harness;
  }

  it("groups the sessions and gives the focus back", async () => {
    const { host, get, click, find, trigger } = await openCatalog();
    expect(get('[data-value="grouping:project"]').getAttribute("role")).toBe("menuitemradio");
    await click('[data-value="grouping:none"]');
    expect(host.owner.catalogProjectGrouping).toBe("none");
    expect(find(".sidebar-catalog-view-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("hides the source and can bring it back", async () => {
    const onNavigate = vi.fn();
    const { click, find } = await openCatalog({ inputs: { onNavigate } });
    const show = vi.spyOn(TestBed.inject(ToastService), "show").mockReturnValue(true);
    await click('[data-value="hide-catalog"]');
    expect(find(".sidebar-catalog-view-menu")).toBeNull();
    expect([...loadStoredHiddenSessionCatalogIds()]).toEqual(["claude"]);
    const toast = show.mock.calls[0]?.[0];
    const { message } = toast ?? {};
    if (!(message instanceof DocumentFragment)) {
      throw new Error("The message has no link.");
    }
    const link = message.querySelector("a");
    expect(link?.getAttribute("href")).toBe(
      "/settings/appearance?section=__appearance__#settings-appearance-sidebar",
    );
    link?.click();
    expect(onNavigate).toHaveBeenCalledWith("appearance", {
      search: "?section=__appearance__",
      hash: "#settings-appearance-sidebar",
    });
    toast?.onAction?.();
    expect([...loadStoredHiddenSessionCatalogIds()]).toEqual([]);
  });
});
