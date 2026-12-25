import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createAgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import type { SessionListOptions, SessionListSnapshot } from "@ui/lib/sessions/index.ts";
import { createTestSessionCapability } from "@ui/lib/sessions/session-capability.test-support.ts";
import {
  createApplicationGateway,
  createNavigationPreferencesFixture,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { DashboardsPage } from "./dashboards.page";
import {
  cardTitles,
  galleryRow as row,
  listResult,
  settled,
  stubIntersections,
  type,
} from "./testing/gallery-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(async () => {
  const display = loadSettings().dashboardsDisplay;
  patchSettings({ dashboardsDisplay: undefined });
  onTestFinished(() => void patchSettings({ dashboardsDisplay: display }));
  await i18n.setLocale("en");
  stubIntersections();
});

function pageContext(
  gateway = createApplicationGateway().gateway,
  sessions: Partial<ApplicationContext["sessions"]> = createTestSessionCapability(gateway),
): ApplicationContext {
  const agents = createAgentCapability(gateway);
  const selection = createAgentSelectionCapability(gateway, agents);
  selection.set("main");
  selection.setScope(null);
  onTestFinished(() => selection.dispose());
  // SAFETY: the page reads nothing else of the context.
  return {
    basePath: "",
    gateway,
    agentSelection: selection,
    agents,
    agentIdentity: createAgentIdentityCapability(gateway),
    sessions,
    navigation: createNavigationPreferencesFixture(),
    navigateAndWait: vi.fn(async () => undefined),
  } as unknown as ApplicationContext;
}

/** The sessions of a list that is there from the beginning. */
function listed(...rows: GatewaySessionRow[]) {
  const refreshList = vi.fn(async () => undefined);
  const snapshot: SessionListSnapshot = {
    result: listResult(rows),
    agentId: null,
    loading: false,
    error: null,
  };
  return {
    refreshList,
    listSnapshot: () => snapshot,
    subscribeList: () => () => undefined,
  };
}

function mountDashboards(context: ApplicationContext) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: context.gateway },
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: CONTROL_UI_BASE_PATH, useValue: "" },
    ],
  });
  const fixture = TestBed.createComponent(DashboardsPage);
  fixture.componentRef.setInput("routeId", "dashboards");
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  onTestFinished(() => host.remove());
  TestBed.tick();
  return {
    host,
    fixture,
    status: () => ({
      busy: Boolean(host.querySelector('section[aria-busy="true"]')),
      error: host.querySelector('[role="alert"]')?.textContent ?? null,
      empty: Boolean(host.querySelector("[data-dashboards-empty]")),
    }),
  };
}

function press(element: Element | null | undefined): void {
  if (!(element instanceof HTMLElement)) {
    throw new Error("There is nothing to press");
  }
  element.click();
  TestBed.tick();
}

function clickRetry(host: HTMLElement): void {
  const retry = host.querySelector('[role="alert"] button');
  expect(retry?.textContent?.trim()).toBe("Retry");
  press(retry);
}

function openSearch(host: HTMLElement): HTMLInputElement {
  press(host.querySelector('button[aria-label="Search dashboards"]'));
  return host.querySelector<HTMLInputElement>('input[type="search"]')!;
}

function connect(readList: (params: Parameters<GatewayRequestHandler>[1]) => unknown) {
  const client = createTestGatewayClient(async (method, params) => {
    if (method === "sessions.subscribe") {
      return { subscribed: true };
    }
    if (method === "sessions.list") {
      return Reflect.get(Object(params ?? {}), "hasBoard") ? readList(params) : listResult([]);
    }
    throw new Error(`Unexpected Gateway method: ${method}`);
  });
  const source = createApplicationGateway();
  source.publish({ ...source.gateway.snapshot, client, phase: "connected" });
  return source;
}

it("keeps the gallery skeleton through a held first read and an error retry", async () => {
  let pending = Promise.withResolvers<SessionsListResult>();
  const source = connect(() => pending.promise);
  const { host, status } = mountDashboards(pageContext(source.gateway));
  onTestFinished(() => pending.resolve(listResult([])));
  await settled(() => expect(status()).toMatchObject({ busy: true }));
  pending.reject(new Error("Dashboard service unavailable"));
  await settled(() =>
    expect(status()).toMatchObject({
      error: expect.stringContaining("Dashboard service unavailable"),
      busy: false,
    }),
  );
  pending = Promise.withResolvers<SessionsListResult>();
  clickRetry(host);
  await settled(() => expect(status()).toMatchObject({ busy: true, error: null }));
  pending.resolve(listResult([]));
  await settled(() => expect(status()).toMatchObject({ empty: true, busy: false }));
});

