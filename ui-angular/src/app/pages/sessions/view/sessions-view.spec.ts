import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { SESSION_DRAG_MIME } from "@ui/lib/sessions/drag.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { SessionsPageStore } from "../state";
import {
  configureSessionsPage,
  createSessionsFixture,
  type Handler,
  sessionRow,
  sessionsResult,
  useSessionsTestEnvironment,
} from "../state/testing/sessions-fixture";
import { SessionsView } from "./sessions-view";

prepareJsdomForCarbon();
useSessionsTestEnvironment();

@Component({
  imports: [SessionsView],
  providers: [SessionsPageStore],
  template: `<openclaw-sessions-page />`,
})
class Host {}

let narrow = false;
beforeEach(() => {
  narrow = false;
  prepareJsdomForPopovers();
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: narrow && media.includes("max-width: 640px"),
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});

// Before the environment takes the popover API away again.
afterEach(() => void TestBed.resetTestingModule());

async function open(rows: GatewaySessionRow[], handlers: Record<string, Handler> = {}) {
  const page = createSessionsFixture({
    "sessions.list": () => sessionsResult(rows),
    ...handlers,
  });
  configureSessionsPage(page, [
    provideRouter([]),
    { provide: APPLICATION_CONTEXT, useValue: page.context },
  ]);
  const fixture: ComponentFixture<Host> = TestBed.createComponent(Host);
  onTestFinished(() => {
    fixture.destroy();
    page.sessions.dispose();
  });
  document.body.append(fixture.nativeElement);
  const store = fixture.debugElement.children[0]!.injector.get(SessionsPageStore);
  await vi.waitFor(() => {
    if (!store.result() || store.refreshing()) throw new Error("The list is still loading");
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const all = <T extends HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const get = <T extends HTMLElement>(selector: string) => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing ${selector}`);
    return element;
  };
  return {
    ...page,
    fixture,
    store,
    root,
    all,
    get,
    texts: (selector: string) => all(selector).map((element) => element.textContent.trim()),
    settle: () => fixture.whenStable(),
  };
}

const press = (target: EventTarget, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    composed: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
};

function drag(target: HTMLElement, type: string, data: Record<string, string>) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    dataTransfer: { types: Object.keys(data), getData: (name: string) => data[name] ?? "" },
  });
  target.dispatchEvent(event);
  return event;
}

describe("rows", () => {
  it("shows the title, the facts, one state and the person or the agent", async () => {
    const page = await open([
      sessionRow("notes", {
        label: "Research notes",
        category: "Research",
        status: "running",
        hasActiveRun: true,
        updatedAt: 3,
      }),
      sessionRow("failed", { label: "Failed run", status: "failed", updatedAt: 2 }),
      sessionRow("ada", {
        label: "Ada's session",
        createdActor: { type: "human", id: "profile-ada", label: "Ada Lovelace" },
        updatedAt: 1,
      }),
    ]);
    expect(page.texts(".session-row__title")).toEqual([
      "Research notes",
      "Failed run",
      "Ada's session",
    ]);
    expect(page.texts(".session-row__fact")).toEqual(["Research"]);
    expect(page.all("app-session-state-slot").map(({ dataset }) => dataset["state"])).toEqual([
      "running",
      "failed",
      "idle",
    ]);
    const [notes, , ada] = page.all(".session-row");
    expect(notes!.querySelector(".session-owner-chip")).toBeNull();
    expect(notes!.querySelector(".session-row__main")!.getAttribute("aria-describedby")).toBe(
      notes!.querySelector(".session-row__facts")!.id,
    );
    expect(ada!.querySelector(".session-owner-chip")!.getAttribute("aria-label")).toBe(
      "Created by Ada Lovelace",
    );
  });

  it("opens the session from the whole row, and leaves other clicks to the browser", async () => {
    const page = await open([sessionRow("one", { label: "One" })]);
    const link = page.get<HTMLAnchorElement>(".session-row__main");
    expect(link.getAttribute("href")).toMatch(/^\/chat\//u);
    // The browser would open a tab. jsdom only says that it cannot.
    page.root.addEventListener("click", (event) => event.preventDefault(), { once: true });
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true }));
    expect(page.navigate).not.toHaveBeenCalled();
    link.click();
    expect(page.navigate).toHaveBeenCalledWith("chat", expect.anything());
  });

  it("opens the menu from the button, the context menu and the keyboard", async () => {
    const page = await open([sessionRow("one", { label: "Launch notes" })]);
    const openMenu = vi.spyOn(page.store, "openMenu").mockImplementation(() => undefined);
    const button = page.get('button[aria-label="Open session menu: Launch notes"]');
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    button.click();
    expect(openMenu.mock.lastCall?.[2]).toBe(button);
    const contextMenu = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 123,
      clientY: 45,
    });
    page.get(".session-row").dispatchEvent(contextMenu);
    expect(openMenu.mock.lastCall?.slice(1)).toEqual([{ x: 123, y: 45 }, null]);
    expect(contextMenu.defaultPrevented).toBe(true);
    const key = press(page.get(".session-row__main"), "F10", { shiftKey: true });
    expect(openMenu.mock.lastCall?.[2]).toBe(button);
    expect(key.defaultPrevented).toBe(true);
  });

  it("archives one row, and says why not without permission", async () => {
    const page = await open([sessionRow("one", { label: "One" })]);
    const archive = vi.spyOn(page.store, "archiveSession").mockResolvedValue();
    page.get('button[aria-label="Archive: One"]').click();
    expect(archive).toHaveBeenCalledOnce();
    page.allow({ scopes: ["operator.read"] });
    await page.settle();
    const button = page.get<HTMLButtonElement>('button[aria-label="Archive: One"]');
    expect(button.disabled).toBe(true);
    expect(button.title).toBe(page.store.archiveDisabledReason());
  });

  it("folds subagents under their session", async () => {
    const page = await open([
      sessionRow("main", { label: "Inventory", updatedAt: 30 }),
      sessionRow("subagent:one", {
        label: "Scan routes",
        spawnedBy: "agent:main:main",
        model: "gpt-5.5",
        updatedAt: 20,
      }),
      sessionRow("subagent:two", {
        label: "Check contrast",
        parentSessionKey: "agent:main:subagent:one",
        status: "failed",
        updatedAt: 10,
      }),
    ]);
    expect(page.texts(".session-row__title")).toEqual(["Inventory"]);
    const toggle = page.get(".session-subagents-toggle");
    expect(toggle.textContent.trim()).toBe("2 subagents");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    await page.settle();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(page.texts(".session-subagent .session-row__title")).toEqual([
      "Scan routes",
      "Check contrast",
    ]);
    expect(page.texts(".session-subagent .session-row__fact")).toEqual(["gpt-5.5"]);
  });
});

describe("groups", () => {
  const research = sessionRow("in", { label: "In", category: "Research", updatedAt: 2 });
  const loose = sessionRow("out", { label: "Out", updatedAt: 1 });
  const key = { [SESSION_DRAG_MIME]: loose.key };

  async function openGrouped() {
    const page = await open([research, loose], {
      "sessions.groups.list": () => ({ groups: [{ name: "Research" }] }),
    });
    page.store.setGroupBy("category");
    await page.settle();
    const assign = vi.spyOn(page.store, "assignCategory").mockResolvedValue();
    return { ...page, assign };
  }

  it("moves a session that is dropped on a group or on a row of it, once", async () => {
    const page = await openGrouped();
    expect(page.texts(".session-list__heading")).toEqual(["Research", "Ungrouped"]);
    const [group, ungrouped] = page.all(".session-list__group");
    expect(drag(group!, "dragover", { "text/plain": "x" }).defaultPrevented).toBe(false);
    drag(group!, "drop", { "text/plain": "x" });
    expect(page.assign).not.toHaveBeenCalled();

    expect(drag(group!, "dragover", key).defaultPrevented).toBe(true);
    await page.settle();
    expect(group!.classList).toContain("session-drop-target--active");
    drag(group!, "drop", key);
    await page.settle();
    expect(group!.classList).not.toContain("session-drop-target--active");
    expect(page.assign.mock.calls).toEqual([[loose.key, "Research"]]);

    const row = group!.querySelector<HTMLElement>(".session-row")!;
    drag(row, "dragover", key);
    drag(row, "drop", key);
    expect(page.assign).toHaveBeenCalledTimes(2);
    await page.settle();
    expect(page.all(".session-drop-target--active")).toEqual([]);

    drag(ungrouped!, "drop", { [SESSION_DRAG_MIME]: research.key });
    expect(page.assign).toHaveBeenLastCalledWith(research.key, null);
  });

  it("takes no drop without write access", async () => {
    const page = await openGrouped();
    page.allow({ scopes: ["operator.read"] });
    await page.settle();
    const [group] = page.all(".session-list__group");
    expect(drag(group!, "dragover", key).defaultPrevented).toBe(false);
    drag(group!, "drop", key);
    expect(page.assign).not.toHaveBeenCalled();
  });

  it("collapses the pinned sessions", async () => {
    const page = await open([research, loose]);
    page.context.navigation.update({ sidebarEntries: [`session:${loose.key}`] });
    await page.settle();
    const pinned = page.get(".session-list__disclosure");
    expect(pinned.textContent.trim()).toBe("Pinned");
    pinned.click();
    await page.settle();
    expect(page.get(".session-list__disclosure").getAttribute("aria-expanded")).toBe("false");
    expect(page.texts(".session-row__title")).toEqual(["In"]);
  });
});

describe("selection", () => {
  it("selects on the row, acts on the selection and ends with Escape", async () => {
    const page = await open([
      sessionRow("one", { label: "One", updatedAt: 2 }),
      sessionRow("two", { label: "Two", updatedAt: 1 }),
    ]);
    expect(page.all("app-checkbox")).toHaveLength(0);
    page.get(".sessions-select").click();
    await page.settle();
    expect(page.all(".session-row app-checkbox")).toHaveLength(2);
    expect(page.all(".session-row__agent, .session-row__actions")).toHaveLength(0);
    expect(page.all(".sessions-search")).toHaveLength(0);

    const [first, second] = page.all(".session-row__main");
    expect(first!.getAttribute("role")).toBe("button");
    expect(first!.hasAttribute("href")).toBe(false);
    first!.click();
    press(second!, " ");
    await page.settle();
    expect(page.texts(".sessions-selection__count")).toEqual(["2 selected"]);
    expect(first!.getAttribute("aria-pressed")).toBe("true");
    expect(page.all(".session-row--join-bottom")).toHaveLength(1);
    expect(page.navigate).not.toHaveBeenCalled();
    page.get(".sessions-selection__all").click();
    await page.settle();
    expect(page.texts(".sessions-selection__count")).toEqual(["0 selected"]);
    page.get(".sessions-selection__all").click();
    await page.settle();
    expect(page.store.selectedKeys().size).toBe(2);

    const remove = vi.spyOn(page.store, "deleteSelected").mockResolvedValue();
    page.get(".sessions-selection__delete").click();
    expect(remove).toHaveBeenCalledOnce();

    expect(press(document, "Escape").defaultPrevented).toBe(true);
    await page.settle();
    expect(page.all(".sessions-selection__count")).toHaveLength(0);
    expect(page.store.selectedKeys().size).toBe(0);
    expect(press(document, "Escape").defaultPrevented).toBe(false);
  });

  it("keeps the focus when the toolbar changes, but not away from a row", async () => {
    const page = await open([sessionRow("one", { label: "One" })]);
    const select = page.get(".sessions-select");
    select.focus();
    select.click();
    await page.settle();
    expect(document.activeElement).toBe(page.get(".sessions-selection__exit"));
    page.get(".sessions-selection__exit").click();
    await page.settle();
    expect(document.activeElement).toBe(page.get(".sessions-select"));

    page.get(".sessions-select").click();
    await page.settle();
    page.get(".session-row__main").focus();
    press(document, "Escape");
    await page.settle();
    expect(document.activeElement).toBe(page.get(".session-row__main"));
  });

  it("explains why the selection cannot be deleted", async () => {
    const page = await open([sessionRow("one", { label: "One" })]);
    page.allow({ scopes: ["operator.read"] });
    page.get(".sessions-select").click();
    await page.settle();
    page.get(".session-row__main").click();
    await page.settle();
    const button = page.get(".sessions-selection__delete");
    expect(button.title).toBe(page.store.deleteSelectedDisabledReason());
    const remove = vi.spyOn(page.store, "deleteSelected").mockResolvedValue();
    button.click();
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("toolbar", () => {
  it("narrows by state, and says what is missing when nothing matches", async () => {
    const page = await open([]);
    expect(page.texts(".sessions-empty__message")).toEqual(["No active sessions."]);
    const [active, archived] = page.all(".sessions-state button");
    expect(active!.getAttribute("aria-pressed")).toBe("true");
    archived!.click();
    await vi.waitFor(() => {
      expect(page.store.statusFilter()).toBe("archived");
      expect(page.store.emptyMessage()).not.toBeNull();
    });
    await page.settle();
    expect(page.texts(".sessions-empty__message")).toEqual(["No archived sessions."]);
    page.store.updateFilters({ groupFilter: "Research", ownerFilter: "profile-ada" });
    await vi.waitFor(() => expect(page.store.emptyMessage()).toContain("filters"));
    await page.settle();
    const trigger = page.get("#sessions-filter-popover-trigger");
    expect(trigger.getAttribute("aria-label")).toBe("Filters, 2 active");
    expect(page.texts(".sessions-filter-popover__count")).toEqual(["2"]);
    page.get(".sessions-empty cds-button").click();
    await vi.waitFor(() => expect(page.store.activeFilterCount()).toBe(0));
  });

  it("offers group, person, device, grouping and order in the popover", async () => {
    const page = await open([sessionRow("one")], {
      "node.list": () => ({ nodes: [] }),
      "sessions.groups.list": () => ({ groups: [{ name: "Research" }, { name: "Release" }] }),
    });
    const loadDevices = vi.spyOn(page.store, "loadDevices");
    page.get("#sessions-filter-popover-trigger").click();
    await page.settle();
    await vi.waitFor(() => expect(loadDevices).toHaveBeenCalled());
    const options = (id: string) => page.texts(`#sessions-filter-${id} cds-select-item`);
    expect(options("device")).toEqual(["All devices", "Gateway", "No device"]);
    expect(options("sort")).toEqual(["Updated", "Session"]);
    expect(options("group-by")).toContain("Date");
    const update = vi.spyOn(page.store, "updateFilters");
    const device = page.get("#sessions-filter-device cds-select");
    device.dispatchEvent(new CustomEvent("cds-select-selected", { detail: { value: "Gateway" } }));
    expect(update).toHaveBeenCalledWith({ deviceFilter: "gateway" });
    const direction = page.get(".direction");
    expect(direction.getAttribute("aria-pressed")).toBe("false");
    direction.click();
    await page.settle();
    expect(page.store.sortDir()).toBe("asc");
    expect(direction.getAttribute("aria-pressed")).toBe("true");
  });

  it("has a sheet with the filters on a phone", async () => {
    narrow = true;
    const page = await open([sessionRow("one")], { "node.list": () => ({ nodes: [] }) });
    const trigger = page.get("#sessions-filter-popover-trigger");
    expect(trigger.textContent.trim()).toBe("");
    expect(trigger.getAttribute("aria-label")).toBe("Filters");
    expect(page.all("app-session-filter-fields")).toHaveLength(0);
    trigger.click();
    await page.settle();
    expect(page.get("app-phone-sheet #sessions-filter-sort")).toBeTruthy();
    const sort = page.get("#sessions-filter-sort cds-select");
    sort.dispatchEvent(new CustomEvent("cds-select-selected", { detail: { value: "Session" } }));
    expect(page.store.sortColumn()).toBe("key");
  });

  it("changes to another page of the hub", async () => {
    const page = await open([]);
    expect(page.texts("cds-tab")).toEqual(["Sessions", "Projects", "Worktrees"]);
    expect(page.get("#sessions-hub-panel").getAttribute("aria-labelledby")).toBe(
      page.all("cds-tab")[0]!.id,
    );
    press(page.all("cds-tab")[2]!, "Enter");
    expect(page.navigate).toHaveBeenCalledWith("worktrees");
  });
});

