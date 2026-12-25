import { TestBed } from "@angular/core/testing";
import {
  readPanelHostedTabs,
  PANEL_HOSTED_TABS_CHANGE_EVENT,
} from "@ui/components/panel-hosted-tabs.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import {
  registerChatAttachmentPayload,
  releaseChatAttachmentPayloads,
} from "@ui/pages/chat/attachment-payload-store.ts";
import type { AttachmentSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { pastedTextActions } from "../../composer-menus/attachments/pasted-text";
import { eventually } from "../../media/previews/testing/preview-page";
import { composerProps } from "./testing/detail-page";
import { mountDetailView, stubLayoutObservers } from "./testing/detail-view";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(stubLayoutObservers);
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PNG = "data:image/png;base64,cG5n";
const phone = { filePresentation: "mobile", embedded: true };

it("says when there is nothing to show", () => {
  const page = mountDetailView(null);
  expect(page.get(".sidebar-content > .muted").textContent).toBe("No content available");
  expect(page.get(".sidebar-title").textContent).toBe("Tool details");
});

it("shows rendered text, then its source as one block of code", async () => {
  const page = mountDetailView({ kind: "markdown", content: "**Bold** ```x```" });
  await eventually(() => expect(page.query("article strong")?.textContent).toBe("Bold"));
  expect(page.get(".sidebar-title").textContent).toBe("Markdown preview");
  page.press("View raw text");
  await eventually(() => expect(page.query("article pre")?.textContent).toContain("**Bold**"));
  expect(page.query("article strong")).toBeNull();
  expect(page.hasButton("View raw text")).toBe(false);
  page.set({ content: { kind: "markdown", content: "  " } });
  expect(page.query(".sidebar-markdown-empty")).not.toBeNull();
  expect(page.query("article")).toBeNull();
});

it("opens a workspace file from a link with the owner of the text", async () => {
  const onOpenWorkspaceFile = vi.fn();
  const page = mountDetailView(
    {
      kind: "markdown",
      content: "See `ui/src/pages/chat/chat-view.ts:362`",
      fileLinkSessionKey: "agent:research:report",
    },
    { onOpenWorkspaceFile },
  );
  await eventually(() => expect(page.query("a[data-file-path]")).not.toBeNull());
  page.get("a[data-file-path]").click();
  expect(onOpenWorkspaceFile).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      path: "ui/src/pages/chat/chat-view.ts",
      line: 362,
      sessionKey: "agent:research:report",
    }),
  );
});

it("offers the commands of a file whose text came with the message", async () => {
  const onRevealInWorkspace = vi.fn();
  const download = vi.fn(async () => null);
  const page = mountDetailView(
    {
      kind: "markdown",
      content: "Text",
      fileDownload: { path: "docs/a.md", name: "a.md", download },
    },
    { onRevealInWorkspace },
  );
  expect(page.get(".sidebar-title").textContent).toBe("a.md");
  expect(page.get(".sidebar-file-view__path").textContent).toBe("docs/a.md");
  expect(page.query(".sidebar-markdown-shell__toolbar")).toBeNull();
  page.press("Show in files");
  expect(onRevealInWorkspace).toHaveBeenCalledExactlyOnceWith("docs/a.md");
  page.set(phone);
  expect(page.query(".sidebar-file-mobile__fallback-download button")).not.toBeNull();
});

it("opens a picture in the large view", () => {
  const onOpenImage = vi.fn();
  const content = { kind: "image" as const, src: PNG, title: "Boat" };
  const page = mountDetailView(content, { onOpenImage });
  expect(page.get(".chat-tool-card__preview-image").getAttribute("alt")).toBe("Boat");
  page.press("Open image Boat");
  expect(onOpenImage).toHaveBeenCalledExactlyOnceWith({ src: PNG, title: "Boat" });
  page.set(phone);
  expect(page.get(".sidebar-file-mobile__identity").getAttribute("aria-label")).toBe("Boat");
  page.get(".sidebar-file-mobile__image button").click();
  expect(onOpenImage).toHaveBeenCalledTimes(2);
});

it("shows an image file with its own commands", async () => {
  const onOpenImage = vi.fn();
  const file = { path: "art/boat.png", root: "/repo", download: vi.fn(async () => null) };
  const page = mountDetailView(
    { kind: "image", src: PNG, title: "boat.png", file },
    { onOpenImage },
  );
  const image = page.get<HTMLImageElement>("section.sidebar-image-view img");
  image.dispatchEvent(new Event("error"));
  TestBed.tick();
  expect(page.get(".sidebar-image-view__canvas [role=alert]").textContent).toContain("image");
  image.dispatchEvent(new Event("load"));
  TestBed.tick();
  expect(page.query(".sidebar-image-view__canvas [role=alert]")).toBeNull();
  page.button("Image actions").click();
  await page.settle();
  await eventually(() => page.menuItem("Copy relative path"));
  expect(page.menuItem("Copy path")).toBeDefined();
  page.get<HTMLButtonElement>("button.sidebar-image-view__image").click();
  await eventually(() =>
    expect(onOpenImage).toHaveBeenCalledExactlyOnceWith({ src: PNG, title: "boat.png" }),
  );
});

it("offers only the download of a file that has no preview", () => {
  const page = mountDetailView({
    kind: "attachment",
    title: "bundle.zip",
    mimeType: "application/zip",
    file: { path: "out/bundle.zip", download: vi.fn(async () => null) },
  });
  expect(page.get("app-panel-empty-state").textContent).toContain("Preview unavailable");
  expect(page.get(".sidebar-file-view__path").textContent).toBe("out/bundle.zip");
  expect(page.all("app-file-download-button button")).toHaveLength(2);
});

