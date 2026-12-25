import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { FileSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toastRecorder } from "../../../pages/chat/composer-state/testing/composer-page";
import { createFileCopy } from "./file-copy";
import { createFileDownload } from "./file-download";
import { createFileHtmlPreview } from "./file-html-preview";
import { createSourceFavicon } from "./source-favicon";
import { eventually, previewOwner } from "./testing/preview-page";

const file = (patch: Partial<FileSidebarContent> = {}): FileSidebarContent => ({
  kind: "file",
  path: "/work/page.html",
  name: "page.html",
  content: "<h1>File</h1>",
  ...patch,
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("file download", () => {
  type Answer = { url: string; filename: string } | null;
  const answer = { url: "/api/artifacts/download/connection/ticket", filename: "report.md" };

  it.each(["save", "error", "retire"])("releases its owner after %s", async (outcome) => {
    const bytes = Promise.withResolvers<Answer>();
    const events: string[] = [];
    const save = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => void events.push("save"));
    let signal: AbortSignal | undefined;
    const { injector, close } = previewOwner();
    const download = createFileDownload(
      {
        scopeKey: () => "reader",
        onStart: () => {
          events.push("start");
          return () => events.push("release");
        },
        download: (current) => {
          signal = current;
          events.push("request");
          return bytes.promise;
        },
      },
      { injector },
    );
    download.start();
    download.start();
    expect(events).toEqual(["start", "request"]);
    expect(download.pending()).toBe(true);
    if (outcome === "retire") {
      close();
      expect(signal?.aborted).toBe(true);
      expect(events).toEqual(["start", "request", "release"]);
    }
    if (outcome === "error") {
      bytes.reject(new Error("Download unavailable"));
    } else {
      bytes.resolve(answer);
    }
    await vi.waitFor(() => expect(events.at(-1)).toBe("release"));
    await bytes.promise.catch(() => {});
    expect(events).toEqual([
      "start",
      "request",
      ...(outcome === "save" ? ["save"] : []),
      "release",
    ]);
    expect(save).toHaveBeenCalledTimes(outcome === "save" ? 1 : 0);
    expect(download.pending()).toBe(false);
  });

  it("does not save bytes after the session or connection changed", async () => {
    const bytes = Promise.withResolvers<Answer>();
    const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const scope = signal("agent:main:one 1");
    const { injector } = previewOwner();
    const download = createFileDownload(
      { scopeKey: scope, download: () => bytes.promise },
      { injector },
    );
    download.start();
    scope.set("agent:main:one 2");
    bytes.resolve(answer);
    await vi.waitFor(() => expect(download.pending()).toBe(false));
    expect(save).not.toHaveBeenCalled();
  });

  it("reports a failure and can be retried", async () => {
    const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const toasts = toastRecorder();
    const request = vi
      .fn<() => Promise<Answer>>(async () => answer)
      .mockRejectedValueOnce(new Error("Download unavailable"));
    const { injector } = previewOwner();
    const download = createFileDownload(
      { scopeKey: () => "reader", download: request },
      { injector },
    );
    download.start();
    await vi.waitFor(() => expect(download.pending()).toBe(false));
    expect(toasts()).toEqual([
      expect.objectContaining({
        severity: "error",
        message: expect.stringContaining("Download unavailable"),
      }),
    ]);
    expect(save).not.toHaveBeenCalled();
    download.start();
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
  });
});

describe("file copy", () => {
  it("reports only the latest attempt of the open file, for a moment", async () => {
    vi.useFakeTimers();
    const results = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    const writeText = vi.fn<(text: string) => Promise<void>>();
    for (const { promise } of results) {
      writeText.mockReturnValueOnce(promise);
    }
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const content = signal(file());
    const { injector } = previewOwner();
    const copy = createFileCopy(content, { injector, currentText: () => "edited" });
    copy.copy("path");
    expect(writeText).toHaveBeenCalledWith("/work/page.html");
    results[0]!.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(copy.feedback()).toEqual({ path: "copied" });
    await vi.advanceTimersByTimeAsync(1500);
    expect(copy.feedback().path).toBeUndefined();
    copy.copy("contents");
    expect(writeText).toHaveBeenLastCalledWith("edited");
    content.set(file({ path: "/work/other.html" }));
    results[1]!.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(copy.feedback().contents).toBeUndefined();
  });
});

describe("html file preview", () => {
  const options = { runtime: { sessionKey: "agent:main:main" }, mode: "strict" } as const;

  it("starts in source at a line, and keeps the previewed text until it is shown again", () => {
    const content = signal(file({ line: 1 }));
    const text = signal("typed");
    const preview = createFileHtmlPreview(content, () => null, text);
    expect(preview.showing()).toBe(false);
    expect(preview.presentation(options)).toBeNull();
    preview.toggle();
    expect(preview.showing()).toBe(true);
    expect(preview.presentation(options)).toEqual({
      html: "typed",
      sourceIdentity: ["agent:main:main", "", "", "/work/page.html"].join("\0"),
      title: "page.html",
      embedSandboxMode: "strict",
      sessionFileSource: undefined,
    });
    text.set("typed more");
    expect(preview.presentation(options)?.html).toBe("typed");
    preview.showPreview();
    expect(preview.presentation(options)?.html).toBe("typed more");
    preview.discard("saved");
    expect(preview.presentation(options)?.html).toBe("saved");
  });

  it("starts over with another file, and shows no preview for other types", () => {
    const content = signal(file());
    const preview = createFileHtmlPreview(
      content,
      () => null,
      () => "typed",
    );
    expect(preview.presentation(options)?.html).toBe("<h1>File</h1>");
    preview.showSource();
    content.set(file({ path: "/work/next.html", content: "next" }));
    expect(preview.showing()).toBe(true);
    expect(preview.presentation(options)?.html).toBe("next");
    content.set(file({ path: "/work/next.ts", name: "next.ts" }));
    expect(preview.file()).toBeNull();
    expect(preview.showing()).toBe(false);
    expect(preview.presentation(options)).toBeNull();
  });
});

describe("source favicon", () => {
  it("shows a loaded icon and releases it with its card", async () => {
    const pending = Promise.withResolvers<string | null>();
    const fetcher = vi.fn(() => pending.promise);
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const { injector, close } = previewOwner();
    const favicon = createSourceFavicon(
      () => "https://held.test/page",
      () => fetcher,
      { injector },
    );
    await eventually(() => expect(fetcher).toHaveBeenCalledOnce());
    expect(favicon.url()).toBeNull();
    pending.resolve("blob:icon");
    await eventually(() => expect(favicon.url()).toBe("blob:icon"));
    favicon.imageFailed("blob:icon");
    expect(favicon.url()).toBeNull();
    close();
    expect(revoke).toHaveBeenCalledWith("blob:icon");
  });

  it("requests nothing after it was closed", async () => {
    const fetcher = vi.fn(async () => null);
    const { injector, close } = previewOwner();
    createSourceFavicon(
      () => "https://retired.test/page",
      () => fetcher,
      { injector },
    );
    close();
    TestBed.tick();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