it("preserves owner rows through agent-scope updates", async () => {
  const snapshot = (
    title: string | null,
    agentId: string | null = null,
    error: string | null = null,
  ): SessionListSnapshot => ({
    result: title === null ? null : listResult([row(`agent:${agentId ?? "main"}:current`, title)]),
    agentId,
    loading: false,
    error,
  });
  const listeners = new Map<string, () => void>();
  const snapshots = new Map([
    ["all", snapshot("Before")],
    ["writer", snapshot(null)],
  ]);
  const queryKey = (options: SessionListOptions) => options.agentId ?? "all";
  const refreshList = vi.fn(async () => undefined);
  const { gateway } = connect(() => {
    throw new Error("Unexpected list request");
  });
  const context = pageContext(gateway, {
    listSnapshot: (query) => snapshots.get(queryKey(query))!,
    subscribeList(query, listener) {
      const key = queryKey(query);
      listeners.set(key, () => listener(snapshots.get(key)!));
      return () => listeners.delete(key);
    },
    refreshList,
  });
  const { host, status, fixture } = mountDashboards(context);
  const retired = listeners.get("all")!;

  context.agentSelection.setScope("writer");
  TestBed.tick();
  expect(listeners.has("writer")).toBe(true);
  expect(cardTitles(host)).toEqual(["Before"]);

  const publishWriter = (title: string | null, error: string | null = null) => {
    snapshots.set("writer", snapshot(title, "writer", error));
    listeners.get("writer")?.();
    TestBed.tick();
  };
  publishWriter(null, "Writer initial load failed");
  expect(status()).toMatchObject({
    error: expect.stringContaining("Writer initial load failed"),
    busy: false,
  });
  publishWriter("Writer dashboard");
  expect(cardTitles(host)).toEqual(["Writer dashboard"]);
  snapshots.set("all", snapshot("Retired", null, "Retired scope refresh failed"));
  retired();
  TestBed.tick();
  expect(host.textContent).not.toContain("Retired");

  publishWriter("Writer dashboard", "Writer refresh failed");
  expect(cardTitles(host)).toEqual(["Writer dashboard"]);
  expect(status().error).toContain("Writer refresh failed");
  expect(status().error).toContain("Showing last known data");
  clickRetry(host);
  expect(refreshList).toHaveBeenLastCalledWith(
    expect.objectContaining({ agentId: "writer", hasBoard: true, force: true }),
  );
  publishWriter("Recovered dashboard");
  expect(cardTitles(host)).toEqual(["Recovered dashboard"]);
  expect(status().error).toBeNull();

  fixture.destroy();
  expect(listeners.size).toBe(0);
});

it.each([false, true])("keeps pages across row events; retires late pages: %s", async (late) => {
  const firstRow = row("agent:main:new", "New", { sessionId: "new", hasBoard: true });
  const secondRow = row("agent:main:old", "Old", { sessionId: "old", hasBoard: true });
  const page = (rows: GatewaySessionRow[], offset: number, hasMore: boolean) => ({
    ...listResult(rows),
    totalCount: 2,
    offset,
    limitApplied: 1,
    hasMore,
    nextOffset: hasMore ? 1 : null,
  });
  const pendingPage = Promise.withResolvers<SessionsListResult>();
  const requests: unknown[] = [];
  const source = connect((params) => {
    requests.push(params);
    return Reflect.get(Object(params ?? {}), "offset")
      ? late
        ? pendingPage.promise
        : page([secondRow], 1, false)
      : page([firstRow], 0, true);
  });
  const { host } = mountDashboards(pageContext(source.gateway));
  onTestFinished(() => pendingPage.resolve(page([secondRow], 1, false)));
  await settled(() => expect(requests).toHaveLength(2));
  if (late) {
    source.publish({ ...source.gateway.snapshot, phase: "reconnecting", client: null });
    pendingPage.resolve(page([secondRow], 1, false));
    await Promise.resolve();
    TestBed.tick();
    expect(cardTitles(host)).toEqual(["New"]);
    return;
  }
  await settled(() => expect(cardTitles(host)).toHaveLength(2));
  source.publishEvent({
    type: "event",
    event: "sessions.changed",
    payload: {
      reason: "patch",
      sessionKey: firstRow.key,
      ancestorSessions: [],
      session: { ...firstRow, displayName: "Updated", updatedAt: 2 },
    },
  });
  await settled(() => expect(cardTitles(host)).toEqual(["Updated", "Old"]));
  expect(requests).toHaveLength(2);
  type(openSearch(host), "old");
  expect(cardTitles(host)).toEqual(["Old"]);
});

it("matches all sigma forms in the gallery and its author picker", async () => {
  const rows = Array.from({ length: 9 }, (_, index) =>
    row(`agent:main:dashboard:board-${index}`, `Board ${index}`, {
      createdActor: {
        type: "human",
        id: `user-${index}`,
        label: index === 0 ? "ΝΙΚΟΣ" : `User ${index}`,
      },
    }),
  );
  const { host } = mountDashboards(pageContext(undefined, listed(...rows)));
  const search = openSearch(host);
  for (const query of ["Σ", "σ", "ς"]) {
    type(search, query);
    expect(cardTitles(host)).toEqual(["Board 0"]);
  }
  type(search, "");
  press(host.querySelector('button[aria-label="Filter by author"]'));
  const picker = await vi.waitFor(() => {
    const field = document.querySelector<HTMLInputElement>(".dashboards-authors__search input");
    expect(field).not.toBeNull();
    return field!;
  });
  for (const query of ["Σ", "σ", "ς"]) {
    type(picker, query);
    const choices = document.querySelectorAll(".dashboards-authors__row");
    expect(choices).toHaveLength(1);
    expect(choices[0]?.textContent).toContain("ΝΙΚΟΣ");
  }
  type(picker, "zzz");
  expect(document.querySelector(".dashboards-authors__none")?.textContent?.trim()).toBe(
    "No authors match “zzz”",
  );
});

