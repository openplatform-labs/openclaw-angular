import { Component, input, output } from "@angular/core";
import { By } from "@angular/platform-browser";
import { TestBed } from "@angular/core/testing";
import { normalizeAttachmentContentBlock } from "@ui/lib/chat/message-normalizer-attachments.ts";
import { projectMessageMedia } from "@ui/pages/chat/components/chat-message-media-projection.ts";
import type {
  AssistantAttachmentItem,
  AttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatAudioPlayer, ChatVideoPlayer } from "../players";
import {
  AssistantAttachments,
  MessageAttachment,
  type SentCommentsContext,
} from "./message-attachments";
import { MessageImages } from "./message-images";
import {
  advance,
  button,
  eventually,
  file,
  flush,
  localFile,
  managedSource,
  mediaTicket,
  mountView,
  required,
  stubFetch,
  stubObjectUrls,
  stubViewport,
  svgResponse,
  ticketResponse,
} from "./testing/attachment-page";

type AttachmentSidebar = Extract<SidebarContent, { kind: "attachment" }>;
type Projected = ReturnType<typeof projectMessageMedia>;

/** Pictures and files of a message, as its bubble shows them. */
@Component({
  imports: [AssistantAttachments, MessageImages],
  template: `
    <app-message-images [images]="media().images" [options]="options()" />
    <app-assistant-attachments
      [attachments]="media().attachments"
      [options]="options()"
      [onOpenSidebar]="onOpenSidebar()"
      [inlinePlayback]="inlinePlayback()"
      (assistantAttachmentLoaded)="loaded.emit()"
    />
  `,
})
class MessageFiles {
  readonly media = input.required<Projected>();
  readonly options = input<ImageRenderOptions>({});
  readonly onOpenSidebar = input<(content: SidebarContent) => void>();
  readonly inlinePlayback = input(true);
  readonly loaded = output();
}

