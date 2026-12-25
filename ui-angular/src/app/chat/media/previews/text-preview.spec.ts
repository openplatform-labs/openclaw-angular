import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { afterEach, expect, it, vi } from "vitest";
import { abortableFetch, eventually, previewOwner } from "./testing/preview-page";
import {
  createLinkedFileChoice,
  createTextPreview,
  type TextPreviewContent,
  type TextPreviewSource,
} from "./text-preview";

const ticket = "/__openclaw__/assistant-media?mediaTicket=text-preview";
const LIMIT = 256 * 1024;

function open(patch: Partial<TextPreviewSource> = {}, canBrowseFiles?: () => boolean) {
  const { injector, close } = previewOwner();
  const source = signal<TextPreviewSource>({
    src: ticket,
    sourceIdentity: "",
    label: "notes.txt",
    mimeType: "text/plain",
    embedSandboxMode: "scripts",
    ...patch,
  });
  const preview = createTextPreview(source, { injector, canBrowseFiles });
  const ready = () => {
    const view = preview.view();
    if (view.status !== "ready") {
      throw new Error(`Expected a ready preview, got ${view.status}`);
    }
    return view;
  };
  return {
    preview,
    close,
    ready,
    update: (next: Partial<TextPreviewSource>) =>
      source.update((current) => ({ ...current, ...next })),
    content: <K extends TextPreviewContent["kind"]>(kind: K) => {
      const { content } = ready();
      expect(content.kind).toBe(kind);
      return content as Extract<TextPreviewContent, { kind: K }>;
    },
  };
}

