import { TestBed } from "@angular/core/testing";
import type { SessionsListResult } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { DashboardGalleryFilters } from "@ui/pages/dashboards/gallery-filters.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { DashboardsView } from "./dashboards-view";
import { galleryData, settled, stubIntersections } from "./testing/gallery-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(async () => {
  await i18n.setLocale("en");
  stubIntersections();
});

const filters: DashboardGalleryFilters = {
  query: "",
  ownerIds: [],
  sort: "updated",
  view: "grid",
  group: "none",
};

const dashboard = {
  key: "agent:main:dashboard:12345678-90ab-cdef-1234-567890abcdef",
  kind: "direct",
  boardFace: "chat",
  displayName: "Deploy monitor",
  updatedAt: 2,
} satisfies SessionsListResult["sessions"][number];

function mountGallery(inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(DashboardsView);
  const set = (values: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(values)) {
      fixture.componentRef.setInput(name, value);
    }
    TestBed.tick();
  };
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  onTestFinished(() => host.remove());
  set({
    data: galleryData([dashboard]),
    filters,
    handlers: { onFilterChange: vi.fn() },
    ...inputs,
  });
  return { host, set };
}

it.each([
  ["grid", "none", []],
  ["list", "author", ["Author 0", "Author 1", "Author 2"]],
] as const)("bounds the initial %s/%s gallery by cards", (view, group, headings) => {
  const rows = Array.from({ length: 200 }, (_, index) => ({
    ...dashboard,
    key: `agent:main:dashboard:volume-${index}`,
    displayName: `Volume ${index}`,
    updatedAt: 200 - index,
    createdActor: {
      type: "human" as const,
      id: `author-${Math.min(2, Math.floor(index / 5))}`,
      label: `Author ${Math.min(2, Math.floor(index / 5))}`,
    },
  }));
  const { host } = mountGallery({ data: galleryData(rows), filters: { ...filters, view, group } });
  const cards = host.querySelectorAll("[data-dashboard-session]");
  expect(cards).toHaveLength(12);
  expect(cards[11]?.getAttribute("data-dashboard-session")).toBe("agent:main:dashboard:volume-11");
  expect(
    [...host.querySelectorAll(".dashboards-group__heading > span")].map((heading) =>
      heading.textContent?.trim(),
    ),
  ).toEqual(headings);
  expect(host.querySelector("[aria-setsize]")?.getAttribute("aria-setsize")).toBe("200");
});

it.each([
  ["gallery", "[data-dashboard-session]", "Release health"],
  ["empty", "[data-dashboards-empty]", "No dashboards yet"],
  ["error", '[role="alert"]', "Dashboard service unavailable"],
])("resolves the accessible dashboard skeleton to %s", async (outcome, selector, message) => {
  const { host, set } = mountGallery({ data: undefined });
  const busy = host.querySelector('[aria-busy="true"]');
  const placeholders = busy?.querySelectorAll(".skeleton") ?? [];
  expect(placeholders.length).toBeGreaterThan(0);
  expect(busy?.querySelectorAll(".dashboards-grid .dashboard-preview").length).toBeGreaterThan(0);
  for (const placeholder of placeholders) {
    expect(placeholder.closest('[aria-hidden="true"]')).not.toBeNull();
  }
  expect(host.querySelector('[role="status"]')?.textContent).toContain("Loading");
  expect(busy?.querySelectorAll("a, button, input, select, textarea")).toHaveLength(0);

  set({
    data:
      outcome === "gallery"
        ? galleryData([
            {
              key: "agent:main:dashboard:release",
              kind: "direct",
              displayName: "Release health",
              updatedAt: null,
            },
          ])
        : outcome === "empty"
          ? galleryData([])
          : galleryData([], { result: null, error: "Dashboard service unavailable" }),
  });
  await settled(() => {
    expect(busy?.isConnected).toBe(false);
    expect(host.querySelector(selector)?.textContent).toContain(message);
  });
  if (outcome === "gallery") {
    expect(host.querySelector(selector)?.textContent).toContain("Update time unknown");
  }
  if (outcome === "empty") {
    expect(host.querySelector(selector)?.textContent).toContain(
      "Ask your agent to make a dashboard in any conversation.",
    );
  }
  if (outcome === "error") {
    expect(host.querySelector("[data-dashboards-empty]")).toBeNull();
  }
});

