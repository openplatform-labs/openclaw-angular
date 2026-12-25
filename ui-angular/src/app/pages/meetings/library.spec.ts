import { i18n } from "@ui/i18n/index.ts";
import { meetingEntry } from "@ui/test-helpers/transcripts.test-support.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import {
  count,
  expectRequest,
  meetingPage,
  meetingsRequest,
  mountMeetings,
} from "./testing/mount-meetings";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const boundaryQuery = `${"🌱".repeat(255)}春`;
const library = (...sessions: unknown[]) => meetingsRequest(() => ({ sessions, nextCursor: null }));

beforeEach(async () => {
  vi.useFakeTimers();
  await i18n.setLocale("en");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("lists the meetings by day, with what they are about", async () => {
  const request = library(
    {
      ...meetingEntry,
      stoppedAt: "2026-08-27T09:42:00.000Z",
      participants: ["Avery", "Blair", "Casey", "Drew", "Emery"],
      overview: "Reader layout discussed.",
    },
    { ...meetingEntry, selector: "live", title: undefined, providerName: "Voice", active: true },
    {
      ...meetingEntry,
      selector: "silent",
      utteranceCount: 0,
      startedAt: "2026-08-20T09:00:00.000Z",
    },
  );
  const view = await mountMeetings(request, "?query=design");
  expect(view.text("h1")).toBe("Meetings");
  expect(view.page.querySelectorAll(".meetings-day")).toHaveLength(2);
  const [design, live, silent] = view.rows();
  expect(design!.textContent).toContain("Design review");
  expect(design!.textContent).toMatch(/test-voice · .* · 42m/u);
  expect(design!.textContent).toContain("Avery, Blair, Casey +2");
  expect(design!.textContent).toContain("2 saved utterances");
  expect(design!.textContent).toContain("Reader layout discussed.");
  expect(design!.getAttribute("href")).toBe(
    "/meetings?query=design&selector=2026-08-27%2Fdesign-review",
  );
  expect(live!.querySelector(".meetings-row__title")?.textContent).toBe("Voice");
  expect(live!.querySelector(".meetings-live")?.textContent).toContain("In progress");
  expect(live!.textContent).toContain("Summary updates about every 5 minutes");
  expect(silent!.classList).toContain("meetings-row--silent");
  expect(silent!.textContent).toContain("No speech captured");
  expect(view.route()?.status()).toEqual({ kind: "ready" });
});

it("opens the capture settings, and leaves modified clicks to the browser", async () => {
  const view = await mountMeetings(library());
  const link = view.get('cds-button[href*="settings/communications"]');
  expect(link.getAttribute("href")).toBe(
    "/settings/communications?section=transcripts#settings-communications-meeting-capture",
  );
  expect(link).toHaveProperty("linkRole", "link");
  const click = (init?: MouseEventInit) => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
    link.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(click({ ctrlKey: true })).toBe(false);
  expect(view.navigate).not.toHaveBeenCalled();
  expect(click()).toBe(true);
  expect(view.navigate).toHaveBeenCalledWith("communications", {
    search: "?section=transcripts",
    hash: "#settings-communications-meeting-capture",
  });
});

it("shows that it loads while the page first connects", async () => {
  const view = await mountMeetings(library(), "", { phase: "connecting", client: null });
  expect(view.text('[role="status"]')).toBe("Loading meetings…");
});

it("says that nothing matches, or that there is nothing", async () => {
  const view = await mountMeetings(library());
  expect(view.get("[role=heading][aria-level='2']").textContent).toBe("No meetings yet.");
  expect(view.page.querySelector("nav")).toBeNull();
  await view.setSearch("?query=nothing");
  expect(view.text()).toContain("No meetings match your search.");
});

it("restores a saved query of any allowed length, and hides broader results from one that is too long", async () => {
  const request = library(meetingEntry);
  const view = await mountMeetings(request, `?query=${encodeURIComponent(boundaryQuery)}`);
  expect(view.rows()).toHaveLength(1);
  expectRequest(request, "transcripts.list", { query: boundaryQuery });
  const field = view.field("query");
  expect(field.value).toBe(boundaryQuery);

  await view.enter("query", `${boundaryQuery}秋`);
  await view.submit("query");
  const inner = field.shadowRoot!.querySelector("input")!;
  expect(inner.getAttribute("aria-invalid")).toBe("true");
  expect(view.text("#transcript-query-length-error")).toContain("256");
  expect(field.value).toBe(`${boundaryQuery}秋`);
  expect(view.rows()).toHaveLength(0);
  expect(new URLSearchParams(view.search()).get("query")).toBe(boundaryQuery);
  expect(request).toHaveBeenCalledTimes(1);
});

it("recovers from an address with a query that is too long without loading everything", async () => {
  const request = library();
  const query = "a".repeat(257);
  const view = await mountMeetings(request, `?query=${query}&providerId=manual`);
  expect(view.text('[role="alert"]')).toContain("256");
  expect(view.field("query").value).toBe(query);
  expect(request).not.toHaveBeenCalled();
  await view.enter("query", boundaryQuery);
  await view.submit("query");
  expect(new URLSearchParams(view.search()).get("query")).toBe(boundaryQuery);
  expectRequest(request, "transcripts.list", { query: boundaryQuery, providerId: "manual" });
  expect(view.page.querySelector('[role="alert"]')).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  await view.setSearch("");
  expectRequest(request, "transcripts.list", { query: undefined });
});

it("does not format unchanged rows again on a refresh, and shows changed ones", async () => {
  const date = vi.spyOn(Date.prototype, "toLocaleDateString");
  const time = vi.spyOn(Date.prototype, "toLocaleTimeString");
  const sessions = Array.from({ length: 3 }, (_, index) => ({
    ...meetingEntry,
    selector: `meeting-${index}`,
    title: `Meeting ${index}`,
  }));
  const request = meetingsRequest(() => ({
    sessions: structuredClone(sessions),
    nextCursor: null,
  }));
  const view = await mountMeetings(request);
  const [row] = view.rows();
  expect(view.rows()).toHaveLength(3);
  expect(date).toHaveBeenCalled();
  expect(time).toHaveBeenCalledTimes(3);
  date.mockClear();
  time.mockClear();

  await view.click("Refresh");
  expect(request).toHaveBeenCalledTimes(2);
  expect(view.rows()[0]).toBe(row);
  expect(date).not.toHaveBeenCalled();
  expect(time).not.toHaveBeenCalled();

  sessions[0] = {
    ...sessions[0]!,
    title: "Updated meeting",
    startedAt: "2026-08-28T10:00:00.000Z",
  };
  await view.click("Refresh");
  expect(view.text()).toContain("Updated meeting");
  expect(date).toHaveBeenCalled();
  expect(time).toHaveBeenCalledTimes(1);
  expect(view.get(".meetings-row time").getAttribute("datetime")).toBe("2026-08-28T10:00:00.000Z");
});

it("keeps what is typed into every filter while answers come, and clears also what was not applied", async () => {
  const pending = Promise.withResolvers<unknown>();
  const view = await mountMeetings(meetingsRequest(() => pending.promise));
  await view.click("Filters");
  const drafts = {
    query: "unsaved title",
    providerId: "caption",
    accountId: "work",
    agentId: "notes",
    startedAfter: "2026-08-01",
    startedBefore: "2026-09-01",
  };
  for (const [name, value] of Object.entries(drafts)) await view.enter(name, value);
  pending.resolve({ sessions: [meetingEntry], nextCursor: null });
  await view.settle();
  expect(view.text()).toContain("Design review");
  const values = () => Object.keys(drafts).map((name) => view.field(name).value);
  expect(values()).toEqual(Object.values(drafts));
  await view.click("Clear filters");
  expect(values()).toEqual(["", "", "", "", "", ""]);

  await view.setSearch("?query=from-history&accountId=other");
  expect(view.field("query").value).toBe("from-history");
  expect(view.field("accountId").value).toBe("other");
  expect(view.get(".transcripts-filters__trigger").classList).toContain("active");
  await view.click("Clear filters");
  expect(view.field("accountId").value).toBe("");
});

it("applies filters with a click or Enter, from the first page on", async () => {
  const request = meetingsRequest((method) =>
    method === "transcripts.list"
      ? { sessions: [meetingEntry], nextCursor: "next-page" }
      : meetingPage,
  );
  const view = await mountMeetings(request);
  await view.click("Filters");
  await view.settle(20);
  expect(document.activeElement).toBe(view.get("[role=dialog]"));
  await view.enter("query", "design");
  await view.enter("startedAfter", "2026-08-01");
  await view.enter("startedBefore", "2026-09-01");
  await view.click("Filter");
  expectRequest(request, "transcripts.list", {
    query: "design",
    limit: 50,
    startedAfter: "2026-08-01T00:00:00.000Z",
    startedBefore: "2026-09-01T00:00:00.000Z",
  });
  expect(view.page.querySelector("[role=dialog]:popover-open")).toBeNull();
  await view.click("Next page");
  expectRequest(request, "transcripts.list", { cursor: "next-page", query: "design" });
  expect(new URLSearchParams(view.search()).get("cursor")).toBe("next-page");
  await view.click("First page");
  expect(new URLSearchParams(view.search()).has("cursor")).toBe(false);
  await view.click("Next page");
  await view.enter("agentId", " notes ");
  await view.submit("agentId");
  expect(new URLSearchParams(view.search()).has("cursor")).toBe(false);
  expectRequest(request, "transcripts.list", { cursor: undefined, agentId: "notes" });
  await view.click("Next page");
  await view.click("Clear filters");
  expect(view.search()).toBe("");
});

it("goes back to the first page on a refresh", async () => {
  const request = library(meetingEntry);
  const view = await mountMeetings(request, "?cursor=later&query=design");
  await view.click("Refresh");
  expect(view.search()).toBe("?query=design");
  expect(count(request, "transcripts.list")).toBe(2);
});

it("turns the refresh button only for a read that somebody asked for", async () => {
  let pending: PromiseWithResolvers<unknown> | undefined;
  const list = { sessions: [meetingEntry], nextCursor: null };
  const view = await mountMeetings(meetingsRequest(() => pending?.promise ?? list));
  pending = Promise.withResolvers();
  await view.settle(3_000);
  expect(view.get(".transcripts-library").getAttribute("aria-busy")).toBe("true");
  expect(view.button("Refresh").getAttribute("aria-busy")).toBeNull();
  await view.click("Refresh");
  expect(view.button("Refresh").getAttribute("aria-busy")).toBe("true");
  expect(view.rows()).toHaveLength(1);
  pending.resolve(list);
  await view.settle();
  expect(view.button("Refresh").getAttribute("aria-busy")).toBeNull();
});

it("keeps the list while a later read fails, and gives the focus back after the message", async () => {
  let failing = false;
  const view = await mountMeetings(
    meetingsRequest(() => {
      if (failing) throw new Error("Archive unavailable");
      return { sessions: [meetingEntry], nextCursor: null };
    }),
  );
  failing = true;
  await view.settle(3_000);
  expect(view.text('[role="alert"]')).toContain("Couldn’t load transcripts. Try again.");
  expect(view.text('[role="alert"]')).toContain("Archive unavailable");
  expect(view.rows()).toHaveLength(1);
  failing = false;
  view.button("Retry").focus();
  await view.click("Retry");
  expect(view.page.querySelector('[role="alert"]')).toBeNull();
  expect(document.activeElement).toBe(view.get(".transcripts-library"));
});

it("does not say that there is nothing while an empty list could not be read again", async () => {
  let failing = false;
  const view = await mountMeetings(
    meetingsRequest(() => {
      if (failing) throw new Error("Archive unavailable");
      return { sessions: [], nextCursor: null };
    }),
  );
  expect(view.text()).toContain("No meetings yet.");
  failing = true;
  await view.click("Refresh");
  expect(view.text('[role="alert"]')).toContain("Archive unavailable");
  expect(view.text()).not.toContain("No meetings yet.");
  failing = false;
  await view.click("Retry");
  expect(view.text()).toContain("No meetings yet.");
});

describe("coming back to the library", () => {
  async function openFromLibrary(searchBottom: number) {
    const request = meetingsRequest((method) =>
      method === "transcripts.list"
        ? { sessions: [meetingEntry], nextCursor: "next" }
        : meetingPage,
    );
    const view = await mountMeetings(request);
    const box = (element: HTMLElement, top: number, height: number) =>
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 300, height));
    box(view.pane, 50, 600);
    box(view.field("query"), searchBottom - 40, 40);
    const row = view.rows()[0]!;
    box(row, 250, 80);
    const scrollBy = vi.fn();
    view.pane.scrollBy = scrollBy;
    await view.click(row);
    expect(document.activeElement).toBe(view.get(".transcripts-reader h1"));
    return { view, scrollBy, box };
  }

  it("finds the row where it was when the search field was out of sight", async () => {
    const { view, scrollBy, box } = await openFromLibrary(20);
    box(view.rows()[0]!, 700, 80);
    view.get(".transcripts-back").focus();
    await view.click(view.get(".transcripts-back"));
    await view.settle(20);
    expect(view.page.querySelector(".transcripts-reader")).toBeNull();
    expect(document.activeElement).toBe(view.rows()[0]);
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 450, behavior: "instant" });
  });

  it("starts at the search field otherwise", async () => {
    const { view, scrollBy } = await openFromLibrary(120);
    await view.click(view.get(".transcripts-back"));
    await view.settle(20);
    expect(document.activeElement).toBe(view.field("query"));
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("leaves the focus alone when the user went on", async () => {
    const { view, scrollBy } = await openFromLibrary(20);
    view.get(".transcripts-back").focus();
    view.get(".transcripts-back").click();
    await view.settle();
    view.button("Refresh").focus();
    await view.settle(20);
    expect(document.activeElement).toBe(view.button("Refresh"));
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
