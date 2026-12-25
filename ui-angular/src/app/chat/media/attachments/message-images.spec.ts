import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { resolveAssistantAttachmentAvailability } from "@ui/pages/chat/components/chat-message-attachment-availability.ts";
import {
  releaseChatMediaResourceOwner,
  type ImageBlock,
  type ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createLightboxGallery,
  type LightboxGallery,
} from "../../../shared/lightbox/lightbox-gallery";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";
import { MessageImages } from "./message-images";
import {
  advance,
  button,
  eventually,
  flush,
  imageResponse,
  managedSource,
  mountView,
  named,
  required,
  stubFetch,
  stubObjectUrls,
  stubViewport,
  ticketResponse,
} from "./testing/attachment-page";

const PIXEL = "data:image/png;base64,cG5n";
const localSource = () => `/tmp/${crypto.randomUUID()}.png`;

let viewport: ReturnType<typeof stubViewport>;
let presented = signal(true);
let releases: Set<() => void>;

beforeEach(() => {
  vi.useFakeTimers();
  viewport = stubViewport();
  presented = signal(true);
  releases = new Set();
  stubObjectUrls();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: TranscriptRowContext,
        useValue: {
          key: signal("row"),
          presented,
          messageElementRef: () => () => undefined,
          onDisconnect: (release: () => void) => {
            releases.add(release);
            return () => void releases.delete(release);
          },
        } satisfies TranscriptRowContext,
      },
    ],
  });
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function draw(images: ImageBlock[], options: ImageRenderOptions = {}) {
  const view = mountView(MessageImages, { images, options });
  const { element } = view;
  return {
    ...view,
    image: () => element.querySelector<HTMLImageElement>("img.chat-message-image"),
    images: () => [...element.querySelectorAll<HTMLImageElement>("img.chat-message-image")],
    named: (alt: string) => element.querySelector<HTMLImageElement>(`img[alt="${alt}"]`),
    tile: () => button(element, ".chat-message-image-button"),
    redraw: (next: ImageBlock[], settings: ImageRenderOptions = options) =>
      view.set({ images: next, options: settings }),
  };
}

const showAll = () => {
  for (const { show } of [...viewport.observations]) {
    show();
  }
};
const fail = async (image: HTMLImageElement) => {
  image.dispatchEvent(new Event("error"));
  await flush();
};

async function loadFirst(view: ReturnType<typeof draw>) {
  viewport.observations[0]?.show();
  await advance(0);
  const image = required(view.image(), "the picture");
  Object.defineProperties(image, { naturalWidth: { value: 20 }, complete: { value: true } });
  image.dispatchEvent(new Event("load"));
  await flush();
  return image;
}

const viewportSize = (width: number, height: number, ratio: number) => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("devicePixelRatio", ratio);
};

