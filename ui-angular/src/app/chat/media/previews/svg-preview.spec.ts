import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSvgPreview, type SvgPreviewSource } from "./svg-preview";
import { abortableFetch, eventually, previewOwner } from "./testing/preview-page";

const svg = (name = "vector.svg") => `${window.location.origin}/${name}`;
let intersect: () => void;

beforeEach(() => {
  const observers = new Set<{ targets: Set<Element>; deliver: () => void }>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly entry;
      constructor(callback: IntersectionObserverCallback) {
        const targets = new Set<Element>();
        this.entry = {
          targets,
          deliver: () =>
            callback(
              // SAFETY: the preview reads only these fields.
              [...targets].map((target) => ({
                target,
                isIntersecting: true,
              })) as unknown as IntersectionObserverEntry[],
              this as unknown as IntersectionObserver,
            ),
        };
        observers.add(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.add(target);
      }
      unobserve(target: Element) {
        this.entry.targets.delete(target);
      }
      disconnect() {
        observers.delete(this.entry);
      }
    },
  );
  intersect = () => {
    TestBed.tick();
    for (const { deliver } of [...observers]) {
      deliver();
    }
    TestBed.tick();
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function stubUrls(...urls: string[]) {
  const create = vi
    .spyOn(URL, "createObjectURL")
    .mockImplementation(() => urls.shift() ?? "blob:extra");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  return { create, revoke };
}

function open(patch: Partial<SvgPreviewSource> = {}) {
  const { injector, close } = previewOwner();
  const source = signal<SvgPreviewSource>({ src: svg(), sourceIdentity: "", ...patch });
  const element = document.createElement("div");
  const onOpen = vi.fn<(url: string, release: () => void) => void>();
  const onMediaLoaded = vi.fn();
  const preview = createSvgPreview(source, {
    injector,
    element: () => element,
    onOpen,
    onMediaLoaded,
  });
  return {
    preview,
    close,
    onOpen,
    onMediaLoaded,
    update: (next: Partial<SvgPreviewSource>) =>
      source.update((current) => ({ ...current, ...next })),
  };
}

it("reads a near SVG and keeps its image while a viewer holds it", async () => {
  const urls = stubUrls("blob:svg-attachment");
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response("<svg/>"));
  vi.stubGlobal("fetch", fetchMock);
  const page = open();
  TestBed.tick();
  expect(fetchMock).not.toHaveBeenCalled();
  intersect();
  await eventually(() =>
    expect(page.preview.view()).toEqual({ status: "ready", url: "blob:svg-attachment" }),
  );
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
    svg(),
    expect.objectContaining({
      credentials: "same-origin",
      headers: { Accept: "image/svg+xml" },
      method: "GET",
    }),
  );
  expect((urls.create.mock.calls[0]?.[0] as Blob).type).toBe("image/svg+xml");
  page.preview.imageLoaded();
  expect(page.onMediaLoaded).toHaveBeenCalledOnce();
  page.preview.open();
  page.preview.open();
  page.close();
  const [first, second] = page.onOpen.mock.calls.map(([, release]) => release);
  expect(urls.revoke).not.toHaveBeenCalled();
  first!();
  first!();
  expect(urls.revoke).not.toHaveBeenCalled();
  second!();
  second!();
  expect(urls.revoke).toHaveBeenCalledExactlyOnceWith("blob:svg-attachment");
});

it.each([
  ["cross-origin", { src: "https://cdn.example/vector.svg" }],
  ["oversized", { sizeBytes: 256 * 1024 + 1 }],
])("never requests a %s SVG", async (_name, patch) => {
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
  const page = open(patch);
  intersect();
  await eventually(() => expect(page.preview.view().status).toBe("failed"));
  expect(fetchMock).not.toHaveBeenCalled();
  expect(page.onMediaLoaded).toHaveBeenCalledOnce();
});

it("stops an SVG that streams more than its limit", async () => {
  const cancel = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        new ReadableStream({
          start: (controller) => controller.enqueue(new Uint8Array(256 * 1024 + 1)),
          cancel,
        }),
      ),
    ),
  );
  const page = open();
  intersect();
  await eventually(() => expect(page.preview.view().status).toBe("failed"));
  expect(cancel).toHaveBeenCalledOnce();
});

it("fails after ten seconds and after an image that cannot be decoded", async () => {
  vi.useFakeTimers();
  const urls = stubUrls("blob:broken-svg");
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockImplementationOnce(abortableFetch)
      .mockResolvedValueOnce(new Response("<svg><broken")),
  );
  const page = open();
  intersect();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(page.preview.view().status).toBe("failed");
  page.update({ src: svg("broken.svg") });
  expect(page.preview.view().status).toBe("loading");
  intersect();
  await vi.advanceTimersByTimeAsync(0);
  page.preview.imageFailed("blob:another");
  expect(page.preview.view().status).toBe("ready");
  page.preview.imageFailed("blob:broken-svg");
  expect(page.preview.view().status).toBe("failed");
  expect(page.onMediaLoaded).toHaveBeenCalledTimes(2);
  page.close();
  expect(urls.revoke).toHaveBeenCalledExactlyOnceWith("blob:broken-svg");
});

it("aborts a replaced read without allocating its late result", async () => {
  const urls = stubUrls("blob:current-preview");
  const requests = [Promise.withResolvers<Response>(), Promise.withResolvers<Response>()];
  const fetchMock = vi.fn<typeof fetch>();
  for (const { promise } of requests) {
    fetchMock.mockReturnValueOnce(promise);
  }
  vi.stubGlobal("fetch", fetchMock);
  const page = open({ src: svg("previous.svg") });
  intersect();
  expect(fetchMock).toHaveBeenCalledOnce();
  page.update({ src: svg("current.svg") });
  intersect();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  requests[0]!.resolve(new Response("<svg/>"));
  requests[1]!.resolve(new Response("<svg/>"));
  await eventually(() =>
    expect(page.preview.view()).toEqual({ status: "ready", url: "blob:current-preview" }),
  );
  expect(urls.create).toHaveBeenCalledOnce();
  page.close();
  expect(urls.revoke).toHaveBeenCalledExactlyOnceWith("blob:current-preview");
});
