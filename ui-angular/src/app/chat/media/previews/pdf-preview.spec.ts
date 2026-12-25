import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import { createPdfPreview, PDF_PREVIEW_MAX_BYTES, type PdfPreviewSource } from "./pdf-preview";
import { stubPdfWorker } from "./testing/pdf-worker";
import { abortableFetch, eventually, previewOwner } from "./testing/preview-page";

const ticket = "/__openclaw__/assistant-media?mediaTicket=pdf-preview";

function open(patch: Partial<PdfPreviewSource> = {}) {
  const { injector, close } = previewOwner();
  const source = signal<PdfPreviewSource>({ src: ticket, sourceIdentity: "", ...patch });
  const view = createPdfPreview(source, { injector });
  return {
    view,
    close,
    update: (next: Partial<PdfPreviewSource>) =>
      source.update((current) => ({ ...current, ...next })),
    address: () => {
      const current = view();
      return current.status === "ready" ? current.url.split("#", 1)[0] : current.status;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("reads the file and shows it through the worker's address", async () => {
  stubPdfWorker();
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("%PDF-1.7"));
  vi.stubGlobal("fetch", fetchMock);
  const page = open();
  expect(page.view().status).toBe("loading");
  await eventually(() => expect(page.view().status).toBe("ready"));
  expect(page.view()).toEqual({
    status: "ready",
    url: `blob:${location.origin}/pdf-1#view=FitH&navpanes=0&zoom=page-width&pagemode=none`,
  });
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
    ticket,
    expect.objectContaining({ credentials: "same-origin", redirect: "error" }),
  );
});

it("offers the download without a request when the file is too large", async () => {
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
  const page = open({ sizeBytes: PDF_PREVIEW_MAX_BYTES + 1 });
  await eventually(() =>
    expect(page.view()).toEqual({ status: "unavailable", downloadHref: ticket }),
  );
  expect(fetchMock).not.toHaveBeenCalled();
});

it("gives up after ten seconds", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(abortableFetch));
  const page = open();
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(page.view().status).toBe("unavailable");
});

it("never offers a script address as the download", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new Error("refused")));
  const page = open({ src: "javascript:alert(1)" });
  await eventually(() =>
    expect(page.view()).toEqual({ status: "unavailable", downloadHref: undefined }),
  );
});

it.each(["read", "grant"])("keeps the fallback after a %s failure", async (failure) => {
  const download = vi.fn(async () => ({ url: ticket, filename: "brief.pdf" }));
  if (failure === "grant") {
    download.mockRejectedValueOnce(new Error("File unavailable"));
  }
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", fetchMock);
  const page = open({
    src: "",
    sourceIdentity: "session-file:brief",
    file: { path: "brief.pdf", download },
  });
  await eventually(() => expect(page.view().status).toBe("unavailable"));
  expect(download).toHaveBeenCalledOnce();
  expect(fetchMock).toHaveBeenCalledTimes(failure === "read" ? 1 : 0);
});

it("previews local bytes without a request", async () => {
  stubPdfWorker();
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
  const page = open({
    src: "",
    sourceIdentity: "file:local",
    file: {
      path: "local.pdf",
      download: async () => ({ blob: new Blob(["%PDF-1.7 local"]), filename: "local.pdf" }),
    },
  });
  await eventually(() => expect(page.view().status).toBe("ready"));
  expect(fetchMock).not.toHaveBeenCalled();
});

it("retires the bytes on replacement and the pending grant on closure", async () => {
  const worker = stubPdfWorker();
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response("%PDF-1.7")));
  const pending = Promise.withResolvers<{ url: string; filename: string }>();
  const download = vi.fn(async (_signal: AbortSignal) => ({ url: ticket, filename: "brief.pdf" }));
  const page = open({
    src: "",
    sourceIdentity: "session-file:original",
    file: { path: "brief.pdf", download },
  });
  await eventually(() => expect(page.view().status).toBe("ready"));
  download.mockReturnValueOnce(pending.promise);
  page.update({
    sourceIdentity: "session-file:replacement",
    file: { path: "replacement.pdf", download },
  });
  expect(page.view().status).toBe("loading");
  await eventually(() => expect(download).toHaveBeenCalledTimes(2));
  expect(worker.revoked).toEqual([`blob:${location.origin}/pdf-1`]);
  page.close();
  expect(download.mock.calls[1]?.[0].aborted).toBe(true);
  pending.resolve({ url: ticket, filename: "replacement.pdf" });
  await Promise.resolve();
  expect(worker.urls).toHaveLength(1);
});

it.each(["unchanged", "changed", "failed", "identity"] as const)(
  "reads a renewed ticket without keeping a stale reader: %s",
  async (change) => {
    const worker = stubPdfWorker();
    const [first, second] = [1, 2].map((id) => `blob:${location.origin}/pdf-${id}`);
    const refreshed = Promise.withResolvers<Response>();
    const recovered = Promise.withResolvers<Response>();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("%PDF-1.7 original"))
      .mockReturnValueOnce(refreshed.promise)
      .mockReturnValueOnce(recovered.promise);
    vi.stubGlobal("fetch", fetchMock);
    const page = open({ sourceIdentity: "attachment:brief" });
    await eventually(() => expect(page.address()).toBe(first));
    page.update({
      src: "/renewed",
      sourceIdentity: change === "identity" ? "attachment:other" : "attachment:brief",
    });
    await eventually(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(page.address()).toBe(change === "identity" ? "loading" : first);
    refreshed.resolve(
      change === "failed"
        ? new Response("x", {
            headers: { "Content-Length": String(PDF_PREVIEW_MAX_BYTES + 1) },
          })
        : new Response(change === "changed" ? "%PDF-1.7 updated!" : "%PDF-1.7 original"),
    );
    if (change === "failed") {
      await eventually(() =>
        expect(page.view()).toEqual({ status: "unavailable", downloadHref: "/renewed" }),
      );
      expect(worker.revoked).toEqual([first]);
      page.update({ src: "/recovered" });
      TestBed.tick();
      expect(page.address()).toBe("loading");
      recovered.resolve(new Response("%PDF-1.7 original"));
      await eventually(() => expect(page.address()).toBe(second));
      expect(worker.workers).toHaveLength(2);
      return;
    }
    await eventually(() => expect(page.address()).toBe(change === "unchanged" ? first : second));
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    expect(worker.urls).toHaveLength(change === "unchanged" ? 1 : 2);
    expect(worker.revoked).toEqual(change === "unchanged" ? [] : [first]);
    expect(worker.workers).toHaveLength(change === "identity" ? 2 : 1);
  },
);

it("does not read again when equal values are published as a new object", async () => {
  stubPdfWorker();
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("%PDF-1.7"));
  vi.stubGlobal("fetch", fetchMock);
  const page = open({ sourceIdentity: "attachment:brief" });
  await eventually(() => expect(page.view().status).toBe("ready"));
  page.update({});
  TestBed.tick();
  expect(page.view().status).toBe("ready");
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("keeps the fallback when a worker is refused", async () => {
  vi.stubGlobal("Worker", function RefusedWorker() {
    throw new DOMException("Blocked", "SecurityError");
  });
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response("%PDF-1.7")));
  const page = open();
  await eventually(() =>
    expect(page.view()).toEqual({ status: "unavailable", downloadHref: ticket }),
  );
});