describe("reading the pictures of a message", () => {
  it("waits for a live session, apart from bytes that are already here", async () => {
    const fetchMock = stubFetch(imageResponse);
    const remote = "https://images.example.test/saved.png";
    const images = [{ url: managedSource() }, { url: remote }, { url: PIXEL }];
    const view = draw(images, { authToken: "saved-token", mediaReadAllowed: false });
    showAll();
    await advance(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(view.images().map((image) => image.getAttribute("src"))).toEqual([PIXEL]);
    view.redraw(images, { authToken: "saved-token", mediaReadAllowed: true });
    await flush();
    showAll();
    await advance(0);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(view.element.querySelector(`img[src="${remote}"]`)).not.toBeNull();
  });

  it.each(["render", "click"] as const)(
    "does not repeat a retry that %s already made",
    async (trigger) => {
      const images = [{ url: managedSource() }];
      const fetchMock = stubFetch(() => new Response(null, { status: 503 }));
      const view = draw(images);
      viewport.observations[0]?.show();
      await advance(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      if (trigger === "render") {
        vi.setSystemTime(Date.now() + 5_000);
        view.redraw([...images], {});
      } else {
        const retry = named(view.element, "Retry");
        expect(retry.textContent?.trim()).toBe("Retry");
        retry.click();
      }
      await advance(0);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await advance(10_000);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it("shows a card for a picture that the browser cannot draw, and tries it again", async () => {
    stubFetch(() => Response.json({ available: true }));
    const remote = {
      url: "https://images.example.test/missing.png",
      alt: "Remote image",
      fileName: "remote.png",
    };
    const local = { url: localSource(), alt: "Local image" };
    const view = draw([remote, local]);
    showAll();
    await advance(0);
    await fail(required(view.named("Local image"), "the local picture"));
    expect(view.named("Local image")).toBeNull();
    const first = required(view.named("Remote image"), "the remote picture");
    expect(first.getAttribute("src")).toBe(remote.url);
    await fail(first);
    expect(view.named("Remote image")).toBeNull();
    expect(
      view.element.querySelector(".chat-image-frame--compact .chat-assistant-attachment-card")
        ?.textContent,
    ).toContain("Couldn’t load this image. Try again.");
    vi.useRealTimers();
    // Only the file of the gateway can be saved.
    await eventually(() =>
      expect(view.element.querySelectorAll(".chat-image-action")).toHaveLength(1),
    );
    const [remoteFrame, localFrame] = view.element.querySelectorAll(".chat-image-frame");
    expect(remoteFrame?.querySelector(".chat-image-action")).toBeNull();
    expect(localFrame?.querySelector(".chat-image-action")).not.toBeNull();
    expect(named(view.element, "Retry Local image").textContent?.trim()).toBe("Retry");
    named(view.element, "Retry remote.png").click();
    await flush();
    const again = required(view.named("Remote image"), "the picture after the retry");
    expect(again).not.toBe(first);
    expect(again.getAttribute("src")).toBe(remote.url);
    await fail(again);
    const replacement = { ...remote, url: "https://images.example.test/replacement.png" };
    view.redraw([replacement, local]);
    await flush();
    viewport.observations.at(-1)?.show();
    await flush();
    expect(view.element.querySelectorAll(".chat-assistant-attachment-card")).toHaveLength(1);
    expect(view.named("Remote image")?.getAttribute("src")).toBe(replacement.url);
  });

  it.each(["assistant", "managed", "omitted", "aliases"] as const)(
    "waits for the viewport and reads one source of %s pictures once",
    async (kind) => {
      const source = kind === "assistant" ? localSource() : managedSource();
      const image: ImageBlock =
        kind === "omitted"
          ? { artifactId: crypto.randomUUID() }
          : { url: source, artifactId: crypto.randomUUID() };
      const alias: ImageBlock =
        kind === "aliases" ? { ...image, url: `${source}?mediaTicket=historical` } : image;
      const fetchMock = stubFetch((_url, init) => {
        if (kind === "assistant") {
          return Response.json({ available: true });
        }
        const headers = new Headers(init?.headers);
        expect(headers.has("Authorization")).toBe(false);
        expect(headers.has("x-openclaw-requester-session-key")).toBe(false);
        return imageResponse();
      });
      const resolveArtifactDownload = vi.fn(async () => ({
        url: kind === "omitted" || kind === "aliases" ? PIXEL : source,
      }));
      const options = {
        sessionKey: "agent:main:main",
        authToken: "must-not-be-forwarded",
        resolveArtifactDownload,
      };
      const view = draw([image, alias], options);
      const calls = kind === "assistant" ? 0 : 1;
      expect(fetchMock).not.toHaveBeenCalled();
      expect(resolveArtifactDownload).not.toHaveBeenCalled();
      expect(view.images()).toHaveLength(0);
      showAll();
      await advance(0);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(resolveArtifactDownload).toHaveBeenCalledTimes(calls);
      expect(view.images()).toHaveLength(2);
      view.redraw([alias, image], { ...options });
      await advance(0);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(resolveArtifactDownload).toHaveBeenCalledTimes(calls);
      expect(new Set(view.images().map(({ src }) => src)).size).toBe(1);
    },
  );

  it("asks for a signed address again without the credentials of the gateway", async () => {
    const source = managedSource();
    const ticketed = `${source}?mediaTicket=signed`;
    const resolveArtifactDownload = vi.fn(async () => ({ url: ticketed }));
    const fetchMock = stubFetch(imageResponse).mockResolvedValueOnce(
      new Response(null, { status: 503 }),
    );
    const view = draw([{ url: source, artifactId: crypto.randomUUID() }], {
      sessionKey: "agent:main:main",
      authToken: "must-not-be-forwarded",
      resolveArtifactDownload,
    });
    viewport.observations[0]?.show();
    await advance(0);
    await advance(5_000);
    expect(resolveArtifactDownload).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe(`${ticketed.replace("/full?", "/thumbnail?")}&v=5&width=480`);
      const headers = new Headers(init?.headers);
      expect(headers.has("Authorization")).toBe(false);
      expect(headers.has("x-openclaw-requester-session-key")).toBe(false);
    }
    expect(view.image()?.getAttribute("src")).toMatch(/^blob:/u);
  });

  it("keeps the session of each artifact apart", async () => {
    const artifactId = crypto.randomUUID();
    const resolveArtifactDownload = vi.fn<
      NonNullable<ImageRenderOptions["resolveArtifactDownload"]>
    >(async () => ({ url: PIXEL, blob: new Blob(["png"], { type: "image/png" }) }));
    const view = draw(
      ["agent:main:first", "agent:main:second"].map((key) => ({
        artifactId,
        url: `/api/chat/media/outgoing/${encodeURIComponent(key)}/fixture/full`,
      })),
      { sessionKey: "agent:main:main", resolveArtifactDownload },
    );
    showAll();
    await advance(0);
    expect(resolveArtifactDownload.mock.calls.map(([{ sessionKey }]) => sessionKey)).toEqual([
      "agent:main:first",
      "agent:main:second",
    ]);
    expect(new Set(view.images().map(({ src }) => src)).size).toBe(2);
  });

  it("starts on focus, keeps the button, and opens nothing before the picture is there", async () => {
    const metadata = Promise.withResolvers<Response>();
    const fetchMock = stubFetch(() => metadata.promise);
    const onOpenImage = vi.fn();
    const view = draw([{ url: localSource() }], { onOpenImage });
    const tile = view.tile();
    expect(tile.disabled).toBe(false);
    expect(tile.getAttribute("aria-disabled")).toBe("true");
    expect(fetchMock).not.toHaveBeenCalled();
    tile.focus();
    await flush();
    expect(fetchMock).toHaveBeenCalledOnce();
    tile.click();
    expect(onOpenImage).not.toHaveBeenCalled();
    metadata.resolve(Response.json({ available: true }));
    await advance(0);
    expect(view.tile()).toBe(tile);
    expect(document.activeElement).toBe(tile);
    expect(tile.hasAttribute("aria-disabled")).toBe(false);
    tile.click();
    expect(onOpenImage).toHaveBeenCalledOnce();
  });

  it("ignores the place of a replaced picture, and reads nothing after its end", async () => {
    const artifact = Promise.withResolvers<{ url: string }>();
    const resolveArtifactDownload = vi.fn(() => artifact.promise);
    const fetchMock = stubFetch(imageResponse);
    const second = managedSource();
    const options = { resolveArtifactDownload };
    const view = draw([{ url: managedSource(), artifactId: "first" }], options);
    const stale = required(viewport.observations[0], "the first place");
    view.redraw([{ url: second, artifactId: "second" }]);
    await flush();
    stale.show();
    expect(resolveArtifactDownload).not.toHaveBeenCalled();
    viewport.in(view.element).show();
    await flush();
    expect(resolveArtifactDownload).toHaveBeenCalledOnce();
    view.remove();
    artifact.resolve({ url: second });
    await advance(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(releases.size).toBe(0);
  });
});

describe("pictures that were already loaded", () => {
  it.each(["assistant remount", "managed remount", "assistant row that comes back"] as const)(
    "come back without another wait: %s",
    async (mode) => {
      const managed = mode === "managed remount";
      const source = managed ? managedSource() : localSource();
      const fetchMock = stubFetch(() => (managed ? imageResponse() : ticketResponse()));
      const images = [{ url: source, fileName: "Screenshot.png" }];
      let view = draw(images);
      const loaded = await loadFirst(view);
      const src = loaded.getAttribute("src");
      if (mode === "assistant row that comes back") {
        presented.set(false);
        await flush();
        expect(loaded.parentNode).toBeNull();
        presented.set(true);
        await flush();
      } else {
        view.remove();
        await flush();
        view = draw(images);
      }
      expect(view.element.querySelector(".chat-image-skeleton")).toBeNull();
      expect(view.image()?.getAttribute("src")).toBe(src);
      if (!managed) {
        expect(view.image()).toBe(loaded);
      }
      expect(fetchMock).toHaveBeenCalledOnce();
    },
  );

  it.each([
    "authToken",
    "sessionKey",
    "agentId",
    "connectionEpoch",
    "resourceBasePath",
    "policyKey",
    "expiry",
  ] as const)("are not used again after %s changed", async (change) => {
    const fetchMock = stubFetch(() => ticketResponse());
    const images = [{ url: localSource(), fileName: "Screenshot.png" }];
    const options: ImageRenderOptions = {
      authToken: "before",
      sessionKey: "before",
      agentId: "before",
      connectionEpoch: 1,
      resourceBasePath: "/before",
      policyKey: "before",
    };
    const first = draw(images, options);
    const loaded = await loadFirst(first);
    first.remove();
    await flush();
    expect(loaded.parentNode).toBeNull();
    if (change === "expiry") {
      await advance(300_001);
    }
    const next =
      change === "expiry"
        ? options
        : { ...options, [change]: change === "connectionEpoch" ? 2 : "after" };
    const view = draw(images, next);
    await flush();
    expect(view.image()).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
    viewport.in(view.element).show();
    await advance(0);
    expect(view.image()).not.toBe(loaded);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stay while their row is only kept, and leave with the message of the gateway", async () => {
    const fetchMock = stubFetch(() => ticketResponse());
    const view = draw([{ url: PIXEL }]);
    const original = required(view.image(), "the picture");
    for (const value of [false, true, false]) {
      presented.set(value);
      await flush();
      expect(view.image()).toBe(original);
    }
    view.redraw([{ url: managedSource() }]);
    await advance(0);
    expect(view.image()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    view.remove();
    expect(releases.size).toBe(0);
  });
});

describe("the availability of a local picture", () => {
  const size = { width: 1200, height: 800 };
  const open = async (source: string, options: ImageRenderOptions) => {
    const view = draw([{ url: source, ...size }], options);
    await flush();
    viewport.in(view.element).show();
    await advance(0);
    return view;
  };

  it("belongs to its message", async () => {
    const source = localSource();
    const fetchMock = stubFetch()
      .mockResolvedValueOnce(ticketResponse("readable-ticket", 60_000))
      .mockResolvedValueOnce(
        Response.json({ available: false, reason: "Message unavailable", retryable: false }),
      );
    const session = { sessionKey: "agent:main:shared-source" };
    const readable = await open(source, { ...session, messageId: "readable" });
    expect(readable.image()?.getAttribute("src")).toContain("mediaTicket=readable-ticket");
    const missing = await open(source, { ...session, messageId: "missing" });
    expect(missing.image()).toBeNull();
    expect(
      missing.element.querySelector(".chat-assistant-attachment-card--blocked"),
    ).not.toBeNull();
    expect(readable.image()?.getAttribute("src")).toContain("mediaTicket=readable-ticket");
    expect(
      fetchMock.mock.calls.map(([url]) =>
        new URL(String(url), window.location.origin).searchParams.get("messageId"),
      ),
    ).toEqual(["readable", "missing"]);
  });

  it("does not take a late renewal over a retry", async () => {
    const start = Date.parse("2026-09-19T12:00:00Z");
    vi.setSystemTime(start);
    const source = localSource();
    const retried = Promise.withResolvers<Response>();
    let renewal: AbortSignal | undefined;
    const fetchMock = stubFetch(() => retried.promise)
      .mockResolvedValueOnce(ticketResponse("original", 60_000))
      .mockImplementationOnce(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            renewal = init?.signal ?? undefined;
            renewal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
          }),
      );
    const options = { sessionKey: "renewal-retry-proof", agentId: "main" };
    const first = await open(source, options);
    expect(first.image()?.getAttribute("src")).toContain("mediaTicket=original");
    vi.setSystemTime(start + 59_000);
    first.redraw([{ url: source, ...size }], { ...options });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.setSystemTime(start + 60_001);
    const second = draw([{ url: source, ...size }], options);
    await flush();
    viewport.observations.at(-1)?.show();
    await flush();
    button(second.element, ".chat-assistant-attachment-card__retry").click();
    expect(renewal?.aborted).toBe(true);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(resolveAssistantAttachmentAvailability(source, options).status).toBe("checking");
    expect(second.element.querySelector(".chat-assistant-attachment-card__retry")).toBeNull();
    retried.resolve(ticketResponse("retry-success", 60_000));
    await advance(0);
    for (const view of [first, second]) {
      expect(view.image()?.getAttribute("src")).toContain("mediaTicket=retry-success");
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("opening a picture", () => {
  it("loads a neighbour only when the person goes to it", async () => {
    const fetchMock = stubFetch(imageResponse);
    const onOpenImage = vi.fn<(item: ImageLightboxItem) => void>();
    const view = draw([{ url: PIXEL }, { url: managedSource() }], { onOpenImage });
    view.tile().click();
    expect(fetchMock).not.toHaveBeenCalled();
    const gallery = required(onOpenImage.mock.calls[0]?.[0].gallery, "the gallery");
    const neighbour = await required(gallery.items[1], "the neighbour")(true);
    expect(neighbour?.src).toMatch(/^blob:/u);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(view.images()).toHaveLength(1);
    neighbour?.release?.();
  });

  it("keeps the larger picture of the lightbox while the tile is drawn anew", async () => {
    viewportSize(390, 844, 1);
    const display = Promise.withResolvers<{ url: string; blob: Blob }>();
    const resolveArtifactDownload = vi.fn<
      NonNullable<ImageRenderOptions["resolveArtifactDownload"]>
    >(async ({ previewWidth }) =>
      previewWidth === 960
        ? display.promise
        : { url: "/thumbnail", blob: new Blob(["inline"], { type: "image/png" }) },
    );
    const onOpenImage = vi.fn<(item: ImageLightboxItem) => void>();
    const image = { artifactId: crypto.randomUUID(), alt: "Artifact-only screenshot" };
    const options = { sessionKey: "main", resolveArtifactDownload, onOpenImage };
    const view = draw([image], options);
    viewport.observations[0]?.show();
    await advance(0);
    const inline = required(view.image(), "the picture");
    const preview = inline.getAttribute("src");
    view.tile().click();
    const opened = required(onOpenImage.mock.calls[0]?.[0], "the opened picture");
    expect(opened.src).toBe(preview);
    const pending = opened.loadDisplayImage?.();
    await advance(0);
    expect(resolveArtifactDownload.mock.calls.map(([{ previewWidth }]) => previewWidth)).toEqual([
      480, 960,
    ]);
    const reading = resolveArtifactDownload.mock.calls[1]?.[1];
    view.redraw([{ ...image }], { ...options });
    await flush();
    view.tile().click();
    await advance(0);
    expect(reading?.aborted).toBe(false);
    expect(view.image()).toBe(inline);
    expect(inline.getAttribute("src")).toBe(preview);
    expect(resolveArtifactDownload).toHaveBeenCalledTimes(2);
    display.resolve({ url: "/display", blob: new Blob(["viewer"], { type: "image/png" }) });
    const rendition = await pending;
    expect(rendition?.src).toMatch(/^blob:/u);
    expect(rendition?.src).not.toBe(preview);
    expect((await opened.loadDisplayImage?.())?.src).toBe(rendition?.src);
    expect(resolveArtifactDownload).toHaveBeenCalledTimes(2);
  });

  it.each([
    [390, 400, 1, 480, 480],
    [390, 844, 1, 480, 960],
    [390, 844, 2, 960, 1920],
    [1440, 900, 1, 480, 1920],
  ])(
    "reads fitting sizes at %s × %s / %s, and the original only for a download",
    async (width, height, ratio, inline, display) => {
      viewportSize(width, height, ratio);
      const artifactId = `artifact_transcript_image_${crypto.randomUUID()}`;
      const full = new Blob(["original"], { type: "image/jpeg" });
      const thumbnail = new Blob(["thumbnail"], { type: "image/png" });
      const resolveArtifactDownload = vi.fn(async ({ variant }: { variant?: string }) =>
        variant === "full"
          ? { url: "/original", blob: full }
          : { url: "/thumbnail", blob: thumbnail },
      );
      const onOpenImage = vi.fn<(item: ImageLightboxItem) => void>();
      const view = draw([{ artifactId }], {
        sessionKey: "main",
        resolveArtifactDownload,
        onOpenImage,
      });
      viewport.observations[0]?.show();
      await advance(0);
      const request = (patch: object) => [
        { sessionKey: "main", artifactId, ...patch },
        expect.any(AbortSignal),
      ];
      expect(resolveArtifactDownload.mock.calls).toEqual([
        request({ variant: "thumbnail", previewWidth: inline }),
      ]);
      view.tile().click();
      const opened = required(onOpenImage.mock.calls[0]?.[0], "the opened picture");
      expect(opened.src).toBe(view.image()?.getAttribute("src"));
      const rendition = await opened.loadDisplayImage?.();
      expect(resolveArtifactDownload.mock.lastCall).toEqual(
        request({ variant: "thumbnail", previewWidth: display }),
      );
      expect(await rendition?.readOriginalBlob?.()).toBe(full);
      expect(resolveArtifactDownload.mock.lastCall).toEqual(request({ variant: "full" }));
      expect(resolveArtifactDownload).toHaveBeenCalledTimes(inline === display ? 2 : 3);
    },
  );

  it.each(["png", "gif"] as const)("keeps one source for an old local %s", async (type) => {
    const source = `/workspace/legacy-${crypto.randomUUID()}.${type}`;
    const fetchMock = stubFetch(() => ticketResponse("legacy-ticket"));
    const onOpenImage = vi.fn<(item: ImageLightboxItem) => void>();
    const view = draw([{ url: source, mimeType: `image/${type}` }], { onOpenImage });
    viewport.observations[0]?.show();
    await advance(0);
    const image = required(view.image(), "the picture");
    const { searchParams } = new URL(image.src);
    expect(searchParams.get("source")).toBe(source);
    expect(searchParams.has("variant") || searchParams.has("width")).toBe(false);
    expect(image.getAttribute("srcset")).toBeNull();
    view.tile().click();
    expect(onOpenImage.mock.calls[0]?.[0].loadDisplayImage).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("reads a picture that was sent through the media route with its name", async () => {
    viewportSize(390, 844, 1);
    const url = `media://inbound/${crypto.randomUUID()}.png`;
    const fileName = "café 雪.png";
    const fetchMock = stubFetch(() => ticketResponse("ticket-inbound"));
    const onOpenImage = vi.fn<(item: ImageLightboxItem) => void>();
    const view = draw([{ url, fileName, mimeType: "image/png" }], {
      resourceBasePath: "/openclaw",
      authToken: "test-auth-token",
      onOpenImage,
    });
    viewport.observations[0]?.show();
    await advance(0);
    const [request, init] = required(fetchMock.mock.calls[0], "the request");
    expect(new URL(String(request), "http://control.test").searchParams.get("source")).toBe(url);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-auth-token");
    const src = `/openclaw/__openclaw__/assistant-media?source=${encodeURIComponent(url)}&mediaTicket=ticket-inbound&${new URLSearchParams({ filename: fileName })}&variant=thumbnail`;
    expect(view.image()?.getAttribute("src")).toBe(`${src}&width=480&v=5`);
    expect(view.image()?.getAttribute("srcset")).toBe(
      `${src}&width=480&v=5 1x, ${src}&width=960&v=5 2x`,
    );
    expect(view.image()?.alt).toBe(fileName);
    expect(view.tile().getAttribute("aria-label")).toBe(`Open image ${fileName}`);
    view.tile().click();
    expect(onOpenImage).toHaveBeenCalledWith(
      expect.objectContaining({
        src: new URL(`${src}&width=480&v=5`, window.location.href).href,
        title: fileName,
      }),
    );
  });

  it("tries a neighbour again after it failed", async () => {
    viewportSize(390, 844, 1);
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        decode = async () => undefined;
      },
    );
    const source = managedSource();
    const display = vi.fn(() => new Response(null, { status: 503 }));
    const fetchMock = stubFetch((url) =>
      String(url).includes("width=960") ? display() : imageResponse(),
    );
    let gallery: LightboxGallery | undefined;
    const view = draw(
      [
        { url: PIXEL, alt: "First image" },
        { url: source, alt: "Managed neighbor", fileName: "neighbor.png" },
      ],
      {
        onOpenImage: (item) => {
          gallery = TestBed.runInInjectionContext(() => createLightboxGallery());
          gallery.reset(item.gallery, item);
        },
      },
    );
    showAll();
    await advance(0);
    view.tile().click();
    await advance(0);
    expect(display).not.toHaveBeenCalled();
    const controller = required(gallery, "the gallery");
    expect(await controller.move(1)).toBe(false);
    expect(controller.peek()).toMatchObject({ failed: true, current: { title: "First image" } });
    display.mockImplementation(imageResponse);
    expect(await controller.move(1)).toBe(true);
    expect(controller.peek()).toMatchObject({
      failed: false,
      index: 1,
      current: { title: "Managed neighbor" },
    });
    expect(
      fetchMock.mock.calls.every(([url]) => String(url).includes("/thumbnail?v=5&width=")),
    ).toBe(true);
  });

  it.each([false, true])(
    "waits for a local neighbour, but not after the message is gone (%s)",
    async (removed) => {
      const metadata = Promise.withResolvers<Response>();
      const fetchMock = stubFetch(() => metadata.promise);
      const mediaOwner = () => undefined;
      const source = `/home/node/.openclaw/media/outbound/${crypto.randomUUID()}.png`;
      const onOpenImage = vi.fn<(item: ImageLightboxItem) => void>();
      const view = draw(
        [
          { url: PIXEL, alt: "First image" },
          { url: source, fileName: "Local neighbor.png" },
        ],
        { mediaOwner, onOpenImage, sessionKey: "main", resourceBasePath: "/openclaw" },
      );
      showAll();
      view.tile().click();
      const gallery = required(onOpenImage.mock.calls[0]?.[0].gallery, "the gallery");
      expect(gallery.index).toBe(0);
      const settled = vi.fn();
      const neighbour = required(gallery.items[1], "the neighbour")().then((item) => {
        settled();
        return item;
      });
      await flush();
      expect(settled).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledOnce();
      if (removed) {
        view.remove();
        releaseChatMediaResourceOwner(mediaOwner);
      }
      metadata.resolve(ticketResponse("neighbour-ticket"));
      const result = await neighbour;
      if (removed) {
        expect(result).toBeNull();
      } else {
        expect(result?.title).toBe("Local neighbor.png");
        const url = new URL(required(result, "the neighbour").src, window.location.href);
        expect(url.pathname).toBe("/openclaw/__openclaw__/assistant-media");
        expect(url.searchParams.get("mediaTicket")).toBe("neighbour-ticket");
        expect(url.searchParams.get("sessionKey")).toBe("main");
      }
    },
  );
});