function stubFetch(...answers: (string | Response | Promise<Response>)[]) {
  const mock = vi.fn<typeof fetch>();
  for (const answer of answers) {
    mock.mockImplementationOnce(async () =>
      typeof answer === "string" ? new Response(answer) : answer,
    );
  }
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([
  ["notes.txt", "text/plain", "Pasted notes 🦞\n  preserve indentation\n<script>x</script>\n"],
  ["settings.json", "application/json", '{"ready":true}\n'],
  ["report.pdf", "text/plain", "Text despite the PDF extension"],
  ["empty.txt", "", ""],
])("shows %s as literal text", async (label, mimeType, text) => {
  const fetchMock = stubFetch(text);
  const page = open({ label, mimeType });
  expect(page.preview.view().status).toBe("loading");
  await eventually(() => expect(page.ready().text).toBe(text));
  expect(page.content("text")).toEqual({ kind: "text" });
  expect(page.preview.sourceToggle()).toBeNull();
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(url).toBe(ticket);
  expect(init).toMatchObject({ credentials: "same-origin", redirect: "error" });
  expect(new Headers(init?.headers).has("Authorization")).toBe(false);
});

it("shows CSV as a table with a raw text view", async () => {
  const text = "Rank,PR\n1,188791";
  stubFetch(text);
  const page = open({ label: "queue.csv", mimeType: "text/csv" });
  await eventually(() => page.content("csv"));
  expect(page.content("csv")).toEqual({
    kind: "csv",
    header: ["Rank", "PR"],
    rows: [["1", "188791"]],
  });
  expect(page.preview.sourceToggle()).toMatchObject({ pressed: false });
  page.preview.toggleSource();
  expect(page.content("text")).toEqual({ kind: "text" });
  expect(page.preview.sourceToggle()).toMatchObject({ pressed: true });
});

it("keeps the first record as data when the type declares no header", async () => {
  stubFetch("Alice,42\nBob,17");
  const page = open({ label: "names.csv", mimeType: 'text/csv; charset=utf-8; Header="absent"' });
  await eventually(() =>
    expect(page.content("csv")).toEqual({
      kind: "csv",
      header: null,
      rows: [
        ["Alice", "42"],
        ["Bob", "17"],
      ],
    }),
  );
});

it("opens a malformed CSV as text without a preview toggle", async () => {
  stubFetch('part,qty\r\n"12"x,2');
  const page = open({ label: "wide.csv", mimeType: "text/csv" });
  await eventually(() => page.content("text"));
  expect(page.preview.sourceToggle()).toBeNull();
});

it.each([
  { label: "notes.md", mimeType: "text/markdown; charset=utf-8" },
  { label: "notes.markdown", mimeType: "application/octet-stream" },
  { label: "notes.csv", mimeType: "Text/X-Markdown; charset=UTF-8" },
])("renders Markdown $label ($mimeType) inert", async ({ label, mimeType }) => {
  const text =
    "# שלום\n\n<script>alert(1)</script>\n\n[unsafe](javascript:alert(1))\n\n![tracking](https://example.com/tracking.png)\n";
  stubFetch(text);
  const page = open({ label, mimeType }, () => true);
  await eventually(() => page.content("markdown"));
  expect(page.ready().direction).toBe("rtl");
  const { options } = page.content("markdown");
  expect(options).toEqual({
    mode: "document",
    remoteImages: false,
    codeBlockInteraction: "interactive",
    documentFileLinks: "select",
  });
  const article = document.createElement("article");
  article.innerHTML = String(toSanitizedMarkdownHtml(text, options));
  expect(article.querySelector("h1")?.textContent).toBe("שלום");
  expect(article.querySelector("script, iframe, img, [onclick], [onerror]")).toBeNull();
  expect(article.querySelector('a[href^="javascript:"]')).toBeNull();
});

it("previews HTML in the sandbox and keeps its exact source", async () => {
  const text = "\ufeff<!doctype html>\r\n<h1>Rendered page</h1>\n";
  stubFetch(text);
  const page = open({ label: "page.HTM", mimeType: "application/octet-stream" });
  await eventually(() =>
    expect(page.content("html")).toEqual({
      kind: "html",
      html: {
        html: text,
        sourceIdentity: ticket,
        title: "page.HTM",
        embedSandboxMode: "scripts",
      },
      source: false,
    }),
  );
  page.preview.toggleSource();
  expect(page.content("html").source).toBe(true);
  page.update({ embedSandboxMode: "strict" });
  expect(page.content("html").html.embedSandboxMode).toBe("strict");
});

it("allows 2 MiB for HTML and 256 KiB for the same file as plain text", async () => {
  const text = "x".repeat(LIMIT + 1);
  const fetchMock = stubFetch(text);
  const page = open({
    label: "page.html",
    mimeType: "text/html",
    sourceIdentity: "retained",
    sizeBytes: text.length,
  });
  await eventually(() => expect(page.ready().text).toBe(text));
  page.update({ plainText: true });
  await eventually(() => expect(page.preview.view()).toMatchObject({ status: "failed" }));
  expect(page.preview.view()).toMatchObject({ message: expect.stringContaining("256 KiB") });
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("does not request a text file whose stated size is over the limit", async () => {
  const fetchMock = stubFetch();
  const page = open({ sizeBytes: LIMIT + 1 });
  await eventually(() => expect(page.preview.canRetry()).toBe(true));
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each([
  ["invalid UTF-8", new Uint8Array([0xff])],
  ["a binary file", new Uint8Array([0x61, 0x00, 0x62])],
])("refuses %s", async (_name, bytes) => {
  stubFetch(new Response(bytes));
  const page = open();
  await eventually(() => expect(page.preview.view().status).toBe("failed"));
});

it("gives up after ten seconds and reads again on retry", async () => {
  vi.useFakeTimers();
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockImplementationOnce(abortableFetch)
    .mockResolvedValueOnce(new Response("Recovered"));
  vi.stubGlobal("fetch", fetchMock);
  const page = open();
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(page.preview.view().status).toBe("failed");
  page.preview.retry();
  expect(page.preview.view().status).toBe("loading");
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(0);
  expect(page.ready().text).toBe("Recovered");
});

it("waits for an address", async () => {
  const fetchMock = stubFetch("Ready text");
  const page = open({ src: "" });
  TestBed.tick();
  expect(page.preview.view().status).toBe("loading");
  expect(page.preview.canRetry()).toBe(false);
  expect(fetchMock).not.toHaveBeenCalled();
  page.update({ src: "/notes.txt" });
  await eventually(() => expect(page.ready().text).toBe("Ready text"));
});

it.each(["same", "different"])(
  "aborts a superseded read for the %s identity and never shows its late content",
  async (identity) => {
    const old = Promise.withResolvers<Response>();
    const fetchMock = stubFetch(old.promise, "Current file");
    const page = open({ sourceIdentity: "attachment:notes" });
    await eventually(() => expect(fetchMock).toHaveBeenCalledOnce());
    page.update({
      src: "/next.txt",
      sourceIdentity: identity === "same" ? "attachment:notes" : "attachment:next",
    });
    await eventually(() => expect(page.ready().text).toBe("Current file"));
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    old.resolve(new Response("Old file"));
    await Promise.resolve();
    TestBed.tick();
    expect(page.ready().text).toBe("Current file");
  },
);

it("keeps the content while a renewed ticket is read, but not after that read failed", async () => {
  const refreshed = Promise.withResolvers<Response>();
  const recovered = Promise.withResolvers<Response>();
  stubFetch("Original", refreshed.promise, recovered.promise);
  const page = open({ sourceIdentity: "attachment:notes" });
  await eventually(() => expect(page.ready().text).toBe("Original"));
  page.update({ src: "/renewed" });
  TestBed.tick();
  expect(page.ready().text).toBe("Original");
  refreshed.resolve(new Response("Temporarily unavailable", { status: 503 }));
  await eventually(() => expect(page.preview.view().status).toBe("failed"));
  page.update({ src: "/recovered" });
  TestBed.tick();
  expect(page.preview.view().status).toBe("loading");
  recovered.resolve(new Response("Original"));
  await eventually(() => expect(page.ready().text).toBe("Original"));
});

it("drops the content and the raw view at once when another file is shown", async () => {
  stubFetch("# One", "# Two");
  const page = open({ label: "one.md", sourceIdentity: "one" });
  await eventually(() => page.content("markdown"));
  page.preview.toggleSource();
  page.content("text");
  page.update({ label: "two.md", sourceIdentity: "two", src: "/two.md" });
  expect(page.preview.view().status).toBe("loading");
  await eventually(() => page.content("markdown"));
  expect(page.ready().text).toBe("# Two");
});

it("aborts the read of a closed preview", async () => {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(abortableFetch);
  vi.stubGlobal("fetch", fetchMock);
  const page = open();
  await eventually(() => expect(fetchMock).toHaveBeenCalledOnce());
  page.close();
  expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
});

it("asks before Files opens for a relative link", () => {
  const text = "[Report](snapshot-2/dependencies.csv?download=1)\n\n[Web](https://example.com)";
  const article = document.createElement("article");
  article.innerHTML = String(
    toSanitizedMarkdownHtml(text, { mode: "document", documentFileLinks: "select" }),
  );
  document.body.append(article);
  const browse = vi.fn();
  const choice = createLinkedFileChoice(() => browse);
  article.addEventListener("click", (event) => {
    choice.select(event);
    event.preventDefault();
  });
  article.addEventListener("keydown", (event) => choice.select(event));
  const [link, web] = article.querySelectorAll("a");
  expect(link!.getAttribute("href")).toBeNull();
  web!.click();
  expect(choice.path()).toBeNull();
  link!.click();
  expect(choice.path()).toBe("snapshot-2/dependencies.csv");
  expect(browse).not.toHaveBeenCalled();
  choice.cancel();
  expect(choice.path()).toBeNull();
  expect(document.activeElement).toBe(link);
  const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  link!.dispatchEvent(enter);
  expect(enter.defaultPrevented).toBe(true);
  choice.browse();
  expect(browse).toHaveBeenCalledOnce();
  expect(choice.path()).toBeNull();
  article.remove();
});
