import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import { mountView } from "../players/testing/player-page";
import { ChatPdfPreview } from "./chat-pdf-preview";
import { PDF_PREVIEW_MAX_BYTES } from "./pdf-preview";
import { stubPdfWorker } from "./testing/pdf-worker";
import { eventually } from "./testing/preview-page";

const ticket = "/__openclaw__/assistant-media?mediaTicket=pdf-preview";

afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(inputs: Record<string, unknown> = {}) {
  const view = mountView(ChatPdfPreview, {
    src: ticket,
    sourceIdentity: "media:brief",
    label: "brief.pdf",
    mimeType: "application/pdf",
    ...inputs,
  });
  return { ...view, frame: () => view.element.querySelector("iframe") };
}

it("keeps one reader, on an address that the page made itself", async () => {
  const { urls } = stubPdfWorker();
  const fetchMock = vi.fn<typeof fetch>(async () => new Response("%PDF-1.7 first"));
  vi.stubGlobal("fetch", fetchMock);
  const page = open();
  expect(page.element.querySelector('[role="status"]')).not.toBeNull();
  await eventually(() => expect(page.frame()).not.toBeNull());
  const frame = page.frame()!;
  expect(page.element.querySelector(".sidebar-pdf-preview")?.getAttribute("aria-label")).toBe(
    "brief.pdf",
  );
  expect(frame.title).toBe("brief.pdf");
  expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(frame.getAttribute("src")).toBe(
    `${urls[0]}#view=FitH&navpanes=0&zoom=page-width&pagemode=none`,
  );
  fetchMock.mockResolvedValue(new Response("%PDF-1.7 second"));
  page.set({ src: `${ticket}-2` });
  await eventually(() => expect(page.frame()?.getAttribute("src")).toContain(urls[1]));
  expect(page.frame()).toBe(frame);
});

it("offers the download of a file that is too large", async () => {
  const page = open({ sizeBytes: PDF_PREVIEW_MAX_BYTES + 1 });
  await eventually(() => expect(page.element.querySelector('[role="alert"]')).not.toBeNull());
  const alert = page.element.querySelector('[role="alert"]')!;
  expect(alert.textContent).toContain("Preview unavailable");
  expect(alert.querySelector("a[download]")?.getAttribute("href")).toBe(ticket);
  expect(page.frame()).toBeNull();
});

it("never links a script address", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new Error("refused")));
  const page = open({ src: "javascript:alert(1)" });
  await eventually(() => expect(page.element.querySelector('[role="alert"]')).not.toBeNull());
  expect(page.element.querySelector("a[href], iframe")).toBeNull();
});

it("asks for a session file again to download it", async () => {
  const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => new Response(null, { status: 403 })),
  );
  const download = vi.fn(async () => ({ url: ticket, filename: "brief.pdf" }));
  const page = open({ src: "", file: { path: "brief.pdf", download } });
  await eventually(() => expect(page.element.querySelector('[role="alert"]')).not.toBeNull());
  expect(page.element.querySelector("a[download]")).toBeNull();
  page.element.querySelector("button")!.click();
  await eventually(() => expect(save).toHaveBeenCalledOnce());
  expect(download).toHaveBeenCalledTimes(2);
});
