import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SessionFileDownload } from "@ui/api/session-file-download.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { getChatAttachmentDataUrl } from "@ui/pages/chat/attachment-payload-store.ts";
import { ChatAttachmentReadLifecycle } from "@ui/pages/chat/components/chat-attachment-reads.ts";
import { setFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import type { FileReaderDownload } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, expect, it, vi } from "vitest";
import { toastRecorder } from "../../../pages/chat/composer-state/testing/composer-page";
import { eventually, previewOwner } from "../../media/previews/testing/preview-page";
import {
  createFileSessionAttachment,
  type FileSessionAttachmentSource,
} from "./file-session-attachment";
import { composerProps, mountDetail, textFile } from "./testing/detail-page";

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each(["original", "dirty", "fallback"])(
  "gives the bytes of the file to the composer (%s)",
  async (kind) => {
    const downloadUrl = "/api/artifacts/download/fixture/notes";
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response("Original\r\nbytes", { headers: { "content-type": "text/markdown" } }),
    );
    if (kind === "fallback") {
      vi.stubGlobal("fetch", fetcher);
    }
    let attachments: ChatAttachment[] = [];
    let pending = 0;
    const onSend = vi.fn();
    const onDraftChange = vi.fn();
    const reads = new ChatAttachmentReadLifecycle(() => {});
    const chat = composerProps({
      draft: "Review this file",
      getAttachments: () => attachments,
      onAttachmentsChange: (values) => {
        attachments = values;
      },
      attachmentReads: reads,
      readSignal: reads.readSignal,
      onPendingReadsChange: (delta) => {
        pending += delta;
      },
      onDraftChange,
      onSend,
    });
    const file = textFile("Truncated preview", {
      name: "notes.md",
      path: "notes.md",
      mimeType: "text/markdown",
      download: async () => ({
        filename: "notes.md",
        blob: new Blob(["Original\r\nbytes"], { type: "text/markdown" }),
      }),
    });
    if (kind === "dirty") {
      setFileDraft(file, { content: "Visible edits", expectedHash: "fixture" });
    }
    const { injector } = previewOwner();
    const attachment = createFileSessionAttachment(
      () => ({
        attachmentChat: chat,
        attachmentRuntime: {},
        content:
          kind === "fallback"
            ? {
                kind: "markdown",
                content: "Not previewable",
                fileDownload: {
                  path: file.path,
                  name: file.name,
                  download: async () => ({ url: downloadUrl, filename: file.name }),
                },
              }
            : file,
      }),
      { injector },
    );
    expect(attachment.command()).toEqual({ disabled: false, pending: false });
    attachment.attach();
    expect(attachment.command()).toEqual({ disabled: true, pending: true });
    await eventually(() => expect(attachments).toHaveLength(1));
    const staged = attachments[0]!;
    expect(staged).toMatchObject({
      fileName: "notes.md",
      mimeType: "text/markdown",
      sizeBytes: kind === "dirty" ? 13 : 15,
    });
    expect(getChatAttachmentDataUrl(staged)).toBe(
      kind === "dirty"
        ? "data:text/markdown;base64,VmlzaWJsZSBlZGl0cw=="
        : "data:text/markdown;base64,T3JpZ2luYWwNCmJ5dGVz",
    );
    if (kind === "fallback") {
      expect(fetcher).toHaveBeenCalledOnce();
      expect(fetcher.mock.calls[0]?.[0]).toBe(downloadUrl);
      expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: "error" });
    }
    await eventually(() => expect(attachment.command()?.pending).toBe(false));
    expect(onDraftChange).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    expect(pending).toBe(0);
  },
);

it("never fetches an address outside the Gateway", async () => {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetcher);
  const toasts = toastRecorder();
  let pending = 0;
  const onAttachmentsChange = vi.fn();
  const { injector } = previewOwner();
  const attachment = createFileSessionAttachment(
    () => ({
      attachmentChat: composerProps({
        onAttachmentsChange,
        onPendingReadsChange: (delta) => {
          pending += delta;
        },
      }),
      attachmentRuntime: {},
      content: textFile("text", {
        download: async () => ({ url: "https://files.example/notes.txt", filename: "notes.txt" }),
      }),
    }),
    { injector },
  );
  attachment.attach();
  await eventually(() => expect(toasts()).toHaveLength(1));
  expect(toasts()[0]).toMatchObject({ severity: "error" });
  expect(fetcher).not.toHaveBeenCalled();
  expect(onAttachmentsChange).not.toHaveBeenCalled();
  expect(pending).toBe(0);
});

it("is offered only for a file, and only while the composer takes uploads", () => {
  const { injector } = previewOwner();
  const file = textFile("text", { download: async () => null });
  const source = signal<FileSessionAttachmentSource>({ content: file, attachmentRuntime: {} });
  const attachment = createFileSessionAttachment(source, { injector });
  expect(attachment.command()).toBeNull();
  const chat = composerProps({ onAttachmentsChange: vi.fn() });
  source.set({ content: file, attachmentRuntime: {}, attachmentChat: chat });
  expect(attachment.command()).toEqual({ disabled: false, pending: false });
  source.set({
    content: file,
    attachmentRuntime: {},
    attachmentChat: { ...chat, canSend: false },
  });
  expect(attachment.command()?.disabled).toBe(true);
  source.set({
    content: { kind: "markdown", content: "Tool result" },
    attachmentRuntime: {},
    attachmentChat: chat,
  });
  expect(attachment.command()).toBeNull();
});