let viewport: ReturnType<typeof stubViewport>;
beforeEach(() => {
  viewport = stubViewport();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function draw(
  content: AssistantAttachmentItem[],
  inputs: Partial<{
    options: ImageRenderOptions;
    onOpenSidebar: (content: SidebarContent) => void;
    inlinePlayback: boolean;
  }> = {},
) {
  const view = mountView(MessageFiles, { media: projectMessageMedia({}, content), ...inputs });
  const { element } = view;
  const card = (part = "") =>
    element.querySelector<HTMLElement>(`.chat-assistant-attachment-card${part}`);
  return {
    ...view,
    card,
    text: (part: string) => card(part)?.textContent?.trim(),
    image: () => element.querySelector<HTMLImageElement>("img.chat-message-image"),
    expand: () => button(element, ".chat-assistant-attachment-card__expand").click(),
    redraw: (next: AssistantAttachmentItem[], options?: ImageRenderOptions) =>
      view.set({ media: projectMessageMedia({}, next), ...(options && { options }) }),
  };
}

const mountFile = (item: AssistantAttachmentItem, inputs: Record<string, unknown> = {}) =>
  mountView(MessageAttachment, { item, options: {}, ...inputs });

const managedFile = (url: string, artifactId?: string) =>
  file(url, "asset.bin", "application/octet-stream", { artifactId });
const svgFile = (url: string, label = "vector.svg", overrides = {}) =>
  file(url, label, "image/svg+xml", overrides);

describe("video tiles", () => {
  it("keep only the footprint of a local video while the sent one is checked", async () => {
    const metadata = Promise.withResolvers<Response>();
    stubFetch(() => metadata.promise);
    const video = (url: string) => file(url, "local.mp4", "video/mp4", { kind: "video" });
    const view = mountFile(video("blob:survey"), {
      options: { localSubmission: true },
      presentation: "preview",
      onOpenSidebar: vi.fn(),
    });
    const play = () => view.element.querySelector(".chat-message-image-button");
    expect(play()).not.toBeNull();
    view.set({ item: video("media://inbound/local.mp4"), options: { localSubmission: false } });
    expect(view.element.querySelector(".chat-video-preview__content--poster")).not.toBeNull();
    expect(play()).toBeNull();
    metadata.resolve(Response.json({ ...mediaTicket("local"), playback: "native" }));
    await eventually(() => expect(play()).not.toBeNull());
  });

  it.each([
    ["survey.mp4", "video/mp4", "native", "native"],
    ["unknown.mp4", "video/mp4", undefined, "transcode"],
    ["capture.mov", "video/quicktime", undefined, "transcode"],
    ["converted.mp4", "video/mp4", "transcode", "transcode"],
  ] as const)(
    "keep the presentation of %s through delayed metadata",
    async (label, mimeType, hint, playback) => {
      const metadata = Promise.withResolvers<Response>();
      stubFetch(() => metadata.promise);
      const native = playback === "native";
      const view = mountFile(
        file(`media://inbound/${label}`, label, mimeType, { kind: "video", playback: hint }),
        { presentation: "preview", onOpenSidebar: vi.fn() },
      );
      const tile = () =>
        Boolean(view.element.querySelector(".chat-video-preview__content--poster"));
      expect(tile()).toBe(native);
      expect(view.element.querySelector("video, .chat-message-image-button")).toBeNull();
      metadata.resolve(Response.json({ ...mediaTicket("survey"), playback }));
      await eventually(() => {
        expect(tile()).toBe(native);
        expect(
          view.element.querySelector(
            native ? ".chat-message-image-button" : ".chat-assistant-attachment-card__expand",
          ),
        ).not.toBeNull();
      });
    },
  );

  it("play in their place, or open beside the chat", () => {
    const start = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
    const onOpenSidebar = vi.fn();
    const onPlay = vi.fn();
    const view = mountFile(
      file("https://example.com/a.mp4", "a.mp4", "video/mp4", {
        kind: "video",
        playback: "native",
      }),
      { presentation: "preview", gallery: true, onOpenSidebar },
    );
    const play = () => button(view.element, ".chat-message-image-button").click();
    play();
    expect(onOpenSidebar).toHaveBeenCalledOnce();
    view.set({ onPlay });
    play();
    expect(onPlay).toHaveBeenCalledOnce();
    expect(onOpenSidebar).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
    view.set({ presentation: "inline" });
    expect(start).toHaveBeenCalledOnce();
    const player = view.fixture.debugElement.query(By.directive(ChatVideoPlayer));
    expect((player.componentInstance as ChatVideoPlayer).autoplay()).toBe(true);
  });
});

describe("files of a message", () => {
  it("keep a file with the name of a comment that cannot be read", async () => {
    const onOpenSidebar = vi.fn();
    const view = draw(
      [file("https://files.example/notes.txt", "selection-comment.txt", "text/plain")],
      { onOpenSidebar, inlinePlayback: false },
    );
    await flush();
    expect(view.text("__title")).toContain("selection-comment.txt");
    view.expand();
    expect(onOpenSidebar).toHaveBeenCalledOnce();
  });

  it.each([
    ["sample-image.png", "image/png", "https://example.com/sample-image.png"],
    ["photo.png", "application/octet-stream", `${window.location.origin}/download/opaque`],
    [
      "photo",
      "application/octet-stream; charset=binary",
      `${window.location.origin}/download/photo.png`,
    ],
  ])("show a document that is the picture %s as a picture", async (label, mimeType, source) => {
    const onOpenImage = vi.fn();
    const view = draw([file(source, label, mimeType)], { options: { onOpenImage } });
    expect(view.card()).toBeNull();
    viewport.in(view.element).show();
    await eventually(() => expect(view.image()?.getAttribute("src")).toBe(source));
    button(view.element, ".chat-message-image-button").click();
    expect(onOpenImage).toHaveBeenCalledWith(
      expect.objectContaining({ src: source, title: label }),
    );
  });

  it.each([
    { kind: "image", outcome: "offline" },
    { kind: "image", outcome: "missing" },
    { kind: "document", outcome: "denied" },
  ] as const)("renew the ticket of a local $kind picture: $outcome", async ({ kind, outcome }) => {
    vi.useFakeTimers();
    const fetchMock = stubFetch().mockResolvedValueOnce(ticketResponse("loaded", 31_000));
    const view = draw([localFile(kind, "photo.png", { mimeType: "image/png" })], {
      options: { authToken: "test-token" },
    });
    await flush();
    viewport.in(view.element).show();
    await advance(0);
    const shown = required(view.image(), "the picture");
    expect(shown.getAttribute("src")).toContain("mediaTicket=loaded");
    Object.defineProperty(shown, "naturalWidth", { value: 1 });
    shown.dispatchEvent(new Event("load"));
    await flush();
    if (outcome === "offline") {
      fetchMock.mockRejectedValue(new TypeError("Gateway offline"));
      await advance(11_000);
      expect(view.image()).toBe(shown);
      await advance(20_001);
      expect(view.image()).toBe(shown);
      expect(view.card()).toBeNull();
      return;
    }
    fetchMock.mockResolvedValueOnce(
      Response.json({
        available: false,
        reason: "Attachment removed",
        retryable: outcome === "missing",
      }),
    );
    await advance(1_000);
    expect(view.image()).toBeNull();
    shown.dispatchEvent(new Event("load"));
    shown.dispatchEvent(new Event("error"));
    await flush();
    expect(view.image()).toBeNull();
    const retry = view.element.querySelector<HTMLButtonElement>(
      ".chat-assistant-attachment-card__retry",
    );
    if (outcome === "missing") {
      expect(view.element.textContent).toContain("Attachment removed");
      fetchMock.mockResolvedValueOnce(ticketResponse("recovered", 31_000));
      required(retry, "Retry").click();
      await advance(0);
      expect(view.image()?.getAttribute("src")).toContain("mediaTicket=recovered");
    } else {
      expect(view.element.textContent).toContain("Unavailable");
      expect(retry).toBeNull();
    }
  });

  it("read an SVG with an opaque address in the bounded SVG view", () => {
    const view = draw([
      file("https://files.example/download/opaque", "vector.svg", "application/octet-stream"),
    ]);
    expect(view.element.querySelector("openclaw-chat-svg-attachment")).not.toBeNull();
    expect(view.image()).toBeNull();
  });

  it("do not take the name of an SVG for its type", () => {
    const view = draw([
      file("https://files.example/document.pdf", "vector.svg", "application/pdf"),
    ]);
    expect(view.element.querySelector("openclaw-chat-svg-attachment")).toBeNull();
    expect(view.card()).not.toBeNull();
  });

  it("name the retry of each missing SVG, but not of other files", async () => {
    stubFetch(() => Response.json({ available: false, retryable: true }));
    const view = draw([
      svgFile("/workspace/chart.svg", "chart.svg"),
      svgFile("/workspace/map.svg", "map.svg"),
      file("/workspace/notes.txt", "notes.txt", "text/plain"),
    ]);
    await flush();
    viewport.observations.forEach(({ show }) => show());
    const retries = () => [
      ...view.element.querySelectorAll(".chat-assistant-attachment-card__retry"),
    ];
    await eventually(() => expect(retries()).toHaveLength(3));
    expect(retries().map((retry) => retry.getAttribute("aria-label"))).toEqual([
      "Retry chart.svg",
      "Retry map.svg",
      "Retry",
    ]);
    expect(retries().map((retry) => retry.textContent?.trim())).toEqual([
      "Retry",
      "Retry",
      "Retry",
    ]);
  });

  it("draw an SVG from memory and keep it as long as the lightbox shows it", async () => {
    const source = `${window.location.origin}/${crypto.randomUUID()}/vector.svg`;
    const { create, revoke } = stubObjectUrls(() => "blob:svg-attachment");
    const fetchMock = stubFetch(() => svgResponse());
    const onOpenImage = vi.fn<(item: { release?: () => void }) => void>();
    const view = draw([svgFile(source)], { options: { onOpenImage } });
    const loaded = vi.fn();
    view.fixture.componentInstance.loaded.subscribe(loaded);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    viewport.in(view.element).show();
    await eventually(() => expect(view.image()?.getAttribute("src")).toBe("blob:svg-attachment"));
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([source]);
    expect((create.mock.calls[0]?.[0] as Blob).type).toBe("image/svg+xml");
    view.image()?.dispatchEvent(new Event("load"));
    expect(loaded).toHaveBeenCalledOnce();
    button(view.element, ".chat-message-image-button").click();
    expect(onOpenImage).toHaveBeenCalledWith(
      expect.objectContaining({ src: "blob:svg-attachment", title: "vector.svg" }),
    );
    view.remove();
    await flush();
    expect(revoke).not.toHaveBeenCalled();
    onOpenImage.mock.calls[0]?.[0].release?.();
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:svg-attachment");
  });

  it("keep a foreign SVG without an extension in its name as a row", async () => {
    const source = "https://cdn.example/vector.svg";
    const fetchMock = stubFetch();
    const onOpenSidebar = vi.fn();
    const view = draw([file(source, "diagram", undefined, { kind: "image" })], { onOpenSidebar });
    await flush();
    viewport.in(view.element).show();
    await eventually(() => expect(view.card("--compact")).not.toBeNull());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(view.image()).toBeNull();
    view.expand();
    expect(onOpenSidebar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "attachment", attachmentKind: "image", src: source }),
    );
  });

  it("ask again for a file of the gateway that could not be found", async () => {
    const id = crypto.randomUUID();
    const source = managedSource(id);
    const ticketed = `${source}?mediaTicket=recovered`;
    const resolveArtifactDownload = vi
      .fn<() => Promise<{ url: string } | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ url: ticketed });
    const view = draw([managedFile(source, `artifact_${id}`)], {
      options: { resolveArtifactDownload },
    });
    await flush();
    viewport.in(view.element).show();
    await flush();
    expect(view.card("--blocked")).not.toBeNull();
    button(view.element, ".chat-assistant-attachment-card__retry").click();
    await flush();
    expect(resolveArtifactDownload).toHaveBeenCalledTimes(2);
    expect(view.card("--blocked")).toBeNull();
    expect(view.card("__download")?.getAttribute("href")).toBe(ticketed);
  });

  it("put the base path of the page before a ticketed address", async () => {
    const id = crypto.randomUUID();
    const source = managedSource(id);
    const view = draw([managedFile(source, `artifact_${id}`)], {
      options: {
        resourceBasePath: "/rosita",
        resolveArtifactDownload: async () => ({ url: `${source}?mediaTicket=ticket` }),
      },
    });
    await flush();
    viewport.in(view.element).show();
    await flush();
    expect(view.card("__download")?.getAttribute("href")).toBe(
      `/rosita${source}?mediaTicket=ticket`,
    );
  });

  it("open a static address as it is, and nothing without an owner of the panel", () => {
    const source = "https://example.com/clip.mp4";
    const onOpenSidebar = vi.fn<(content: SidebarContent) => void>();
    const view = draw([managedFile(source)], { onOpenSidebar });
    view.expand();
    const content = onOpenSidebar.mock.calls[0]?.[0] as AttachmentSidebar;
    expect(content.src).toBe(source);
    expect(content.resolveSource).toBeUndefined();
    const closed = draw([managedFile("https://example.com/asset.bin")]);
    expect(closed.card("__expand")).toBeNull();
    expect(closed.card()?.hasAttribute("data-openable")).toBe(false);
  });

  it.each([
    ["audio", "recording.ogg", "audio/ogg", ChatAudioPlayer],
    ["video", "demo.webm", "video/webm", ChatVideoPlayer],
  ] as const)("play %s in the message", (kind, label, mimeType, player) => {
    const source = `https://example.com/${label}`;
    const onOpenSidebar = vi.fn();
    const view = draw([file(source, label, mimeType, { kind, playback: "transcode" })], {
      onOpenSidebar,
    });
    const instance = view.fixture.debugElement.query(By.directive(player))
      .componentInstance as InstanceType<typeof player>;
    expect([instance.sourceIdentity(), instance.src(), instance.label()]).toEqual([
      source,
      source,
      label,
    ]);
  });

  it("open an audio file with its address in the message", () => {
    const src = "data:audio/wav;base64,UklGRg==";
    const onOpenSidebar = vi.fn();
    const view = draw([file(src, "inline.wav", "audio/wav", { kind: "audio" })], { onOpenSidebar });
    const player = view.fixture.debugElement.query(By.directive(ChatAudioPlayer))
      .componentInstance as ChatAudioPlayer;
    expect([player.label(), player.mimeType(), player.src()]).toEqual([
      "inline.wav",
      "audio/wav",
      src,
    ]);
    expect(view.card("--compact")).toBeNull();
    required(player.onExpand(), "the way to the panel")();
    expect(onOpenSidebar).toHaveBeenCalledWith(
      expect.objectContaining({ attachmentKind: "audio", src }),
    );
  });

  it.each([
    ["audio", "unsafe.mp3", "audio/mpeg", "javascript:alert(1)"],
    ["video", "unsafe.mp4", "video/mp4", "data:text/html;base64,PHNjcmlwdD4="],
  ] as const)("never play the unsafe address of %s", (kind, label, mimeType, url) => {
    const { element, card } = draw([file(url, label, mimeType, { kind })]);
    expect(
      element.querySelector("openclaw-chat-audio-player, openclaw-chat-video-player, audio, video"),
    ).toBeNull();
    expect(card("--blocked")).not.toBeNull();
    expect(card("__download")).toBeNull();
    expect(element.textContent).toContain(label);
  });

  it.each([
    {
      code: "unsupported-format",
      label: "settings.toml",
      reason:
        "OpenClaw can’t attach this file type. If the file is saved in this session, download it from Files, or ask the agent for a ZIP containing the original file.",
    },
    {
      code: "file-too-large",
      label: "orders-large.zip",
      reason: "This file is too large to attach.",
    },
    {
      code: "invalid-reference",
      label: "Media not attached",
      reason:
        "OpenClaw couldn’t attach the file from that location. Ask the agent to attach it from an allowed folder or use an existing public HTTPS link that doesn’t require sign-in.",
    },
  ])("say why a file was not sent: $code", ({ code, label, reason }) => {
    const view = draw(
      required(
        normalizeAttachmentContentBlock({
          type: "attachment_error",
          attachment: { code, kind: "document", label },
        }),
        "the failure",
      ),
    );
    expect(view.text("__title")).toBe(label);
    expect(view.element.querySelectorAll(".chat-assistant-attachment-card")).toHaveLength(1);
    expect(view.card("--definitive")).not.toBeNull();
    expect(view.text("__status-badge")).toBe("Not sent");
    expect(view.card("__status-separator")?.getAttribute("aria-hidden")).toBe("true");
    expect(view.text("__status-reason")).toBe(reason);
    expect(view.text("__status-meta")?.replace(/\s+/gu, " ")).toBe(`Not sent · ${reason}`);
    expect(view.card("__download") ?? view.card("__expand") ?? view.card("__retry")).toBeNull();
  });

  it("search the files only for one that was too large, and only by a real name", () => {
    const failure = (label: string, code = "file-too-large") =>
      ({
        type: "attachment_error",
        attachment: { code, kind: "document", label },
      }) as AssistantAttachmentItem;
    const onFindWorkspaceFile = vi.fn();
    const onOpenSidebar = vi.fn();
    const options = { sessionKey: "agent:main:orders", agentId: "main", onFindWorkspaceFile };
    const view = draw([failure("orders-large.zip")], { options, onOpenSidebar });
    const find = required(view.card("__action"), "Find in Files");
    expect(find.textContent?.trim()).toBe("Find in Files");
    expect(find.getAttribute("aria-label")).toBe("Find orders-large.zip in Files");
    find.click();
    expect(onFindWorkspaceFile).toHaveBeenCalledExactlyOnceWith({
      name: "orders-large.zip",
      sessionKey: "agent:main:orders",
      agentId: "main",
    });
    expect(onOpenSidebar).not.toHaveBeenCalled();
    for (const [item, settings] of [
      [failure("orders-large.zip"), { sessionKey: options.sessionKey }],
      [failure("orders-large.zip"), { ...options, sessionKey: undefined }],
      [failure("  "), options],
      [failure("Attachment 12"), options],
      [failure("orders-large.zip", "delivery-failed"), options],
    ] as const) {
      view.redraw([item], settings);
      expect(view.card("__action")).toBeNull();
    }
    view.redraw([failure(" Attachment 12.zip ")], options);
    required(view.card("__action"), "Find in Files").click();
    expect(onFindWorkspaceFile).toHaveBeenLastCalledWith({
      name: "Attachment 12.zip",
      sessionKey: options.sessionKey,
      agentId: "main",
    });
  });

  it("keep the message of an open file while the credentials change", async () => {
    const fetchMock = stubFetch((_url, init) => {
      const token = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
      return ticketResponse(`ticket-${token}`);
    });
    const onOpenSidebar = vi.fn<(content: SidebarContent) => void>();
    const session = { sessionKey: "agent:main:sidebar-audio" };
    const view = draw([localFile("audio", "clip.mp3", { mimeType: "audio/mpeg" })], {
      options: { ...session, authToken: "token-A", messageId: "saved-audio-message" },
      onOpenSidebar,
    });
    await eventually(() => expect(view.card("__expand")).not.toBeNull());
    view.expand();
    const { resolveSource } = onOpenSidebar.mock.calls[0]?.[0] as AttachmentSidebar;
    const changed = vi.fn();
    const resolve = () => resolveSource?.(changed, { ...session, authToken: "token-B" });
    expect(resolve()).toEqual({ status: "pending" });
    await vi.waitFor(() =>
      expect(resolve()).toMatchObject({
        status: "ready",
        authToken: "token-B",
        src: expect.stringContaining("mediaTicket=ticket-token-B"),
      }),
    );
    expect(new Headers(fetchMock.mock.lastCall?.[1]?.headers).get("Authorization")).toBe(
      "Bearer token-B",
    );
    expect(
      fetchMock.mock.calls.map(([url]) =>
        new URL(String(url), window.location.origin).searchParams.get("messageId"),
      ),
    ).toEqual(["saved-audio-message", "saved-audio-message"]);
  });
});