it.each([
  [{ ownerIds: [], sort: "updated" }, false],
  [{ ownerIds: ["riley"], sort: "updated" }, true],
  [{ ownerIds: [], sort: "title" }, false],
] as const)("marks the author filter trigger for %j", (selected, active) => {
  const { host } = mountGallery({ filters: { ...filters, ...selected } });
  const trigger = host.querySelector('button[aria-label="Filter by author"]');
  expect(trigger?.classList.contains("active")).toBe(active);
});

it("names an agent-authored dashboard by its agent, and the reader's own as theirs", () => {
  const { host, set } = mountGallery();
  const name = () => host.querySelector(".dashboard-card__author-name")?.textContent;
  expect(name()).toBe("Molty");
  set({
    data: galleryData([{ ...dashboard, createdActor: { type: "human", id: "me", label: "Ada" } }]),
    gatewaySnapshot: { selfUser: { id: "me" } },
  });
  expect(name()).toBe("You");
});

it("shows a card without an address as text", () => {
  const { host } = mountGallery({ data: galleryData([{ ...dashboard, key: "global" }]) });
  expect(host.querySelector(".dashboard-card a")).toBeNull();
  expect(host.querySelector("div.dashboard-card__main")?.textContent).toContain("Deploy monitor");
});

it("says that a search has no match, and gives up the place to return to", () => {
  const onReturnComplete = vi.fn();
  const returnEntry = { key: dashboard.key, top: 0, focus: false };
  const { host } = mountGallery({
    filters: { ...filters, query: "nothing like it" },
    handlers: { onFilterChange: vi.fn(), onReturnComplete },
    returnEntry,
  });
  expect(host.querySelector("[data-dashboards-no-results]")?.textContent).toContain(
    "No dashboards match your search.",
  );
  expect(onReturnComplete).toHaveBeenCalledExactlyOnceWith(returnEntry, "unavailable");
});

it.each(["", "/openclaw"])("navigates dashboard links with base path %s", async (basePath) => {
  const bindReturn = vi.fn();
  let arrive = () => {};
  const onNavigate = vi.fn(() => new Promise<void>((resolve) => (arrive = resolve)));
  const onOpenEntry = vi.fn(() => bindReturn);
  const { host } = mountGallery({
    data: galleryData([dashboard], { basePath }),
    handlers: { onFilterChange: vi.fn(), onNavigate, onOpenEntry },
  });
  const link = host.querySelector<HTMLAnchorElement>("a.dashboard-card__main")!;
  const pathname = `${basePath}/dashboard/main/deploy-monitor-1234567890abcdef1234567890abcdef`;
  expect(link.getAttribute("href")).toBe(pathname);
  expect(link.getAttribute("aria-label")).toBe("Deploy monitor");
  let intercepted = false;
  host.addEventListener("click", (event) => {
    intercepted = event.defaultPrevented;
    event.preventDefault();
  });
  const click = (options: MouseEventInit = {}) =>
    new MouseEvent("click", { bubbles: true, cancelable: true, ...options });
  link.dispatchEvent(click());
  expect(intercepted).toBe(true);
  expect(onNavigate).toHaveBeenCalledExactlyOnceWith("dashboard", {
    pathname,
    search: "?__openclawSessionKey=agent%3Amain%3Adashboard%3A12345678-90ab-cdef-1234-567890abcdef",
  });
  expect(onOpenEntry).toHaveBeenCalledExactlyOnceWith(dashboard.key, link);
  // The history has the entry of the dashboard only when the router is there.
  await Promise.resolve();
  expect(bindReturn).not.toHaveBeenCalled();
  arrive();
  await settled(() => expect(bindReturn).toHaveBeenCalledOnce());

  link.dispatchEvent(click({ ctrlKey: true }));
  expect(intercepted).toBe(false);
  const handled = click();
  handled.preventDefault();
  link.dispatchEvent(handled);
  expect(onNavigate).toHaveBeenCalledOnce();
});