it.each([
  "file",
  "session",
  "connection",
  "unmount",
  "source",
  "policy",
  "auth",
  "runtime agent",
  "runtime session",
  "resource base",
  "artifact resolver",
  "hidden",
  "folder",
  "pending owner",
  "retire",
] as const)("drops a held transfer when %s changes, and gives back its read", async (change) => {
  const completion = Promise.withResolvers<FileReaderDownload | null>();
  let attachments: ChatAttachment[] = [];
  let balance = 0;
  let signalOfDownload: AbortSignal | undefined;
  const download = vi.fn((nextSignal: AbortSignal) => {
    signalOfDownload = nextSignal;
    return completion.promise;
  });
  const file = textFile("Preview", { path: "notes.md", name: "notes.md", download });
  const chat = composerProps({
    sessionKey: "agent:main:first",
    getAttachments: () => attachments,
    onAttachmentsChange: (next) => {
      attachments = next;
    },
    onPendingReadsChange: (delta) => {
      balance += delta;
    },
  });
  const initial: FileSessionAttachmentSource = {
    content: file,
    attachmentRuntime: {
      connectionEpoch: 1,
      policyKey: "first",
      authToken: "synthetic-first",
      agentId: "main",
      sessionKey: "agent:main:first",
      resourceBasePath: "/",
    },
    attachmentChat: chat,
    filePresented: true,
    fileWorkspace: { showingFolder: false },
  };
  const source = signal(initial);
  const { injector, close } = previewOwner();
  const attachment = createFileSessionAttachment(source, { injector });
  attachment.attach();
  attachment.attach();
  TestBed.tick();
  expect(balance).toBe(1);
  expect(attachment.command()?.pending).toBe(true);
  expect(download).toHaveBeenCalledOnce();

  const runtime = (patch: Partial<FileSessionAttachmentSource["attachmentRuntime"]>) => ({
    attachmentRuntime: { ...initial.attachmentRuntime, ...patch },
  });
  const changes: Record<typeof change, Partial<FileSessionAttachmentSource>> = {
    file: { content: { ...file, path: "other.md" } },
    source: { content: { ...file, download: async () => null } },
    session: { attachmentChat: { ...chat, sessionKey: "agent:main:other" } },
    connection: runtime({ connectionEpoch: 2 }),
    policy: runtime({ policyKey: "next" }),
    auth: runtime({ authToken: "synthetic-next" }),
    "runtime agent": runtime({ agentId: "other" }),
    "runtime session": runtime({ sessionKey: "agent:main:other" }),
    "resource base": runtime({ resourceBasePath: "/next/" }),
    "artifact resolver": runtime({ resolveArtifactDownload: async () => null }),
    hidden: { filePresented: false },
    folder: { fileWorkspace: { showingFolder: true } },
    "pending owner": { attachmentChat: { ...chat, onPendingReadsChange: () => {} } },
    unmount: {},
    retire: {},
  };
  if (change === "unmount") {
    close();
  } else if (change === "retire") {
    attachment.retire();
  } else {
    source.set({ ...initial, ...changes[change] });
    TestBed.tick();
  }
  expect(signalOfDownload?.aborted).toBe(true);
  expect(balance).toBe(0);
  if (change !== "unmount") {
    expect(attachment.command()?.pending).toBe(false);
  }
  completion.resolve({ filename: "notes.md", blob: new Blob(["Retired bytes"]) });
  await completion.promise;
  await Promise.resolve();
  await Promise.resolve();
  expect(attachments).toEqual([]);
  expect(balance).toBe(0);
});

it("belongs to the detail panel that shows the file", async () => {
  const held = Promise.withResolvers<SessionFileDownload | null>();
  let signalOfDownload: AbortSignal | undefined;
  let balance = 0;
  const onAttachmentsChange = vi.fn();
  const page = mountDetail(
    {
      kind: "markdown",
      content: "Synthetic file preview",
      fileDownload: {
        path: "notes.md",
        name: "notes.md",
        download: (next) => {
          signalOfDownload = next;
          return held.promise;
        },
      },
    },
    {
      attachmentRuntime: { connectionEpoch: 1 },
      attachmentChat: composerProps({
        onAttachmentsChange,
        onPendingReadsChange: (delta) => {
          balance += delta;
        },
      }),
    },
  );
  page.panel.attachment.attach();
  expect(balance).toBe(1);
  page.update({ content: { kind: "markdown", content: "Replacement preview" } });
  expect(signalOfDownload?.aborted).toBe(true);
  expect(balance).toBe(0);
  held.resolve({ filename: "notes.md", url: "/api/artifacts/download/notes/ticket" });
  await held.promise;
  await Promise.resolve();
  expect(onAttachmentsChange).not.toHaveBeenCalled();
});
