import { TestBed } from "@angular/core/testing";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { describe, expect, it, vi } from "vitest";
import type { FilesPanelDetail } from "../../../chat/side-panel/files";
import { message } from "../live-events/testing/live-chat-fixture";
import { createPanelsFixture } from "./testing/pane-panels-fixture";
import { createWorkspacePanel } from "./workspace-panel";

const listed = (path: string) => ({
  path,
  workspacePath: path,
  name: path,
  kind: "modified",
  missing: false,
});

/** The files panel of a pane whose session has two files. */
async function openFiles(init: { root?: string | null; paneWidth?: number } = {}) {
  const root = init.root === null ? undefined : (init.root ?? "/workspace");
  const pane = await createPanelsFixture({
    slots: ["workspace"],
    methods: ["sessions.files.list", "sessions.files.get"],
    paneWidth: init.paneWidth,
    handlers: {
      "sessions.files.list": ({ sessionKey }) => ({
        sessionKey,
        root,
        files: [listed("a.txt"), listed("b.txt")],
        browser: { path: "", entries: [] },
      }),
      "sessions.files.get": ({ sessionKey, path }) => ({
        sessionKey,
        root,
        file: {
          ...listed(String(path)),
          previewKind: "text",
          contentEncoding: "utf8",
          content: `Text of ${String(path)}`,
        },
      }),
      "artifacts.list": () => ({ artifacts: [] }),
    },
  });
  pane.panels.callbacks().openSlot("workspace");
  await pane.settle();
  const files = TestBed.runInInjectionContext(() => createWorkspacePanel(pane.data()));
  await pane.settle();
  const open = async (path: string, disposition?: "pinned" | "preview") => {
    files.workspace()?.onOpenFile(path, "session", disposition);
    await pane.settle();
  };
  const active = () => {
    const { activeId, previews } = files.files();
    const preview = previews.find(({ id }) => id === activeId);
    if (!preview) {
      throw new Error("No file is open.");
    }
    return preview;
  };
  const labels = () => files.files().previews.map(({ label }) => label);
  /** The page of the file on screen, as the files panel makes it. */
  const detail = () => {
    const { id, content } = active();
    if (content.kind === "loading") {
      throw new Error("The file is not read yet.");
    }
    const page: FilesPanelDetail = {
      content: content as SidebarContent,
      previewId: id,
      onBrowseFiles: vi.fn(),
    };
    return { page, props: files.detail(() => page) };
  };
  return { pane, files, open, active, labels, detail };
}

