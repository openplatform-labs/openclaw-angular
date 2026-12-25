import type { TranscriptsGetResult } from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway.ts";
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

const SPEECH = "Keep the reader quiet and readable.";
const stoppedPage = {
  ...meetingPage,
  session: { ...meetingEntry, stoppedAt: meetingEntry.updatedAt, utteranceCount: 251 },
};
const noMeetings = { sessions: [], nextCursor: null };

function oversizedSpeech() {
  return new GatewayRequestError({
    code: "INVALID_REQUEST",
    message: "Page too large",
    details: { type: "transcript_result_too_large" },
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  await i18n.setLocale("en");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shows where a meeting comes from, and when each thing was said", async () => {
  const request = meetingsRequest((method) =>
    method === "transcripts.list" ? { sessions: [meetingEntry], nextCursor: null } : meetingPage,
  );
  const view = await mountMeetings(request);
  await view.click(view.rows()[0]!);
  expect(view.rows()[0]!.getAttribute("aria-current")).toBe("page");
  expect(view.selectedTab()).toBe("transcript-reader-tab-summary");
  expect(view.text()).toContain("Reader layout discussed.");
  await view.selectTab("text");
  expect(view.speech()).toEqual([SPEECH]);
  expectRequest(request, "transcripts.get", { selector: meetingEntry.selector, limit: 50 });
  expect(view.text(".transcripts-source-details")).toContain("test-voice · team · guild · room");
  expect(view.text(".transcripts-source-details")).toContain("No active capture subscription");
  expect(view.text(".transcripts-source-details")).toContain("Last source utterance:");
  const time = view.get(".transcripts-utterances time");
  expect(time.getAttribute("datetime")).toBe(meetingEntry.startedAt);
  expect(time.getAttribute("aria-label")).toContain("Source time:");
  expect(time.title).toBe(time.getAttribute("aria-label"));
  expect(time.textContent).not.toContain("2026");
});

it("opens the summary first, and follows an open transcript until the meeting is over", async () => {
  let detail: TranscriptsGetResult = {
    ...meetingPage,
    session: { ...meetingEntry, active: true, hasSummary: false, utteranceCount: 0 },
    summary: undefined,
    utterances: [],
  };
  let held: PromiseWithResolvers<void> | undefined;
  const request = meetingsRequest(async (method) => {
    await held?.promise;
    return method === "transcripts.list"
      ? { sessions: [detail.session], nextCursor: null }
      : detail;
  });
  const view = await mountMeetings(request, "?selector=meeting");
  expect(view.selectedTab()).toBe("transcript-reader-tab-summary");
  await view.selectTab("text");
  expect(view.selectedTab()).toBe("transcript-reader-tab-text");
  expect(view.text(".transcripts-reader")).toContain("Waiting for speech");
  const filter = await view.enter("query", "unsubmitted filter");
  const [row] = view.rows();

  held = Promise.withResolvers();
  await view.settle(3_000);
  expect(view.rows()[0]).toBe(row);
  expect(view.page.querySelector(".meetings-loading")).toBeNull();
  expect(view.text(".transcripts-reader")).toContain("Waiting for speech");
  const requests = vi.mocked(request).mock.calls.length;
  await view.settle(6_000);
  expect(request).toHaveBeenCalledTimes(requests);
  held.resolve();
  held = undefined;
  await view.settle();

  detail = {
    ...detail,
    session: { ...detail.session, utteranceCount: 1 },
    utterances: meetingPage.utterances,
  };
  await view.settle(3_000);
  expect(view.speech()).toEqual([SPEECH]);
  expect(filter.value).toBe("unsubmitted filter");
  expect(view.text(".transcripts-reader__header")).toContain("1 saved utterances");
  expect(view.text('[role="timer"]')).not.toBe("");
  detail = { ...detail, session: { ...detail.session, active: false } };
  await view.settle(3_000);
  expect(view.selectedTab()).toBe("transcript-reader-tab-text");
  expect(view.page.querySelector('[role="timer"]')).toBeNull();
  await view.selectTab("summary");
  detail = { ...detail, summary: meetingPage.summary };
  await view.settle(3_000);
  expect(view.text(".transcripts-summary")).toContain("Reader layout discussed.");
});

describe("pages of speech", () => {
  it("widens only the pages inside, and keeps every row when the last page cannot be read again", async () => {
    const utterances = Array.from({ length: 151 }, (_, sequence) => ({
      sequence,
      text: `Speech ${sequence}`,
    }));
    const session = { ...stoppedPage.session, utteranceCount: utterances.length };
    const reads: unknown[] = [];
    let refreshing = false;
    const request = meetingsRequest((method, { cursor, limit }) => {
      if (method === "transcripts.list") return { sessions: [session], nextCursor: null };
      if (limit === undefined) return { ...stoppedPage, session };
      const start = Number(cursor ?? 0);
      reads.push([start, limit]);
      if (refreshing) throw oversizedSpeech();
      const end = start + limit;
      return {
        session,
        utterances: utterances.slice(start, end),
        nextCursor: end < utterances.length ? String(end) : null,
      };
    });
    const view = await mountMeetings(request, "?selector=meeting&tab=transcript");
    const expected = utterances.map(({ text }) => text);
    expect(view.speech()).toEqual(expected);
    expect(reads).toEqual([
      [0, 50],
      [50, 100],
      [150, 50],
    ]);
    refreshing = true;
    await view.click("Refresh");
    expect(view.text()).toContain("Page too large");
    expect(reads.slice(3)).toEqual([[150, 50]]);
    expect(view.speech()).toEqual(expected);
  });

  it.each([
    ["manual", "even"],
    ["automatic", "even"],
    ["manual", "front-heavy"],
    ["automatic", "front-heavy"],
  ])("reads only the newest speech on a %s refresh, with %s pages", async (mode, distribution) => {
    const refresh = Promise.withResolvers<void>();
    const reads: unknown[] = [];
    const labels = Array.from({ length: 150 }, (_, i) => `Speech ${i}`);
    let notes = "";
    const detail = () => ({
      session: { ...stoppedPage.session, utteranceCount: labels.length },
      summary: { ...meetingPage.summary, markdown: notes },
      nextCursor: null,
    });
    const pageAt = (start: number, limit: number) => {
      const end = start + limit;
      return {
        ...detail(),
        utterances: labels.slice(start, end).map((label, i) => {
          const sequence = start + i;
          const olderHalf = sequence >= 50 && sequence < 100;
          const size = distribution === "even" ? 10_300 : olderHalf ? 20_600 : 0;
          return { sequence, text: `${label}|${"x".repeat(size)}` };
        }),
        nextCursor: end < labels.length ? String(end) : null,
      };
    };
    const fits = (result: ReturnType<typeof pageAt>) =>
      new TextEncoder().encode(JSON.stringify(result)).byteLength <= 1024 * 1024;
    const request = meetingsRequest(async (method, { cursor, limit }) => {
      if (method === "transcripts.list") return { sessions: [detail().session], nextCursor: null };
      if (limit === undefined) return detail();
      const start = Number(cursor ?? 0);
      reads.push([start, limit]);
      const result = pageAt(start, limit);
      if (!fits(result)) throw oversizedSpeech();
      if (notes && start === 100) await refresh.promise;
      return result;
    });
    const view = await mountMeetings(request, "?selector=meeting&tab=transcript");
    const rows = () => view.speech().map((line) => line.split("|", 1)[0]);
    const accepted = [...labels];
    expect(fits(pageAt(50, 100))).toBe(true);
    await view.settle();
    expect(rows()).toEqual(accepted);
    const initial = reads.length;
    notes = "n".repeat(24_000);
    labels[100] = "Updated start of tail";
    labels[149] = "Updated end of tail";
    labels.push("New final utterance");
    expect(fits(pageAt(50, 100))).toBe(false);
    expect(fits(pageAt(50, 50))).toBe(distribution === "even");
    if (mode === "manual") await view.click("Refresh");
    else await view.settle(15_000);
    expect(reads.slice(initial)).toEqual([[100, 50]]);
    expect(rows()).toEqual(accepted);
    refresh.resolve();
    await view.settle();
    expect(rows()).toEqual(labels);
    expect(reads).toEqual([
      [0, 50],
      [50, 50],
      [100, 50],
      [100, 50],
      [150, 50],
    ]);
    expect(view.text()).not.toContain("Page too large");
  });

  it("stays with small pages after one that was too large, until the search changes", async () => {
    const reads: unknown[] = [];
    const request = meetingsRequest((method, { cursor, limit, query }) => {
      if (method === "transcripts.list") return noMeetings;
      if (limit === undefined) return stoppedPage;
      reads.push([cursor, limit]);
      if (!query && cursor === "more" && limit === 100) throw oversizedSpeech();
      const sequence = cursor === "last" ? 2 : cursor ? 1 : 0;
      return {
        session: stoppedPage.session,
        utterances: [{ sequence, text: `${query ?? "Speech"} page ${sequence}` }],
        nextCursor: ["more", "last", null][sequence],
      };
    });
    const view = await mountMeetings(request, "?selector=meeting&tab=transcript");
    expect(view.speech()).toEqual(["Speech page 0", "Speech page 1", "Speech page 2"]);
    const all = [
      [undefined, 50],
      ["more", 100],
      ["more", 50],
      ["last", 50],
    ];
    expect(reads.splice(0)).toEqual(all);
    await view.setSearch("?selector=meeting&tab=transcript&find=Match");
    expect(view.speech()).toEqual(["Match page 0", "Match page 1", "Match page 2"]);
    expect(reads.splice(0)).toEqual([
      [undefined, 50],
      ["more", 50],
      ["last", 50],
    ]);
    await view.setSearch("?selector=meeting&tab=transcript");
    expect(view.speech()).toEqual(["Speech page 0", "Speech page 1", "Speech page 2"]);
    expect(reads).toEqual(all);
  });

  it("does not try a smaller page for a meeting that was left", async () => {
    const old = Promise.withResolvers<unknown>();
    const limits: unknown[] = [];
    const request = meetingsRequest((method, { selector, cursor, limit }) => {
      if (method === "transcripts.list") return noMeetings;
      if (selector === "old" && limit !== undefined) {
        limits.push(limit);
        return cursor ? old.promise : { ...stoppedPage, nextCursor: "more" };
      }
      return meetingPage;
    });
    const view = await mountMeetings(request, "?selector=old&tab=transcript");
    expect(limits).toEqual([50, 100]);
    await view.setSearch("?selector=new&tab=transcript");
    expectRequest(request, "transcripts.get", { selector: "new", limit: 50 });
    old.reject(oversizedSpeech());
    await view.settle();
    expect(limits).toEqual([50, 100]);
    expect(view.text()).not.toContain("Page too large");
  });

  it("puts late speech where it was said when only the last page is read again", async () => {
    let appended = false;
    const request = meetingsRequest((method, { cursor }) => {
      if (method === "transcripts.list") return noMeetings;
      const number = Number(cursor ?? 0);
      const at = (seconds: string) => `2026-08-20T10:00:0${seconds}Z`;
      return {
        ...meetingPage,
        session: { ...meetingEntry, active: true },
        utterances: [
          { sequence: number, text: `Utterance ${number}`, startedAt: at(String(number)) },
          ...(appended && number === 6
            ? [{ sequence: 7, text: "Late transcription", startedAt: at("1.500") }]
            : []),
        ],
        nextCursor: number < 6 ? String(number + 1) : null,
      };
    });
    const view = await mountMeetings(request, "?selector=meeting&tab=transcript");
    await view.settle();
    const initial = Array.from({ length: 7 }, (_, index) => `Utterance ${index}`);
    expect(view.speech()).toEqual(initial);
    const [first] = view.page.querySelectorAll(".transcripts-utterances li");
    appended = true;
    await view.settle(6_000);
    expect(view.speech()).toEqual([
      ...initial.slice(0, 2),
      "Late transcription",
      ...initial.slice(2),
    ]);
    expect(view.page.querySelector(".transcripts-utterances li")).toBe(first);
    expect(vi.mocked(request).mock.lastCall?.[1]).toMatchObject({ cursor: "6" });
  });

  it("keeps what it has when a later page fails, and tries the same page again", async () => {
    let more = Promise.withResolvers<unknown>();
    const request = meetingsRequest((method, { cursor }) => {
      if (method === "transcripts.list") return noMeetings;
      return cursor ? more.promise : { ...meetingPage, nextCursor: "more" };
    });
    const view = await mountMeetings(request, "?tab=transcript&selector=meeting");
    expect(view.speech()).toEqual([SPEECH]);
    expectRequest(request, "transcripts.get", { cursor: "more" });
    more.reject(new Error("Temporary network failure"));
    await view.settle();
    expect(view.text()).toContain("Temporary network failure");
    expect(view.speech()).toEqual([SPEECH]);
    more = Promise.withResolvers();
    const retry = view.button("Retry");
    retry.focus();
    await view.click(retry);
    expect(view.button("Retry").getAttribute("aria-busy")).toBe("true");
    expect(document.activeElement).toBe(retry);
    expect(view.speech()).toEqual([SPEECH]);
    expect(vi.mocked(request).mock.lastCall?.[1]).toMatchObject({ cursor: "more" });
    more.resolve({
      ...meetingPage,
      utterances: [{ sequence: 1, text: "Complete second page" }],
      nextCursor: null,
    });
    await view.settle();
    expect(view.speech()).toEqual([SPEECH, "Complete second page"]);
    expect(document.activeElement).toBe(view.get(".transcripts-reader h1"));
  });
});

it("keeps notes and speech on screen while Refresh reads the last page again", async () => {
  let pending: PromiseWithResolvers<unknown> | undefined;
  const request = meetingsRequest((method, { cursor, includeUtterances }) => {
    if (method === "transcripts.list") {
      return { sessions: [stoppedPage.session], nextCursor: null };
    }
    if (pending) return pending.promise;
    return cursor
      ? { ...stoppedPage, utterances: [{ sequence: 1, text: "Last speech page" }] }
      : { ...stoppedPage, nextCursor: includeUtterances ? "more" : null };
  });
  const view = await mountMeetings(request, "?selector=meeting&tab=transcript");
  const header = view.get(".transcripts-reader__header");
  pending = Promise.withResolvers();
  await view.click("Refresh");
  expect(view.get(".transcripts-reader__header")).toBe(header);
  expect(view.speech()).toEqual([SPEECH, "Last speech page"]);
  expect(vi.mocked(request).mock.lastCall?.[1]).toMatchObject({ cursor: "more", limit: 100 });
  await view.selectTab("summary");
  expect(view.text(".transcripts-summary")).toContain("Reader layout discussed.");
  pending.resolve(stoppedPage);
  await view.settle();
  expect(view.busy()).toBe("false");
});

it("goes on with a refresh that already reads the same, and allows a later one", async () => {
  const summary = Promise.withResolvers<unknown>();
  const speech = Promise.withResolvers<unknown>();
  const held = { summary: false, speech: false };
  const request = meetingsRequest((method, { includeUtterances }) => {
    if (method === "transcripts.list") return { sessions: [meetingEntry], nextCursor: null };
    if (includeUtterances) return held.speech ? speech.promise : meetingPage;
    return held.summary ? summary.promise : meetingPage;
  });
  const view = await mountMeetings(request, "?selector=meeting&tab=summary");
  const counts = () => {
    const reads = vi
      .mocked(request)
      .mock.calls.filter(([method]) => method === "transcripts.get")
      .map(([, params]) => (params as { includeUtterances?: boolean }).includeUtterances === true);
    return [
      count(request, "transcripts.list"),
      reads.filter((spoken) => !spoken).length,
      reads.filter(Boolean).length,
    ];
  };
  vi.mocked(request).mockClear();
  held.summary = true;
  held.speech = true;
  await view.click("Refresh");
  expect(counts()).toEqual([1, 1, 1]);
  expect(view.text(".transcripts-summary")).toContain("Reader layout discussed.");
  await view.click("Refresh");
  expect(counts()).toEqual([2, 1, 1]);

  held.summary = false;
  summary.resolve(meetingPage);
  await view.settle();
  await view.click("Refresh");
  expect(counts()).toEqual([3, 2, 1]);

  held.speech = false;
  speech.resolve(meetingPage);
  await view.selectTab("text");
  expect(view.busy()).toBe("false");
  await view.click("Refresh");
  expect(counts()).toEqual([4, 3, 2]);
});

it("keeps a search in the transcript through pages, tabs and a download, then applies and clears it", async () => {
  const more = Promise.withResolvers<unknown>();
  const download = Promise.withResolvers<unknown>();
  const request = meetingsRequest((method, { cursor }) => {
    if (method === "transcripts.export") return download.promise;
    if (cursor) return more.promise;
    return method === "transcripts.list" ? noMeetings : { ...meetingPage, nextCursor: "more" };
  });
  const view = await mountMeetings(request, "?tab=transcript&selector=meeting");
  const value = () => view.field("find").value;
  await view.enter("find", "draft search");
  expect(value()).toBe("draft search");
  more.resolve(meetingPage);
  await view.settle();
  await view.selectTab("summary");
  expect(view.page.querySelector(".transcripts-search")).toBeNull();
  await view.selectTab("text");
  await view.click("Download Markdown");
  expect(view.text()).toContain("Preparing download");
  expect(value()).toBe("draft search");
  download.reject(new Error("Export unavailable"));
  await view.settle();
  expect(value()).toBe("draft search");
  await view.submit("find");
  expectRequest(request, "transcripts.get", { query: "draft search" });
  expect(view.text()).toContain("Matching utterances for “draft search”");
  await view.click("Clear search");
  expect(value()).toBe("");
  await view.setSearch("?tab=transcript&selector=other&find=history");
  expect(value()).toBe("history");
});

it("says that nothing was found, or that nothing was said", async () => {
  const request = meetingsRequest((method) =>
    method === "transcripts.list" ? noMeetings : { ...meetingPage, utterances: [] },
  );
  const view = await mountMeetings(request, "?tab=transcript&selector=meeting");
  expect(view.text("#transcript-reader-panel")).toContain("No utterances yet.");
  await view.setSearch("?selector=meeting&find=match");
  expect(view.selectedTab()).toBe("transcript-reader-tab-text");
  expect(view.text("#transcript-reader-panel")).toContain("No utterances match your search.");
});

it("shows the notes and offers the download while the speech is too large to read", async () => {
  const request = meetingsRequest((method, { includeUtterances }) => {
    if (method === "transcripts.list") return noMeetings;
    if (includeUtterances) throw oversizedSpeech();
    return stoppedPage;
  });
  const view = await mountMeetings(request, "?selector=meeting");
  expect(view.text(".transcripts-summary")).toContain("Reader layout discussed.");
  expect(view.text()).not.toContain("Page too large");
  expect(view.button("Download Markdown").disabled).toBe(false);
  await view.selectTab("text");
  expect(view.text('[role="alert"]')).toContain("Page too large");
  expect(view.speech()).toEqual([]);
});