it("holds saved recordings and their credentials until the session is live", async () => {
  const fetchMock = stubFetch(() => ticketResponse());
  const source = managedSource();
  const resolveArtifactDownload = vi.fn(async () => ({ url: `${source}?mediaTicket=live` }));
  const options = { authToken: "saved-token", resolveArtifactDownload };
  const files = [
    localFile("audio", "saved.wav", { mimeType: "audio/wav" }),
    file(source, "Managed", "audio/mpeg", { kind: "audio", artifactId: crypto.randomUUID() }),
    file("https://media.example.test/saved.mp3", "Remote", "audio/mpeg", { kind: "audio" }),
  ];
  const view = draw(files, { options: { ...options, mediaReadAllowed: false } });
  await flush();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(resolveArtifactDownload).not.toHaveBeenCalled();
  expect(view.element.querySelector("audio, video")).toBeNull();
  view.set({ options: { ...options, mediaReadAllowed: true } });
  await flush();
  expect(fetchMock).toHaveBeenCalled();
  expect(resolveArtifactDownload).toHaveBeenCalledOnce();
});

describe("the wait of a file for its place on the screen", () => {
  it.each([
    ["document", "notes.pdf", "inline", true],
    ["audio", "recording.mp3", "card", true],
    ["video", "recording.mp4", "card", true],
    ["audio", "recording.mp3", "inline", false],
    ["video", "recording.mp4", "inline", false],
    ["video", "preview.mp4", "preview", false],
    ["document", "drawing.svg", "card", false],
  ] as const)("is for %s %s %s: %s", async (kind, label, presentation, deferred) => {
    const fetchMock = stubFetch(() =>
      Response.json({ available: false, reason: "Fixture missing", retryable: false }),
    );
    const first = mountFile(localFile(kind, label), { presentation });
    if (deferred) {
      mountFile(localFile(kind, `other-${label}`), { presentation });
    }
    await flush();
    if (deferred) {
      expect(first.element.textContent).toContain(label);
      expect(fetchMock).not.toHaveBeenCalled();
      viewport.in(first.element).show();
      await flush();
    } else {
      expect(viewport.observations).toHaveLength(0);
    }
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("ends at once when the file is opened, with the credentials of the panel", async () => {
    const fetchMock = stubFetch(() => ticketResponse("current-authority"));
    const onOpenSidebar = vi.fn<(content: SidebarContent) => void>();
    const { element } = mountFile(localFile("document", "explicit.pdf"), { onOpenSidebar });
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    button(element, ".chat-assistant-attachment-card__expand").click();
    const content = onOpenSidebar.mock.calls[0]?.[0] as AttachmentSidebar;
    const resolve = () => content.resolveSource?.(vi.fn(), { authToken: "current-sidebar-token" });
    expect(resolve()).toEqual({ status: "pending" });
    await vi.waitFor(() =>
      expect(resolve()).toMatchObject({
        status: "ready",
        src: expect.stringContaining("mediaTicket=current-authority"),
      }),
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Authorization")).toBe(
      "Bearer current-sidebar-token",
    );
  });

  it("ends with the focus on the download", async () => {
    const fetchMock = stubFetch(() => ticketResponse("focused"));
    const { element } = mountFile(localFile("document", "keyboard.pdf"));
    await flush();
    const link = required(element.querySelector<HTMLAnchorElement>("a"), "the download");
    expect(link.tabIndex).toBe(0);
    expect(link.getAttribute("aria-disabled")).toBe("true");
    link.focus();
    await flush();
    expect(fetchMock).toHaveBeenCalledOnce();
    await eventually(() => expect(link.getAttribute("href")).toContain("mediaTicket=focused"));
    expect(document.activeElement).toBe(link);
  });

  it.each(["https://files.example.test/recording.mp3", "data:audio/wav;base64,UklGRg=="])(
    "does not touch the playback of %s when the credentials change",
    async (url) => {
      const view = mountFile(file(url, "recording.wav", "audio/wav", { kind: "audio" }), {
        options: { authToken: "initial-token", connectionEpoch: 1 },
      });
      await flush();
      const media = required(view.element.querySelector("audio"), "the player");
      media.currentTime = 42;
      Object.defineProperty(media, "paused", { configurable: true, value: false });
      const pause = vi.spyOn(media, "pause").mockImplementation(() => undefined);
      view.set({ options: { authToken: "current-token", connectionEpoch: 2 } });
      await flush();
      expect(view.element.querySelector("audio")).toBe(media);
      expect(media.currentTime).toBe(42);
      expect(pause).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["inline", false],
    ["preview", true],
  ] as const)("keeps the way to the panel of a %s voice note", async (presentation, opens) => {
    const fetchMock = stubFetch();
    const onOpenSidebar = vi.fn();
    const { element } = mountFile(localFile("audio", "voice.wav", { isVoiceNote: true }), {
      presentation,
      onOpenSidebar,
    });
    await flush();
    expect(Boolean(element.querySelector(".chat-assistant-attachment-card__expand"))).toBe(opens);
    element.querySelector<HTMLElement>(".chat-assistant-attachment-card")?.click();
    expect(onOpenSidebar).toHaveBeenCalledTimes(opens ? 1 : 0);
    expect(fetchMock).toHaveBeenCalledTimes(opens ? 0 : 1);
  });

  it("starts anew for another file, and never ends for one that is gone", async () => {
    const fetchMock = stubFetch();
    const view = mountFile(localFile("document", "file.pdf"));
    await flush();
    const stale = viewport.in(view.element);
    view.set({ item: localFile("document", "file.pdf") });
    await flush();
    stale.show();
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(0);
    const current = viewport.in(view.element);
    view.remove();
    current.show();
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("texts of a person", () => {
  const text = (label: string, overrides: Partial<AttachmentItem["attachment"]> = {}) =>
    localFile("document", label, { mimeType: "text/plain", ...overrides });
  const mountTexts = (attachments: AttachmentItem[], inputs: Record<string, unknown> = {}) =>
    mountView(AssistantAttachments, {
      attachments,
      options: {},
      inlinePlayback: false,
      ...inputs,
    });

  it.each(["viewport", "focus"] as const)(
    "read a pasted text through %s and keep its chip",
    async (trigger) => {
      const item = text("pasted-text-123.txt");
      const onOpenSidebar = vi.fn();
      const fetchMock = stubFetch((url) =>
        String(url).includes("meta=1")
          ? ticketResponse("text-chip")
          : new Response("Visible pasted excerpt"),
      );
      const { element } = mountTexts([item], { onOpenSidebar });
      await flush();
      expect(element.className).toContain("chat-assistant-attachments--preview-chips");
      expect(fetchMock).not.toHaveBeenCalled();
      const chip = required(
        element.querySelector<HTMLElement>(".chat-selection-annotations__chip"),
        "the chip",
      );
      if (trigger === "focus") {
        chip.focus();
      } else {
        const observed = viewport.in(element);
        expect(observed.element).toBe(chip);
        observed.show();
      }
      await eventually(() => expect(element.textContent).toContain("Visible pasted excerpt"));
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(element.querySelector(".chat-selection-annotations__chip")).toBe(chip);
      const activation = new KeyboardEvent("keydown", {
        key: trigger === "focus" ? " " : "Enter",
        bubbles: true,
        cancelable: true,
      });
      chip.dispatchEvent(activation);
      expect(activation.defaultPrevented).toBe(true);
      expect(onOpenSidebar).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          kind: "attachment",
          attachmentKind: "document",
          title: "pasted-text-123.txt",
          plainText: true,
          sourceIdentity: item.attachment.url,
        }),
      );
    },
  );

  it("hand comments to their view with their addresses, and show other files below", async () => {
    @Component({
      imports: [AssistantAttachments],
      template: `
        <app-assistant-attachments
          [attachments]="files()"
          [options]="{}"
          [inlinePlayback]="false"
          [inlineComments]="true"
          [sentComments]="comments"
        />
        <ng-template #comments let-view>{{ record(view) }}</ng-template>
      `,
    })
    class Page {
      readonly files = input.required<AttachmentItem[]>();
      view: SentCommentsContext["$implicit"] | undefined;
      record(view: SentCommentsContext["$implicit"]): string {
        this.view = view;
        return `${view.comments.length} comments`;
      }
    }
    stubFetch(() => ticketResponse("comment"));
    const inline = text("selection-comment.txt", { url: "data:text/plain;base64,aGVsbG8=" });
    const saved = text("selection-comment.txt");
    const page = mountView(Page, { files: [inline, saved] });
    const view = () => required(page.fixture.componentInstance.view, "the comments");
    expect(page.element.textContent).toContain("2 comments");
    expect(view().inline).toBe(true);
    expect(view().resolve(inline)).toMatchObject({ src: inline.attachment.url });
    expect(view().resolve(saved)).toEqual({ identity: saved.attachment.url, pending: true });
    await eventually(() => expect(view().resolve(saved).src).toContain("mediaTicket=comment"));
    page.set({ files: [inline, localFile("document", "notes.pdf")] });
    expect(view().inline).toBe(false);
    expect(page.element.querySelectorAll("app-message-attachment")).toHaveLength(1);
  });

  it("show comments as files without their view, and nothing without files", () => {
    const page = mountTexts([text("selection-comment.txt")]);
    expect(page.element.textContent).toContain("selection-comment.txt");
    page.set({ attachments: [] });
    expect(page.element.hidden).toBe(true);
    expect(page.element.className).not.toContain("chat-assistant-attachments");
    TestBed.tick();
  });
});