describe("the files of a session in the side panel", () => {
  it("lists them and opens each in a page", async () => {
    const { pane, files, open, active, labels } = await openFiles();
    expect(files.workspace()?.list?.files.map(({ path }) => path)).toEqual(["a.txt", "b.txt"]);
    expect(files.files()).toMatchObject({ previews: [], activeId: null, treeVisible: true });

    await open("a.txt", "pinned");
    await open("b.txt", "pinned");
    expect(labels()).toEqual(["a.txt", "b.txt"]);
    expect(active().content).toMatchObject({ kind: "file", content: "Text of b.txt" });

    const [first, second] = files.files().previews;
    files.files().onSelect(first?.id ?? null);
    await pane.settle();
    expect(files.files().activeId).toBe(first?.id);
    await files.files().onClose(first?.id ?? "");
    await pane.settle();
    expect(labels()).toEqual(["b.txt"]);
    expect(files.files().activeId).toBe(second?.id);
  });

  it("shows no page of a pane that is not on screen", async () => {
    const { pane, files, open } = await openFiles();
    await open("a.txt");
    expect(files.catalogPresented()).toBe(true);
    pane.presented.set(false);
    expect(files.files()).toMatchObject({ previews: [], activeId: null });
    expect(files.catalogPresented()).toBe(false);
  });

  it("keeps a file that the reader uses, and replaces one that was only looked at", async () => {
    const { pane, open, active, labels, detail } = await openFiles();
    await open("a.txt", "preview");
    expect(active().pinned).toBe(false);
    await open("b.txt", "preview");
    expect(labels()).toEqual(["b.txt"]);

    const { page, props } = detail();
    if (page.content.kind !== "file") {
      throw new Error("The page shows no file.");
    }
    // Of the file that was there before
    props().onFileInteraction?.({ ...page.content }, "copy");
    expect(active().pinned).toBe(false);
    props().onFileInteraction?.(page.content, "copy");
    await pane.settle();
    expect(active().pinned).toBe(true);
    await open("a.txt", "preview");
    expect(labels()).toEqual(["b.txt", "a.txt"]);
  });

  it("gives the viewer the same functions while the panel changes", async () => {
    const { open, detail, files } = await openFiles();
    await open("a.txt", "preview");
    const { props } = detail();
    const before = props();
    await open("b.txt", "pinned");
    expect(props()).not.toBe(before);
    expect(props().onFileDraftChange).toBe(before.onFileDraftChange);
    expect(props().onFileInteraction).toBe(before.onFileInteraction);
    expect(props().onBrowseFiles).toBe(before.onBrowseFiles);
    expect(files.files().previews.length).toBeGreaterThan(0);
  });

  it("marks only the page in front as active", async () => {
    const { pane, open, detail } = await openFiles();
    await open("a.txt", "pinned");
    const first = detail();
    expect(first.props().active).toBe(true);
    await open("b.txt", "pinned");
    expect(first.props().active).toBe(false);
    const second = detail();
    expect(second.props().active).toBe(true);
    pane.visuallyPresented.set(false);
    expect(second.props().active).toBe(false);
  });

  it("shows the folder of a file in its page, and the file again", async () => {
    const { pane, files, open, detail } = await openFiles();
    await open("a.txt", "pinned");
    const { page, props } = detail();
    expect(props().fileWorkspace).toMatchObject({ path: "a.txt", showingFolder: false });
    props().fileWorkspace?.onBrowsePath("");
    await pane.settle();
    expect(props().fileWorkspace?.showingFolder).toBe(true);
    expect(props().active).toBe(false);
    expect(files.files().folderView).toBe(true);
    // The same file from the list
    await open("a.txt", "pinned");
    expect(files.files().activeId).toBe(page.previewId);
    expect(props().fileWorkspace?.showingFolder).toBe(false);
    expect(props().active).toBe(true);
  });

  it("offers no folder for a file outside the workspace", async () => {
    const { open, detail } = await openFiles({ root: null });
    await open("a.txt", "pinned");
    expect(detail().props().fileWorkspace).toBeUndefined();
  });

  it("goes back from a file to the list on a phone", async () => {
    const { pane, files, open, detail } = await openFiles({ paneWidth: 390 });
    pane.mergedChrome.set(true);
    pane.panels.navigateMobileHost({ area: "panels", slot: "workspace" });
    await pane.settle();
    await open("a.txt", "pinned");
    const { props } = detail();
    expect(props().filePresentation).toBe("mobile");
    expect(files.catalogPresented()).toBe(false);
    props().fileBack?.onBack();
    await pane.settle();
    expect(files.files().activeId).toBeNull();
    expect(files.catalogPresented()).toBe(true);
  });

  it("lists the attachments of the conversation as they arrive", async () => {
    const { pane, files } = await openFiles();
    const names = () => files.workspace()?.transcriptAttachments?.entries.map(({ label }) => label);
    const upload = (seq: number, fileName: string) =>
      message("user", "", {
        __openclaw: {
          id: `message-${seq}`,
          seq,
          media: [{ url: `media://inbound/${fileName}`, kind: "document", fileName }],
        },
      });
    expect(names()).toEqual([]);
    pane.host.chatMessages = [upload(1, "plan.pdf")];
    expect(names()).toEqual(["plan.pdf"]);
    pane.host.chatMessages = [upload(1, "plan.pdf"), upload(2, "budget.pdf")];
    expect(names()).toEqual(["plan.pdf", "budget.pdf"]);
  });
});
