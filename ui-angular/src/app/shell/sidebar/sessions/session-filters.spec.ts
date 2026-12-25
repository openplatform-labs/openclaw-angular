import { ChangeDetectionStrategy, Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createMediaQueryList } from "@ui/test-helpers/media-query.ts";
import { page, row } from "../session-data/testing/sidebar-fixture";
import { SectionFilter, type SectionFilterOptions } from "./section-filter";
import { SidebarOwnerFilter } from "./sidebar-owner-filter";
import { SidebarOwnerPicker } from "./sidebar-owner-picker";
import { SidebarSessionFilterPopover } from "./sidebar-session-filter-popover";
import { press, startSessionList } from "./testing/session-list-fixture";

@Component({
  imports: [SidebarSessionFilterPopover],
  template: `
    <button #anchor>Filter</button>
    @if (open()) {
      <openclaw-sidebar-session-filter-popover
        label="Filter sessions"
        [anchor]="anchor"
        [initialFocus]="initialFocus"
        (close)="closed($event)"
      >
        <label><input type="radio" name="sort" value="a" />A</label>
        <label><input type="radio" name="sort" value="b" checked />B</label>
        <button type="button" id="last">Sort</button>
      </openclaw-sidebar-session-filter-popover>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FilterPage {
  readonly open = signal(true);
  readonly closed = vi.fn((_restoreFocus: boolean) => this.open.set(false));
  readonly popover = viewChild(SidebarSessionFilterPopover);
  initialFocus: (() => HTMLElement | undefined) | undefined;
}

async function openFilter(initialFocus?: (root: HTMLElement) => HTMLElement | null) {
  const fixture = TestBed.createComponent(FilterPage);
  const root: HTMLElement = fixture.nativeElement;
  if (initialFocus) {
    fixture.componentInstance.initialFocus = () => initialFocus(root) ?? undefined;
  }
  document.body.append(root);
  onTestFinished(() => root.remove());
  fixture.autoDetectChanges();
  await fixture.whenStable();
  return {
    fixture,
    root,
    checked: root.querySelector<HTMLInputElement>("input[value=b]")!,
    last: root.querySelector<HTMLButtonElement>("#last")!,
    panel: root.querySelector<HTMLElement>(".sidebar-session-filter-panel")!,
  };
}

it("gives the focus to the checked choice, or to the control its owner names", async () => {
  const { checked, panel } = await openFilter();
  expect(panel.getAttribute("aria-label")).toBe("Filter sessions");
  expect(document.activeElement).toBe(checked);
});

it("gives the focus to the control its owner names", async () => {
  const { last } = await openFilter((root) => root.querySelector("#last"));
  expect(document.activeElement).toBe(last);
});

it("closes with Escape", async () => {
  const { checked, fixture } = await openFilter();
  checked.dispatchEvent(press("Escape"));
  await fixture.whenStable();
  expect(fixture.componentInstance.closed).toHaveBeenCalled();
});

it("keeps the focus in the sheet of a small screen", async () => {
  vi.stubGlobal("matchMedia", (query: string) => createMediaQueryList(query, true));
  onTestFinished(() => void vi.unstubAllGlobals());
  const { checked, last, panel, root } = await openFilter();
  expect(panel.getAttribute("aria-modal")).toBe("true");
  expect(root.querySelector(".sidebar-session-filter-panel__backdrop")).not.toBeNull();
  last.focus();
  const tab = press("Tab");
  last.dispatchEvent(tab);
  expect(tab.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(checked);
  checked.dispatchEvent(press("Tab", { shiftKey: true }));
  expect(document.activeElement).toBe(last);
  // Between the ends the browser moves the focus.
  const inside = press("Tab", { shiftKey: true });
  last.dispatchEvent(inside);
  expect(inside.defaultPrevented).toBe(false);
});

it("filters a section and gives the focus back", async () => {
  const value = signal("all");
  const options: SectionFilterOptions = {
    label: "Filter people",
    resetLabel: "Show all",
    resetId: "reset",
    pickers: () => [
      {
        id: "status",
        label: "Status",
        value: value(),
        options: [
          { value: "all", label: "All" },
          { value: "running", label: "Running" },
        ],
        onChange: (next) => value.set(next),
      },
    ],
    filtered: () => value() !== "all",
    onReset: () => value.set("all"),
  };
  const fixture = TestBed.createComponent(SectionFilter);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => root.remove());
  fixture.componentRef.setInput("options", options);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const trigger = root.querySelector<HTMLButtonElement>("button")!;
  expect(trigger.getAttribute("aria-label")).toBe("Filter people");
  expect(trigger.classList).not.toContain("sidebar-session-sort--filtered");
  value.set("running");
  await fixture.whenStable();
  expect(trigger.classList).toContain("sidebar-session-sort--filtered");
  trigger.click();
  await fixture.whenStable();
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(root.querySelector("#status")?.textContent).toContain("Running");
  root.querySelector<HTMLButtonElement>("#reset")!.click();
  await fixture.whenStable();
  expect(value()).toBe("all");
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(trigger);
});

const actor = (id: string) => ({
  type: "human" as const,
  id,
  label: `Name of ${id}`,
  identity: { type: "profile" as const, id },
});
const owned = (key: string, id: string) => row(key, { owner: { actor: actor(id) } });

it("chooses whose sessions the list shows", async () => {
  const { content, settle, sidebar } = await startSessionList({
    view: SidebarOwnerPicker,
    handlers: {
      "sessions.list": () =>
        page([owned("a", "ann"), owned("b", "bob")], {
          owners: ["ann", "bob"].map((id) => actor(id)),
        }),
    },
  });
  const { owner } = sidebar;
  await vi.waitFor(() => {
    TestBed.tick();
    expect(content.querySelector("#sidebar-session-owner-title")).not.toBeNull();
  });
  const title = content.querySelector<HTMLButtonElement>("#sidebar-session-owner-title")!;
  expect(title.textContent).toContain("All");
  title.click();
  await settle();
  const option = () =>
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((element) =>
      element.textContent?.includes("Name of bob"),
    );
  expect(option()).toBeDefined();
  option()!.click();
  await settle();
  expect(owner.sessionOwnerFilterId).toBe("bob");
  expect(title.textContent).toContain("Name of bob");
});

it("has only a title when all sessions belong to one person", async () => {
  const { content } = await startSessionList({ view: SidebarOwnerPicker, rows: () => [row("a")] });
  expect(content.querySelector("#sidebar-session-owner-title")).toBeNull();
  expect(content.querySelector(".sidebar-panel-header__title")?.textContent).toBe("Sessions");
});

it("lists the owners for a menu", () => {
  const owners = [
    { type: "human" as const, id: "ann", label: "Ann" },
    { type: "human" as const, id: "bob", label: "Bob" },
  ];
  const params = {
    owners,
    ownerFilterId: "bob",
    involvingMe: false,
    selfOwnerId: "ann",
    compact: false,
  };
  const entries = SidebarOwnerFilter(params);
  expect(entries.map(({ id }) => id)).toEqual([
    "owner-separator",
    "owner-heading",
    "owner:",
    "involving-me",
    "specific-owner",
  ]);
  const submenu = entries.at(-1)!;
  expect(submenu).toMatchObject({
    closeOnSelect: false,
    children: [
      { id: "owner:ann", checked: false, label: "Ann (you)" },
      { id: "owner:bob", checked: true, label: "Bob" },
    ],
  });
  expect(SidebarOwnerFilter({ ...params, compact: true }).at(-1)).toMatchObject({
    id: "compact:open-specific-owner",
    children: undefined,
  });
  expect(SidebarOwnerFilter({ ...params, owners: [], ownerFilterId: null })).toEqual([]);
});
