import { GatewayRequestError } from "@ui/api/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { meetingEntry } from "@ui/test-helpers/transcripts.test-support.ts";
import {
  gatewayClient,
  gatewayHello,
  mockDocumentVisibility,
} from "../../core/adapters/testing/gateway-fixture";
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
const RESTRICTED = "Transcript access is restricted";
const noMeetings = { sessions: [], nextCursor: null };
const oneMeeting = { sessions: [meetingEntry], nextCursor: null };
const forbidden = (message = "Restricted") =>
  new GatewayRequestError({ code: "FORBIDDEN", message });

function stubObjectURL() {
  const createObjectURL = vi.fn(() => "blob:notes");
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = createObjectURL;
      static override revokeObjectURL = vi.fn();
    },
  );
  return createObjectURL;
}

beforeEach(async () => {
  vi.useFakeTimers();
  await i18n.setLocale("en");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([
  ["failed", new Error("Archive unavailable"), "Couldn’t load transcripts. Try again."],
  ["restricted", forbidden("Shared archive is restricted"), RESTRICTED],
  [
    "missing read scope",
    new GatewayRequestError({
      code: "INVALID_REQUEST",
      message: "Missing permission",
      details: {
        code: "MISSING_SCOPE",
        missingScope: "operator.read",
        requiredScopes: ["operator.read"],
      },
    }),
    RESTRICTED,
  ],
])("says that the library is %s", async (_label, error, expected) => {
  const view = await mountMeetings(
    meetingsRequest(() => {
      throw error;
    }),
  );
  expect(view.text('[role="alert"]')).toContain(expected);
  expect(view.page.querySelector(".meetings-loading")).toBeNull();
});

it("asks for nothing without the right to read", async () => {
  const request = meetingsRequest(() => noMeetings);
  const view = await mountMeetings(request, "?tab=transcript&selector=private", {
    scopes: ["operator.approvals"],
  });
  await view.settle(9_000);
  expect(view.text('[role="alert"]')).toContain(RESTRICTED);
  expect(request).not.toHaveBeenCalled();
  expect(view.button("Refresh")).toMatchObject({ disabled: true });
});

it("rests while the page is hidden, catches up later, and stops when the archive is refused", async () => {
  const setVisibility = mockDocumentVisibility();
  let denied = false;
  const firstPage = Promise.withResolvers<unknown>();
  const request = meetingsRequest((method, { cursor, includeUtterances }) => {
    if (denied) throw forbidden();
    if (method === "transcripts.list") return oneMeeting;
    if (!includeUtterances) return { ...meetingPage, session: { ...meetingEntry, active: true } };
    return cursor
      ? { ...meetingPage, utterances: [{ sequence: 1, text: "Second page" }] }
      : firstPage.promise;
  });
  const view = await mountMeetings(request, "?selector=meeting&tab=summary");
  expect(view.text()).toContain("Reader layout discussed.");
  setVisibility("hidden");
  const initial = vi.mocked(request).mock.calls.length;
  firstPage.resolve({
    ...meetingPage,
    session: { ...meetingEntry, active: true, utteranceCount: 251 },
    nextCursor: "more",
  });
  await view.settle(9_000);
  expect(request).toHaveBeenCalledTimes(initial);
  setVisibility("visible");
  await view.settle();
  expect(vi.mocked(request).mock.calls.length).toBeGreaterThan(initial);
  await view.selectTab("text");
  expect(view.speech()).toEqual([SPEECH, "Second page"]);
  expectRequest(request, "transcripts.get", { cursor: "more", limit: 50 });

  denied = true;
  await view.settle(3_000);
  expect(view.text()).toContain(RESTRICTED);
  expect(view.text()).not.toContain("Reader layout discussed.");
  expect(view.text()).not.toContain("Second page");
  expect(view.rows()).toHaveLength(0);
  const refused = vi.mocked(request).mock.calls.length;
  await view.settle(9_000);
  expect(request).toHaveBeenCalledTimes(refused);
  view.unmount();
  await vi.advanceTimersByTimeAsync(9_000);
  expect(request).toHaveBeenCalledTimes(refused);
});

it("removes what was private when the connection goes, and does not bring it back with a late answer", async () => {
  const pending = Promise.withResolvers<unknown>();
  const request = meetingsRequest((method) =>
    method === "transcripts.list" ? noMeetings : pending.promise,
  );
  const view = await mountMeetings(request, "?tab=transcript&selector=meeting");
  expect(count(request, "transcripts.get")).toBe(2);
  await view.publish({ phase: "reconnecting" });
  pending.resolve(meetingPage);
  await view.settle();
  expect(view.text()).toContain(
    "You’re not connected to the Gateway. Reconnect to read meeting transcripts.",
  );
  expect(view.speech()).toEqual([]);
  await view.publish({ phase: "connected" });
  expect(view.speech()).toEqual([SPEECH]);
});

it.each([
  { change: "filter", search: "", next: "?query=new", refused: false },
  {
    change: "meeting",
    search: "?tab=transcript&selector=meeting&query=filter",
    next: "?tab=transcript&selector=other&query=filter",
    refused: true,
  },
])("ignores the older list after the $change changed", async ({ search, next, refused }) => {
  const old = Promise.withResolvers<unknown>();
  let replaced = false;
  const request = meetingsRequest((method) => {
    if (method === "transcripts.get") return meetingPage;
    return replaced
      ? { sessions: [{ ...meetingEntry, title: "New result" }], nextCursor: null }
      : old.promise;
  });
  const view = await mountMeetings(request, search);
  replaced = true;
  await view.setSearch(next);
  expect(view.text()).toContain("New result");
  if (refused) old.reject(forbidden("Old filtered list denial"));
  else old.resolve({ sessions: [{ ...meetingEntry, title: "Old result" }], nextCursor: null });
  await view.settle();
  expect(view.text()).not.toContain("Old result");
  expect(view.text()).not.toContain(RESTRICTED);
  expect(view.speech()).toEqual(refused ? [SPEECH] : []);
});

it("ignores pages of a meeting that was left, and adds up those of the search in the new one", async () => {
  const old = Promise.withResolvers<unknown>();
  const request = meetingsRequest((method, { selector, cursor }) => {
    if (method === "transcripts.list") return noMeetings;
    if (selector === "old") return old.promise;
    return {
      ...meetingPage,
      session: { ...meetingEntry, selector: "new" },
      utterances: [{ sequence: cursor ? 1 : 0, text: cursor ? "Second match" : "First match" }],
      nextCursor: cursor ? null : "more",
    };
  });
  const view = await mountMeetings(request, "?tab=transcript&selector=old");
  await view.setSearch("?tab=transcript&selector=new&find=match");
  expect(view.speech()).toEqual(["First match", "Second match"]);
  old.resolve({ ...meetingPage, utterances: [{ sequence: 0, text: "Stale private text" }] });
  await view.settle();
  expect(view.speech()).toEqual(["First match", "Second match"]);
  expectRequest(request, "transcripts.get", { query: "match", cursor: "more", selector: "new" });
});

it("hides a refused archive until a retry from the first page succeeds", async () => {
  const reads: PromiseWithResolvers<unknown>[] = [];
  const request = meetingsRequest((method, { includeUtterances }) => {
    if (method === "transcripts.list") return oneMeeting;
    const read = Promise.withResolvers<unknown>();
    if (includeUtterances) reads.push(read);
    return read.promise;
  });
  const view = await mountMeetings(request, "?tab=transcript&selector=meeting");
  reads[0]!.resolve({ ...meetingPage, nextCursor: "more" });
  await view.settle();
  expect(view.speech()).toEqual([SPEECH]);
  expect(reads).toHaveLength(2);
  reads[1]!.reject(forbidden());
  await view.settle();
  const expectHidden = () => {
    expect(view.text()).toContain(RESTRICTED);
    expect(view.text()).not.toContain(meetingEntry.title);
    expect(view.text()).not.toContain(SPEECH);
    expect(view.page.querySelector(".transcripts-reader__header")).toBeNull();
  };
  expectHidden();
  expect(reads).toHaveLength(2);
  const retry = () => view.click("Retry", view.get(".transcripts-reader"));
  for (const error of [forbidden("Still restricted"), new Error("Temporary network failure")]) {
    const before = reads.length;
    await retry();
    expect(reads).toHaveLength(before + 1);
    expectHidden();
    expectRequest(request, "transcripts.get", { selector: "meeting", cursor: undefined });
    reads.at(-1)!.reject(error);
    await view.settle();
    expect(view.busy()).toBe("false");
    expectHidden();
  }
  await retry();
  reads.at(-1)!.resolve({ ...meetingPage, nextCursor: "fresh-more" });
  await view.settle();
  expect(view.speech()).toEqual([SPEECH]);
  expect(vi.mocked(request).mock.lastCall?.[1]).toMatchObject({ cursor: "fresh-more" });
  reads.at(-1)!.resolve({
    ...meetingPage,
    utterances: [{ sequence: 1, text: "Fresh second page" }],
  });
  await view.settle();
  expect(view.speech()).toEqual([SPEECH, "Fresh second page"]);
});

it.each(["list", "export"])(
  "removes the open meeting when the %s is refused, and ignores answers from before",
  async (refusedMethod) => {
    let recovered = false;
    const more = Promise.withResolvers<unknown>();
    const filtered = Promise.withResolvers<unknown>();
    const exported = Promise.withResolvers<unknown>();
    const createObjectURL = stubObjectURL();
    const request = meetingsRequest((method, { cursor, query }) => {
      if (method === "transcripts.export") return exported.promise;
      if (method === "transcripts.list") return query ? filtered.promise : oneMeeting;
      return cursor ? more.promise : { ...meetingPage, nextCursor: recovered ? null : "more" };
    });
    const view = await mountMeetings(request, "?tab=transcript&selector=meeting");
    expect(view.speech()).toEqual([SPEECH]);
    await view.click("Download Markdown");
    await view.enter("query", "filtered");
    await view.submit("query");
    expectRequest(request, "transcripts.list", { query: "filtered" });
    (refusedMethod === "list" ? filtered : exported).reject(
      new GatewayRequestError({ code: "INVALID_REQUEST", message: "missing scope: operator.read" }),
    );
    await view.settle();
    expect(view.text()).toContain(RESTRICTED);
    expect(view.text()).not.toContain(SPEECH);
    expect(view.text()).not.toContain(meetingEntry.title);
    more.resolve({ ...meetingPage, utterances: [{ sequence: 1, text: "Late private reader" }] });
    await view.settle();
    expect(view.text()).not.toContain("Late private");
    recovered = true;
    await view.click("Retry", view.get(".transcripts-reader"));
    expect(view.speech()).toEqual([SPEECH]);
    filtered.resolve({
      sessions: [{ ...meetingEntry, title: "Late private list" }],
      nextCursor: null,
    });
    exported.resolve({ data: btoa("Late"), filename: "notes.md", mimeType: "text/markdown" });
    await view.settle();
    expect(view.text()).not.toContain("Late private");
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(8);

    vi.mocked(request).mockImplementation(async (method) =>
      method === "transcripts.get" ? meetingPage : oneMeeting,
    );
    await view.click("Refresh");
    expect(view.rows()).toHaveLength(1);
    expect(view.speech()).toEqual([SPEECH]);
    expect(view.text()).not.toContain(RESTRICTED);
  },
);

it.each(["text", "summary"] as const)(
  "reads every page of speech again after a retry on the %s tab",
  async (tab) => {
    const utterances = Array.from({ length: 51 }, (_, sequence) => ({
      sequence,
      text: `Meeting utterance ${sequence + 1}`,
    }));
    const detail = { ...meetingPage, session: { ...meetingEntry, utteranceCount: 51 } };
    const request = meetingsRequest((method, { includeUtterances, cursor }) => {
      if (method === "transcripts.export") throw forbidden();
      if (method === "transcripts.list") return { sessions: [detail.session], nextCursor: null };
      return includeUtterances
        ? {
            ...detail,
            utterances: cursor ? utterances.slice(50) : utterances.slice(0, 50),
            nextCursor: cursor ? null : "after-50",
          }
        : { ...detail, utterances: undefined };
    });
    const view = await mountMeetings(
      request,
      tab === "text" ? "?tab=transcript&selector=meeting" : "?selector=meeting",
    );
    expectRequest(request, "transcripts.get", { cursor: "after-50", limit: 50 });
    await view.click("Download Markdown");
    expect(view.text(".transcripts-reader")).toContain(RESTRICTED);
    const refused = vi.mocked(request).mock.calls.length;
    await view.settle(9_000);
    expect(request).toHaveBeenCalledTimes(refused);

    await view.enter("query", "design");
    await view.submit("query");
    expect(view.rows()).toHaveLength(1);
    expect(view.text(".transcripts-reader")).toContain(RESTRICTED);
    expect(view.text(".transcripts-reader")).not.toContain("Meeting utterance");
    const listed = vi.mocked(request).mock.calls.length;
    await view.settle(9_000);
    expect(request).toHaveBeenCalledTimes(listed);

    await view.click("Retry", view.get(".transcripts-reader"));
    window.dispatchEvent(new Event("focus"));
    await view.settle();
    await view.selectTab("text");
    expect(view.speech()).toEqual(utterances.map(({ text }) => text));
    expect(view.text()).not.toContain(RESTRICTED);
  },
);

it.each([
  ["speech", "selection"],
  ["summary", "client"],
  ["summary", "sign-in"],
  ["speech", "refresh"],
])("ignores a refused read of the %s after another %s", async (kind, change) => {
  const old = Promise.withResolvers<unknown>();
  let reads = 0;
  const request = meetingsRequest((method, { includeUtterances }) => {
    if (method === "transcripts.list") return noMeetings;
    if (Boolean(includeUtterances) !== (kind === "speech")) return meetingPage;
    return ++reads === 1 ? old.promise : meetingPage;
  });
  const view = await mountMeetings(request, "?tab=transcript&selector=old");
  expect(reads).toBe(1);
  if (change === "selection") await view.setSearch("?tab=transcript&selector=new");
  else if (change === "client") await view.publish({ client: gatewayClient(request) });
  else if (change === "sign-in") await view.publish({ hello: gatewayHello() });
  else await view.click("Refresh");
  expect(view.speech()).toEqual([SPEECH]);
  old.reject(forbidden("Old denial"));
  await view.settle();
  expect(view.speech()).toEqual([SPEECH]);
  expect(view.text()).not.toContain(RESTRICTED);
});