describe("transcript search", () => {
  const hit = (sessionKey: string, extra: object = {}) => ({
    sessionKey,
    sessionId: "s",
    messageId: "m",
    role: "user",
    timestamp: Date.now() - 60_000,
    snippet: "exact phrase",
    ...extra,
  });

  async function openSearch(answer: Handler) {
    const page = await open([sessionRow("one")], { "sessions.search": answer });
    const trigger = page.get<HTMLButtonElement>(".sessions-transcript-search__trigger");
    trigger.click();
    await page.settle();
    const field = page.get<HTMLElement & { updateComplete: Promise<unknown> }>(
      "#sessions-transcript-search-input cds-search",
    );
    await field.updateComplete;
    return { ...page, trigger, field };
  }

  it("opens the field, searches with Enter and closes with Escape", async () => {
    const page = await openSearch(() => ({
      results: [hit("agent:main:a"), hit("agent:main:b", { role: "assistant" })],
      sessions: [
        { ...sessionRow("a"), label: "Same" },
        { ...sessionRow("b"), label: "Same" },
      ],
      truncated: true,
      archivedTranscriptsExcluded: 2,
    }));
    expect(page.trigger.getAttribute("aria-expanded")).toBe("true");
    page.store.setTranscriptSearchQuery("  exact phrase  ");
    await page.settle();
    expect(page.calls("sessions.search")).toEqual([]);
    press(page.field, "Enter");
    await vi.waitFor(() => expect(page.store.transcriptSearch().status).toBe("ready"));
    await page.settle();
    expect(page.calls("sessions.search")).toEqual([
      expect.objectContaining({ query: "exact phrase" }),
    ]);
    const results = page.get("app-transcript-search-results");
    expect(results.textContent).toContain("2 archived");
    // The same title twice, so the key tells them apart.
    expect(page.texts("app-transcript-search-results .key")).toEqual([
      "agent:main:a",
      "agent:main:b",
    ]);
    const [first] = page.all<HTMLAnchorElement>(".sessions-transcript-search__result");
    expect(first!.getAttribute("href")).toContain("message=m");
    first!.click();
    expect(page.navigate).toHaveBeenCalledWith(
      "chat",
      expect.objectContaining({ search: expect.stringContaining("transcript=s") }),
    );

    const composing = press(page.field, "Escape", { isComposing: true });
    expect(composing.defaultPrevented).toBe(false);
    press(page.field, "Escape", { ctrlKey: true });
    await page.settle();
    expect(page.all("#sessions-transcript-search-input")).toHaveLength(1);
    page.store.setTranscriptSearchQuery("  exact phrase  ");
    await page.settle();
    expect(press(page.field, "Escape").defaultPrevented).toBe(true);
    await page.settle();
    expect(page.all("#sessions-transcript-search-input")).toHaveLength(0);
    expect(document.activeElement).toBe(page.trigger);
    expect(page.store.transcriptSearchQuery()).toBe("  exact phrase  ");
  });

  it("does not send a query that is too long, and keeps it", async () => {
    const page = await openSearch(() => ({ results: [], sessions: [] }));
    page.store.setTranscriptSearchQuery("x".repeat(4097));
    await page.settle();
    expect(page.texts(".length")).toEqual(["4097 / 4096"]);
    press(page.field, "Enter");
    await page.settle();
    expect(page.calls("sessions.search")).toEqual([]);
    page.store.setTranscriptSearchQuery("x".repeat(4096));
    await page.settle();
    expect(page.all(".length")).toHaveLength(0);
  });

  it("offers a failed search again and tells an empty one of recent messages", async () => {
    let answers = 0;
    const page = await openSearch(() => {
      answers += 1;
      if (answers === 1) throw new Error("index is locked");
      return { results: [], sessions: [], truncated: true };
    });
    page.store.setTranscriptSearchQuery("x");
    await page.settle();
    page.trigger.click();
    await vi.waitFor(() => expect(page.store.transcriptSearch().status).toBe("failed"));
    await page.settle();
    expect(page.get("app-transcript-search-results").textContent).toContain("index is locked");
    page.get("app-transcript-search-results cds-button").click();
    await vi.waitFor(() => expect(page.store.transcriptSearch().status).toBe("ready"));
    await page.settle();
    expect(page.texts("app-transcript-search-results .empty")).toHaveLength(1);
  });

  it("is off while the gateway is away", async () => {
    const page = await open([sessionRow("one")]);
    page.emit({ phase: "reconnecting" });
    await page.settle();
    const trigger = page.get<HTMLButtonElement>(".sessions-transcript-search__trigger");
    expect(trigger.disabled).toBe(true);
    expect(trigger.getAttribute("aria-label")).toBe("Reconnect to search messages.");
  });
});
