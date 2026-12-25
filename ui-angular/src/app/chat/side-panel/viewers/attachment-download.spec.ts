import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { AttachmentSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createAttachmentDownload } from "./attachment-download";

const save = vi.hoisted(() => vi.fn());
beforeEach(() => {
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    save(this.download);
  });
});
afterEach(() => {
  save.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(read: NonNullable<AttachmentSidebarContent["download"]>) {
  const injector = createPageInjector();
  const content: AttachmentSidebarContent = {
    kind: "attachment",
    title: "report.zip",
    download: read,
  };
  const source = signal({ content, scope: {} });
  const download = createAttachmentDownload(source, { injector });
  TestBed.tick();
  return { injector, content, source, download };
}
const settled = () => new Promise((resolve) => setTimeout(resolve));

it("saves the file under its name, one request at a time", async () => {
  const bytes = Promise.withResolvers<Blob | null>();
  const read = vi.fn(() => bytes.promise);
  const { download } = mount(read);
  download.start();
  download.start();
  expect(read).toHaveBeenCalledOnce();
  expect(download.pending()).toBe(true);
  bytes.resolve(new Blob(["x"]));
  await settled();
  expect(save).toHaveBeenCalledExactlyOnceWith("report.zip");
  expect(download.pending()).toBe(false);
});

it("reports a file that is gone, and clears that with the next try", async () => {
  const read = vi.fn(async (): Promise<Blob | null> => null);
  const { download } = mount(read);
  download.start();
  await settled();
  expect(download.error()?.cause).toBeInstanceOf(Error);
  download.start();
  expect(download.error()).toBeNull();
});

it.each(["another scope", "its owner's end"])("drops a late file after %s", async (reason) => {
  const bytes = Promise.withResolvers<Blob | null>();
  let request: AbortSignal | undefined;
  const { injector, content, source, download } = mount((signal) => {
    request = signal;
    return bytes.promise;
  });
  download.start();
  if (reason === "another scope") {
    source.set({ content, scope: {} });
    TestBed.tick();
    expect(download.pending()).toBe(false);
  } else {
    injector.destroy();
  }
  expect(request?.aborted).toBe(true);
  bytes.resolve(new Blob(["x"]));
  await settled();
  expect(save).not.toHaveBeenCalled();
});