it("clears and closes the search with Escape, and gives the focus to its button", async () => {
  const { host } = mountDashboards(
    pageContext(undefined, listed(row("agent:main:a", "Alpha"), row("agent:main:b", "Beta"))),
  );
  const search = openSearch(host);
  expect(document.activeElement).toBe(search);
  type(search, "beta");
  expect(cardTitles(host)).toEqual(["Beta"]);
  search.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  TestBed.tick();
  expect(cardTitles(host)).toEqual(["Alpha", "Beta"]);
  expect(host.querySelector('input[type="search"]')).toBeNull();
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Search dashboards");
});

it("filters dashboard cards, sorts them by title, and groups them by last update", async () => {
  const today = new Date(2025, 1, 8).getTime();
  vi.spyOn(Date, "now").mockReturnValue(today);
  onTestFinished(() => void vi.restoreAllMocks());
  const authored = (key: string, name: string, updatedAt: number, label: string) =>
    row(`agent:main:dashboard:${key}`, name, {
      updatedAt,
      createdActor: { type: "human", id: label.toLowerCase(), label },
    });
  const { host } = mountDashboards(
    pageContext(
      undefined,
      listed(
        authored("zulu", "Zulu monitor", today, "Peter"),
        authored("alpha", "Alpha signals", 10, "Mira"),
      ),
    ),
  );
  expect(cardTitles(host)).toEqual(["Zulu monitor", "Alpha signals"]);
  expect(host.querySelector(".dashboard-preview")?.hasAttribute("inert")).toBe(true);

  const search = openSearch(host);
  type(search, "signals");
  expect(cardTitles(host)).toEqual(["Alpha signals"]);
  type(search, "");

  press(host.querySelector('button[aria-label="Filter by author"]'));
  const box = await vi.waitFor(() => {
    const mira = [...document.querySelectorAll(".dashboards-authors__row")].find((entry) =>
      entry.textContent?.includes("Mira"),
    );
    const input = mira?.querySelector("cds-checkbox")?.shadowRoot?.querySelector("input");
    expect(input).toBeTruthy();
    return input!;
  });
  press(box);
  expect(cardTitles(host)).toEqual(["Alpha signals"]);
  expect(host.querySelector(".dashboards-chip")?.textContent).toContain("Author is");
  expect(host.querySelector(".dashboard-card__author")?.textContent).toContain("Mira");
  press(host.querySelector('button[aria-label="Remove author filter"]'));
  expect(cardTitles(host)).toHaveLength(2);

  press(host.querySelector('button[aria-label="Display"]'));
  const [ordering, grouping] = await vi.waitFor(() => {
    const selects = document.querySelectorAll("#dashboards-display cds-select");
    expect(selects).toHaveLength(2);
    return selects;
  });
  const choose = (select: Element | undefined, value: string) => {
    select?.dispatchEvent(new CustomEvent("cds-select-selected", { detail: { value } }));
    TestBed.tick();
  };
  choose(ordering, "Title A–Z");
  expect(cardTitles(host)).toEqual(["Alpha signals", "Zulu monitor"]);
  choose(grouping, "Last updated");
  expect(
    Array.from(host.querySelectorAll(".dashboards-group"), (section) => [
      section.querySelector("h3")?.textContent?.trim(),
      cardTitles(section),
    ]),
  ).toEqual([
    ["Today", ["Zulu monitor"]],
    ["Earlier", ["Alpha signals"]],
  ]);
  expect(loadSettings().dashboardsDisplay).toEqual({
    view: "grid",
    sort: "title",
    group: "updated",
  });
});

it("pins a dashboard to the sidebar rail from its card menu and unpins it again", async () => {
  const key = "agent:main:dashboard:release";
  const context = pageContext(undefined, listed(row(key, "Release health")));
  context.navigation.update({ sidebarEntries: ["route:usage"] });
  const { host } = mountDashboards(context);
  const choose = async (label: string) => {
    press(
      host.querySelector(
        `[data-dashboard-session="${key}"] button[aria-label="Dashboard actions"]`,
      ),
    );
    const item = await vi.waitFor(() => {
      const found = [...document.querySelectorAll('[role="menuitem"]')].find(
        (entry) => entry.getAttribute("aria-label") === label,
      );
      expect(found).toBeTruthy();
      return found;
    });
    press(item);
  };
  await choose("Pin to the sidebar");
  expect(context.navigation.snapshot.sidebarEntries).toEqual([
    "route:usage",
    `session-rail:${key}`,
  ]);
  await choose("Unpin from the sidebar");
  expect(context.navigation.snapshot.sidebarEntries).toEqual(["route:usage"]);
});
