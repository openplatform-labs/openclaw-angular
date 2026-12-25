import { GatewayRequestError } from "@ui/api/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { meetingEntry } from "@ui/test-helpers/transcripts.test-support.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { installToasts } from "../agents/state/testing/page-root";
import { meetingPage, meetingsRequest, mountMeetings } from "./testing/mount-meetings";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const exported = (filename: string, text = "") => ({
  data: btoa(text),
  filename,
  mimeType: "text/markdown",
});

const requestFor = (exportRequest: (selector?: string) => unknown) =>
  meetingsRequest((method, { selector }) => {
    if (method === "transcripts.export") return exportRequest(selector);
    if (method === "transcripts.list") return { sessions: [], nextCursor: null };
    return { ...meetingPage, session: { ...meetingEntry, title: `Meeting ${selector}` } };
  });

function captureDownloads() {
  const blobs: Blob[] = [];
  const names: string[] = [];
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL(blob: Blob) {
        blobs.push(blob);
        return "blob:notes";
      }
      static override revokeObjectURL = revokeObjectURL;
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    names.push(this.download);
  });
  return { blobs, names, revokeObjectURL };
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

it("saves the file that the gateway made", async () => {
  const { blobs, names, revokeObjectURL } = captureDownloads();
  const text = "# Synthetic notes\n\nComplete text and stored summary.\n";
  const request = requestFor(() => exported("complete-notes.md", text));
  const view = await mountMeetings(request, "?selector=meeting");
  await view.click("Download JSONL");
  expect(request).toHaveBeenCalledWith(
    "transcripts.export",
    { selector: "meeting", format: "jsonl" },
    expect.anything(),
  );
  expect(names).toEqual(["complete-notes.md"]);
  expect(blobs[0]?.type).toBe("text/markdown");
  expect(await blobs[0]?.text()).toBe(text);
  expect(view.text(".transcripts-download-status")).toContain("Download started");
  expect(revokeObjectURL).not.toHaveBeenCalled();
  await view.settle(1_000);
  expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:notes");
});

it.each(["success", "denial"])("ignores the %s of a file of another meeting", async (outcome) => {
  const pending = Promise.withResolvers<unknown>();
  const { names } = captureDownloads();
  const toasts = installToasts();
  const view = await mountMeetings(
    requestFor(() => pending.promise),
    "?tab=transcript&selector=meeting",
  );
  await view.click("Download Markdown");
  expect(view.text()).toContain("Preparing download");
  await view.setSearch("?tab=transcript&selector=another");
  expect(view.text()).not.toContain("Preparing download");
  if (outcome === "denial") {
    pending.reject(new GatewayRequestError({ code: "FORBIDDEN", message: "Old export denial" }));
  } else {
    pending.resolve(exported("notes.md", "Private old text"));
  }
  await view.settle();
  expect(names).toEqual([]);
  expect(toasts()).toEqual([]);
  expect(view.text()).not.toContain("Transcript access is restricted");
});

it("finishes a new download while one that was given up is still on its way", async () => {
  const old = Promise.withResolvers<unknown>();
  const current = Promise.withResolvers<unknown>();
  const { names } = captureDownloads();
  const view = await mountMeetings(
    requestFor((selector) => (selector === "old" ? old.promise : current.promise)),
    "?selector=old",
  );
  await view.click("Download Markdown");
  await view.setSearch("?selector=new");
  expect(view.text("h1[tabindex]")).toBe("Meeting new");
  await view.click("Download Markdown");
  expect(view.text()).toContain("Preparing download");
  current.resolve(exported("current.md", "Current meeting notes"));
  await view.settle();
  expect(view.text()).toContain("Download started");
  old.resolve(exported("retired.md", "Retired meeting notes"));
  await view.settle();
  expect(names).toEqual(["current.md"]);
  expect(view.text()).toContain("Download started");
});

it("reports a failure once, and keeps tabs and notes usable during the next try", async () => {
  const failed = Promise.withResolvers<unknown>();
  const retry = Promise.withResolvers<unknown>();
  const answers = [failed, retry];
  const toasts = installToasts();
  const { names } = captureDownloads();
  const view = await mountMeetings(
    requestFor(() => answers.shift()?.promise),
    "?selector=meeting",
  );
  const control = view.button("Download Markdown");
  const other = view.button("Download JSONL");
  const notes = view.get(".meetings-notes");
  await view.click(control);
  failed.reject(new Error("Export unavailable"));
  await view.settle();
  expect(toasts()).toEqual([
    {
      severity: "error",
      message: expect.stringContaining("Couldn’t download the transcript."),
    },
  ]);
  expect(view.text(".transcripts-download-status")).toBe("");
  expect(control.getAttribute("aria-busy")).toBeNull();

  await view.click(control);
  expect(view.get(".meetings-notes")).toBe(notes);
  expect(view.button("Download Markdown")).toBe(control);
  expect(control.getAttribute("aria-busy")).toBe("true");
  expect(other.disabled).toBe(true);
  await view.click(control);
  expect(answers).toHaveLength(0);
  for (const tab of ["text", "summary"] as const) {
    await view.selectTab(tab);
    expect(view.selectedTab()).toBe(`transcript-reader-tab-${tab}`);
    expect(control.getAttribute("aria-busy")).toBe("true");
  }
  retry.resolve(exported("retry.md", "Saved notes"));
  await view.settle();
  expect(view.text()).toContain("Download started");
  expect(other.disabled).toBe(false);
  expect(names).toEqual(["retry.md"]);
});