const attachment = (patch: Partial<AttachmentSidebarContent> = {}): AttachmentSidebarContent => ({
  kind: "attachment",
  title: "report.zip",
  mimeType: "application/zip",
  ...patch,
});

it("downloads an attachment, says why that failed, and tries again", async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL() {} }),
  );
  const first = Promise.withResolvers<Blob | null>();
  const download = vi
    .fn<NonNullable<AttachmentSidebarContent["download"]>>()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(new Blob(["bytes"]));
  const page = mountDetailView(attachment({ download }), phone);
  const button = page.get<HTMLButtonElement>(".sidebar-file-mobile__rail-actions > button");
  button.click();
  TestBed.tick();
  expect(button.disabled).toBe(true);
  expect(button.getAttribute("aria-busy")).toBe("true");
  first.reject(new Error("Storage is offline"));
  await eventually(() => expect(page.query("[role=alert]")?.textContent).toContain("offline"));
  button.click();
  await eventually(() => expect(click).toHaveBeenCalledOnce());
  expect(page.query("[role=alert]")).toBeNull();
  expect(button.disabled).toBe(false);
});

it.each(["pdf", "text", "video", "audio", "image", "file"] as const)(
  "gives the %s attachment to its own view",
  async (kind) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );
    const cases = {
      pdf: ["application/pdf", "openclaw-chat-pdf-preview"],
      text: ["text/plain", "openclaw-chat-text-attachment"],
      video: ["video/mp4", "openclaw-chat-video-player"],
      audio: ["audio/wav", "openclaw-chat-audio-player"],
      image: ["image/png", "app-attachment-state-card img"],
      file: ["application/zip", "app-compact-attachment-card"],
    } as const;
    const [mimeType, selector] = cases[kind];
    const page = mountDetailView(
      attachment({ title: `a.${kind}`, mimeType, src: `/__openclaw__/assistant-media?id=${kind}` }),
    );
    await eventually(() =>
      expect(page.query(`.sidebar-attachment-preview ${selector}`)).not.toBeNull(),
    );
    expect(page.get(".sidebar-content").hasAttribute("data-flush")).toBe(true);
  },
);

it("puts a pasted text back into the message field, or removes it", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("Preserve this paste")),
  );
  const paste = registerChatAttachmentPayload({
    attachment: { id: "paste", mimeType: "text/plain", fileName: "paste.txt", origin: "paste" },
    dataUrl: "data:text/plain,Preserve%20this%20paste",
    file: new File(["Preserve this paste"], "paste.txt", { type: "text/plain" }),
  });
  onTestFinished(() => releaseChatAttachmentPayloads([paste]));
  let attachments: ChatAttachment[] = [paste];
  let opened: AttachmentSidebarContent | undefined;
  const chat = composerProps({
    getAttachments: () => attachments,
    onAttachmentsChange: (next) => {
      attachments = next;
    },
    onDraftChange: vi.fn(),
    onOpenSidebar: (content) => {
      if (content.kind === "attachment") {
        opened = content;
      }
    },
  });
  pastedTextActions(paste, () => chat).open?.();
  const page = mountDetailView(opened ?? null, { attachmentChat: chat });
  await eventually(() => expect(page.hasButton("Show in text field")).toBe(true));
  expect(page.hasButton("Remove paste.txt")).toBe(true);
  page.press("Remove paste.txt");
  expect(attachments).toEqual([]);
  expect(chat.onDraftChange).not.toHaveBeenCalled();
});

it("is a tab of the side panel while it shows a running app", () => {
  const release = vi.fn();
  const view = Object.assign(document.createElement("div"), {
    presentInSidebar: vi.fn(() => release),
  });
  const changes = vi.fn();
  document.body.addEventListener(PANEL_HOSTED_TABS_CHANGE_EVENT, changes);
  onTestFinished(() => document.body.removeEventListener(PANEL_HOSTED_TABS_CHANGE_EVENT, changes));
  const page = mountDetailView(null);
  changes.mockClear();
  page.set({
    content: {
      kind: "mcp-app-preview",
      title: "Board",
      view,
      appIdentity: { label: "Board", icons: [{ src: PNG }] },
    },
  });
  expect(changes).toHaveBeenCalledOnce();
  const tabs = readPanelHostedTabs(page.element);
  expect(tabs?.hostedTabs).toEqual([
    { id: "mcp-app", label: "Board", source: { kind: "app", icons: [{ src: PNG }] } },
  ]);
  expect(tabs?.activeHostedTabId).toBe("mcp-app");
  expect(view.presentInSidebar).toHaveBeenCalledExactlyOnceWith(
    page.get(".mcp-app-sidebar-target"),
  );
  const closed = vi.fn();
  page.element.addEventListener("chat-detail-panel-close", closed);
  void tabs?.closeHostedTab("mcp-app");
  expect(closed).toHaveBeenCalledOnce();
  page.set({ content: null });
  expect(release).toHaveBeenCalledOnce();
  expect(readPanelHostedTabs(page.element)?.hostedTabs).toEqual([]);
});

it("shows a canvas document in a sandboxed frame, and its source below", async () => {
  const page = mountDetailView({
    kind: "canvas",
    docId: "a",
    title: "Chart",
    entryUrl: "/__openclaw__/canvas/documents/a/index.html",
    preferredHeight: 320,
    rawText: '{"a":1}',
  });
  const frame = page.get<HTMLIFrameElement>(".chat-tool-card__preview-panel > iframe");
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.className).toBe("chat-tool-card__preview-frame");
  expect(frame.style.height).toBe("320px");
  page.press("View raw text");
  await eventually(() => expect(page.query("article pre")?.textContent).toContain('{"a":1}'));
  expect(page.query("iframe")).toBeNull();
});
