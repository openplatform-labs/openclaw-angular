import type { TranscriptsGetResult } from "@openclaw/gateway-protocol";
import { i18n } from "@ui/i18n/index.ts";
import { meetingEntry } from "@ui/test-helpers/transcripts.test-support.ts";
import { gatewayClient, gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { installToasts } from "../agents/state/testing/page-root";
import { meetingNotes } from "./state/meeting-notes";
import { count, meetingPage, meetingsRequest, mountMeetings } from "./testing/mount-meetings";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

let detail: TranscriptsGetResult;
const summarize = vi.fn<() => Promise<TranscriptsGetResult>>();
const request = meetingsRequest((method) => {
  if (method === "transcripts.list") return { sessions: [detail.session], nextCursor: null };
  return method === "transcripts.summarize" ? summarize() : detail;
});
const withNotes = (markdown: string): TranscriptsGetResult => ({
  ...meetingPage,
  summary: { ...meetingPage.summary, markdown },
});

beforeEach(async () => {
  vi.useFakeTimers();
  await i18n.setLocale("en");
  detail = { ...meetingPage, summary: undefined };
  summarize.mockReset();
  vi.mocked(request).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

it("offers one retry for notes that could not be written, also while the transcript is open", async () => {
  const pending = Promise.withResolvers<TranscriptsGetResult>();
  const retry = Promise.withResolvers<TranscriptsGetResult>();
  detail.session = { ...meetingEntry, hasSummary: false };
  summarize.mockReturnValueOnce(pending.promise).mockReturnValueOnce(retry.promise);
  const toasts = installToasts();
  const view = await mountMeetings(request, "?selector=meeting");
  expect(view.text(".transcripts-summary")).toContain("Generating meeting summary");
  expect(request).toHaveBeenCalledWith(
    "transcripts.summarize",
    { selector: "meeting" },
    expect.objectContaining({ timeoutMs: 120_000 }),
  );
  await view.selectTab("text");
  expect(view.speech()).toHaveLength(1);
  await view.settle(9_000);
  expect(summarize).toHaveBeenCalledTimes(1);
  pending.reject(new Error("Summary provider unavailable"));
  await view.settle();
  expect(toasts()).toEqual([
    {
      severity: "error",
      message: "Couldn’t generate the meeting summary. Try again.",
      actionLabel: "Retry",
      onAction: expect.any(Function),
      signal: expect.any(AbortSignal),
    },
  ]);
  const [toast] = toasts();
  await view.selectTab("summary");
  expect(view.text(".transcripts-summary")).toBe("No summary yet.");
  await view.settle(9_000);
  expect(summarize).toHaveBeenCalledTimes(1);
  toast!.onAction?.();
  await view.settle();
  expect(view.text(".transcripts-summary")).toContain("Generating meeting summary");
  detail = meetingPage;
  retry.resolve(meetingPage);
  await view.settle();
  expect(view.text(".transcripts-summary")).toContain("Reader layout discussed.");
  await view.settle(15_000);
  expect(summarize).toHaveBeenCalledTimes(2);
  expect(toast!.signal?.aborted).toBe(true);
  expect(toasts()).toEqual([]);
});

it("shows the notes of the new meeting while those of the old one are still being written", async () => {
  const old = Promise.withResolvers<TranscriptsGetResult>();
  const current = Promise.withResolvers<TranscriptsGetResult>();
  summarize.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  const view = await mountMeetings(request, "?selector=old");
  await view.setSearch("?selector=new");
  expect(summarize).toHaveBeenCalledTimes(2);
  current.resolve(withNotes("Current meeting notes"));
  await view.settle();
  expect(view.text()).toContain("Current meeting notes");
  expect(view.text()).not.toContain("Generating meeting summary");
  old.resolve(withNotes("Retired meeting notes"));
  await view.settle();
  expect(view.text()).toContain("Current meeting notes");
  expect(view.text()).not.toContain("Retired meeting notes");
});

it.each([
  ["read-only", "No summary yet."],
  ["silent", "No speech captured"],
  ["saved", "Reader layout discussed."],
])("does not ask for notes in a %s meeting", async (kind, expected) => {
  detail.summary = kind === "saved" ? meetingPage.summary : undefined;
  detail.session = { ...meetingEntry, utteranceCount: kind === "silent" ? 0 : 2 };
  const scopes = kind === "read-only" ? ["operator.read"] : ["operator.admin"];
  const view = await mountMeetings(request, "?selector=meeting", { scopes });
  expect(view.text(".transcripts-summary")).toContain(expected);
  expect(count(request, "transcripts.summarize")).toBe(0);
});

it.each(["client", "sign-in"])(
  "ignores notes that were asked for with another %s",
  async (change) => {
    const pending = Promise.withResolvers<TranscriptsGetResult>();
    summarize.mockReturnValue(pending.promise);
    const view = await mountMeetings(request, "?selector=old");
    expect(view.text()).toContain("Generating meeting summary");
    detail = meetingPage;
    await view.publish(
      change === "client"
        ? { client: gatewayClient(request) }
        : { hello: gatewayHello([], ["operator.read"]) },
    );
    expect(view.text()).toContain("Reader layout discussed.");
    pending.resolve(withNotes("Late private notes"));
    await view.settle();
    expect(view.text()).not.toContain("Late private notes");
    expect(view.text()).toContain("Reader layout discussed.");
  },
);

it("says who wrote the notes, and that a meeting goes on", async () => {
  detail = {
    ...meetingPage,
    session: { ...meetingEntry, active: true },
    summary: { ...meetingPage.summary, source: "model", model: "example/model" },
  };
  const view = await mountMeetings(request, "?selector=meeting");
  expect(view.text(".transcripts-summary")).toMatch(
    /Summary so far\s*Model-generated notes · example\/model · Generated .*2026/u,
  );
  expect(view.text(".meetings-live-status")).toContain("Live capture");
});

it("shows large notes in full as safe markdown", async () => {
  detail = withNotes(
    [
      "# Design review",
      "## Overview",
      "Previously saved large notes.",
      "x".repeat(1024 * 1024),
      "## Action items",
      "- **Avery** will follow up.",
      "![Meeting diagram](https://example.com/meeting.png)",
      "<aside>Imported source markup</aside>",
    ].join("\n\n"),
  );
  const view = await mountMeetings(request, "?selector=meeting");
  const notes = view.get(".meetings-notes");
  expect([...notes.querySelectorAll("h1, h2")].map((heading) => heading.textContent)).toEqual([
    "Overview",
    "Action items",
  ]);
  expect(notes.querySelector("li strong")?.textContent).toBe("Avery");
  expect(notes.textContent).not.toContain("truncated");
  expect(notes.querySelector("img, aside")).toBeNull();
  expect(notes.querySelector('a[href="https://example.com/meeting.png"]')).not.toBeNull();
  expect(notes.textContent).toContain("<aside>Imported source markup</aside>");
});

it("leaves out the title and the recorded speech, but not an example of it", () => {
  const notes = meetingNotes(
    withNotes(
      "# Design review\n\nFirst paragraph.\n\n## Next steps\n- Follow up.\n\n```md\n## Transcript\nA heading example.\n```\n\n## Transcript\n- Avery: Raw recorded speech.\n### Part two\nMore speech.\n\n## Risks\nNone.\n",
    ),
  );
  expect(notes).not.toContain("# Design review");
  expect(notes).not.toContain("speech");
  expect(notes).toContain("First paragraph.");
  expect(notes).toContain("```md\n## Transcript\nA heading example.\n```");
  expect(notes).toContain("## Risks\nNone.");
});
