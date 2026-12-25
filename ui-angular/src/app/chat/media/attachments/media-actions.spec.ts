import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  AssistantAttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { previewOwner } from "../previews/testing/preview-page";
import { createMessageAttachmentAction, createMessageImageAction } from "./media-actions";
import {
  eventually,
  flush,
  imageResponse,
  localFile,
  managedSource,
  required,
  stubFetch,
  stubObjectUrls,
  stubViewport,
  ticketResponse,
} from "./testing/attachment-page";

let viewport: ReturnType<typeof stubViewport>;
beforeEach(() => {
  viewport = stubViewport();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function imageAction(url: string) {
  const { injector, close } = previewOwner();
  const onOpenImage = vi.fn();
  const action = runInInjectionContext(injector, () =>
    createMessageImageAction({ image: () => ({ url }), options: () => ({ onOpenImage }) }),
  );
  TestBed.tick();
  return { action, onOpenImage, close };
}

it("opens a picture that was pressed before it arrived, without a retry meanwhile", async () => {
  stubObjectUrls(() => "blob:release-diagram");
  const served = Promise.withResolvers<void>();
  const fetchMock = stubFetch(async () => {
    await served.promise;
    return imageResponse();
  });
  const { action, onOpenImage } = imageAction(managedSource());
  expect(action()).toMatchObject({ pending: true });
  expect(action().onRetry).toBeUndefined();
  vi.stubGlobal("devicePixelRatio", 1.25);
  action().onOpen?.();
  await eventually(() => expect(fetchMock).toHaveBeenCalled());
  expect(action().onRetry).toBeUndefined();
  expect(onOpenImage).not.toHaveBeenCalled();
  served.resolve();
  await eventually(() =>
    expect(onOpenImage).toHaveBeenCalledWith(
      expect.objectContaining({ src: "blob:release-diagram" }),
    ),
  );
  expect(action()).toMatchObject({ pending: false, previewUrl: "blob:release-diagram" });
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("forgets the press when the picture fails, and only asks for it again", async () => {
  const fetchMock = stubFetch(() => new Response("missing", { status: 404 }));
  const { action, onOpenImage } = imageAction(managedSource());
  const failed = () =>
    eventually(() => expect(action().reason).toBe("Couldn’t load this image. Try again."));
  action().onOpen?.();
  await failed();
  expect(action()).toMatchObject({ pending: false, onOpen: undefined });
  const requests = fetchMock.mock.calls.length;
  required(action().onRetry, "the retry")();
  await eventually(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(requests));
  await failed();
  expect(onOpenImage).not.toHaveBeenCalled();
});

it("tells the state of a file and what a person can do with it", async () => {
  const fetchMock = stubFetch(() => ticketResponse("listed"));
  const { injector, close } = previewOwner();
  const item = signal<AssistantAttachmentItem>(localFile("document", "notes.pdf"));
  const options = signal<ImageRenderOptions>({});
  const onOpenSidebar = vi.fn();
  const action = runInInjectionContext(injector, () =>
    createMessageAttachmentAction({ item, options, onOpenSidebar: () => onOpenSidebar }),
  );
  TestBed.tick();
  expect(action()).toMatchObject({ pending: true });
  const row = document.createElement("button");
  action().observeElement?.(row);
  expect(fetchMock).not.toHaveBeenCalled();
  required(viewport.observations[0], "the row").show();
  await eventually(() => expect(action().pending).toBe(false));
  action().onOpen?.();
  expect(onOpenSidebar).toHaveBeenCalledWith(expect.objectContaining({ title: "notes.pdf" }));

  fetchMock.mockImplementation(async () =>
    Response.json({ available: false, reason: "Attachment removed", retryable: true }),
  );
  item.set(localFile("document", "gone.pdf"));
  TestBed.tick();
  action().onFocus?.();
  await eventually(() => expect(action().reason).toBe("Attachment removed"));
  expect(action()).toMatchObject({ pending: false, onRetry: expect.any(Function) });

  const onFindWorkspaceFile = vi.fn();
  options.set({ sessionKey: "agent:main:main", agentId: "main", onFindWorkspaceFile });
  item.set({
    type: "attachment_error",
    attachment: { code: "file-too-large", kind: "document", label: "orders.zip" },
  });
  expect(action()).toMatchObject({
    pending: false,
    reason: "This file is too large to attach.",
  });
  action().onFindWorkspaceFile?.();
  expect(onFindWorkspaceFile).toHaveBeenCalledWith(expect.objectContaining({ name: "orders.zip" }));
  close();
  await flush();
});
