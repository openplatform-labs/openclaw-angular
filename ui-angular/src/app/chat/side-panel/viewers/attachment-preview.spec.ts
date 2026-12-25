import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { resolveAssistantAttachmentAvailability } from "@ui/pages/chat/components/chat-message-attachment-availability.ts";
import type { AttachmentSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, expect, it, vi } from "vitest";
import { eventually, previewOwner } from "../../media/previews/testing/preview-page";
import { createAttachmentPreview, type AttachmentPreviewSource } from "./attachment-preview";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const attachment = (patch: Partial<AttachmentSidebarContent>): AttachmentSidebarContent => ({
  kind: "attachment",
  title: "attachment",
  ...patch,
});

function mount(
  content: AttachmentSidebarContent,
  runtime: AttachmentPreviewSource["runtime"] = {},
) {
  const owner = previewOwner();
  const source = signal<AttachmentPreviewSource>({ content, runtime });
  const preview = createAttachmentPreview(source, { injector: owner.injector });
  TestBed.tick();
  return {
    ...owner,
    preview,
    update(patch: Partial<AttachmentPreviewSource>) {
      source.update((current) => ({ ...current, ...patch }));
      TestBed.tick();
    },
  };
}

it("passes the sign-in and the size of a converted video to the player", () => {
  const { preview } = mount(
    attachment({
      title: "clip.mov",
      src: "/api/chat/media/outgoing/session/artifact/full?mediaTicket=ticket",
      sourceIdentity: "artifact:clip",
      mimeType: "video/quicktime",
      playback: "transcode",
      authToken: "session-token",
      width: 9,
      height: 16,
    }),
  );
  expect(preview.view()).toBe("video");
  expect(preview.model()).toMatchObject({
    kind: "video",
    playback: "transcode",
    authToken: "session-token",
    width: 9,
    height: 16,
    ratio: "9 / 16",
  });
});

it("plays audio that is part of the message", () => {
  const src = "data:audio/wav;base64,UklGRg==";
  const { preview } = mount(
    attachment({ attachmentKind: "audio", title: "inline.wav", src, mimeType: "audio/wav" }),
  );
  expect(preview.view()).toBe("audio");
  expect(preview.audio()).toEqual({ status: "ready", url: src });
});

it.each([
  ["bundle.zip", "https://files.example/bundle.zip", "application/zip"],
  ["external.html", "https://files.example/external.html", "text/html"],
  ["external.pdf", "https://files.example/external.pdf", "application/pdf"],
])("offers %s of another host only as a download", (title, src, mimeType) => {
  const { preview } = mount(attachment({ attachmentKind: "document", title, src, mimeType }));
  expect(preview.view()).toBe("card");
  expect(preview.model().src).toBe(src);
});

it.each([
  { title: "vector.svg", mimeType: "image/svg+xml", src: "https://cdn.example/vector.svg" },
  { title: "diagram", mimeType: undefined, src: "https://cdn.example/vector.svg" },
  {
    title: "vector.svg",
    mimeType: "application/octet-stream",
    src: "https://cdn.example/download/opaque",
  },
])("does not load the external SVG $title with type $mimeType", ({ title, mimeType, src }) => {
  const { preview } = mount(attachment({ attachmentKind: "image", title, mimeType, src }));
  expect(preview.model().showsImage).toBe(false);
  expect(preview.view()).toBe("card");
  expect(preview.model().src).toBe(src);
});

it("never uses an address with a script", () => {
  const { preview } = mount(attachment({ attachmentKind: "image", src: "javascript:alert(1)" }));
  expect(preview.model().src).toBeUndefined();
  expect(preview.model().showsImage).toBe(false);
});

it.each([
  ["report.pdf", "application/pdf", "pdf"],
  ["table.csv", "text/csv", "text"],
])("previews %s of the Gateway", (title, mimeType, view) => {
  const { preview } = mount(
    attachment({ attachmentKind: "document", title, mimeType, src: "/api/artifacts/file" }),
  );
  expect(preview.view()).toBe(view);
});

it("keeps one read through its notifications, and ends it with its scope", async () => {
  const requests: AbortSignal[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((_input: unknown, init?: RequestInit) => {
      const requestSignal = init!.signal!;
      requests.push(requestSignal);
      return new Promise<Response>((_resolve, reject) => {
        requestSignal.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      });
    }),
  );
  let sourceChanged!: () => void;
  let resolutions = 0;
  const contentFor = (source: string) =>
    attachment({
      attachmentKind: "image",
      title: "Pending preview",
      sourceIdentity: source,
      resolveSource: (onSourceChange, runtime) => {
        sourceChanged = onSourceChange;
        resolutions += 1;
        const availability = resolveAssistantAttachmentAvailability(source, {
          ...runtime,
          onMediaChange: onSourceChange,
        });
        return availability.status === "available"
          ? { status: "ready", src: source }
          : { status: "pending" };
      },
    });
  const page = mount(contentFor(`/tmp/sidebar-first-${crypto.randomUUID()}.png`));
  await eventually(() => expect(requests).toHaveLength(1));
  expect(page.preview.model().pending).toBe(true);
  const before = resolutions;
  sourceChanged();
  await eventually(() => expect(resolutions).toBeGreaterThan(before));
  expect(requests).toHaveLength(1);
  expect(requests[0]!.aborted).toBe(false);

  page.update({ content: contentFor(`/tmp/sidebar-next-${crypto.randomUUID()}.png`) });
  await eventually(() => expect(requests).toHaveLength(2));
  await eventually(() => expect(requests[0]!.aborted).toBe(true));
  expect(requests[1]!.aborted).toBe(false);
  page.update({ runtime: { connectionEpoch: 1 } });
  await eventually(() => expect(requests).toHaveLength(3));
  await eventually(() => expect(requests[1]!.aborted).toBe(true));
  expect(requests[2]!.aborted).toBe(false);
  page.close();
  await vi.waitFor(() => expect(requests[2]!.aborted).toBe(true));
});

it("keeps the place of an image while its address is resolved, and offers a retry", () => {
  let state: ReturnType<NonNullable<AttachmentSidebarContent["resolveSource"]>> = {
    status: "pending",
  };
  let sourceChanged!: () => void;
  const { preview } = mount(
    attachment({
      attachmentKind: "image",
      title: "diagram.png",
      mimeType: "image/png",
      width: 600,
      height: 400,
      resolveSource: (onSourceChange) => {
        sourceChanged = onSourceChange;
        return state;
      },
    }),
  );
  expect(preview.view()).toBe("state");
  expect(preview.model()).toMatchObject({ pending: true, showsImage: true, ratio: "600 / 400" });
  state = { status: "ready", src: "/diagram.png" };
  sourceChanged();
  TestBed.tick();
  expect(preview.model()).toMatchObject({ pending: false, src: "/diagram.png" });
  const onRetry = vi.fn();
  state = { status: "error", reason: "Gateway busy", onRetry };
  sourceChanged();
  TestBed.tick();
  expect(preview.model()).toMatchObject({ error: "Gateway busy", showsImage: false });
  preview.model().retry!();
  expect(onRetry).toHaveBeenCalledOnce();
});

it("separates the bytes of the same attachment in two sessions", () => {
  const content = attachment({ src: "/api/file", sourceIdentity: "artifact:a" });
  const page = mount(content, { sessionKey: "agent:main:a", connectionEpoch: 1 });
  const first = page.preview.model().sourceIdentity;
  page.update({ runtime: { sessionKey: "agent:main:b", connectionEpoch: 1 } });
  expect(page.preview.model().sourceIdentity).not.toBe(first);
});
