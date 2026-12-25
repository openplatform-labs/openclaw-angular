/** Ported from ui/src/pages/chat/components/chat-files-panel.test.ts. */
import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { SessionWorkspaceGetResult } from "@ui/api/types.ts";
import { readFileDraft, setFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import { createSessionWorkspaceProps } from "@ui/pages/chat/components/chat-session-workspace-panel.ts";
import { requestCloseSessionWorkspacePreview } from "@ui/pages/chat/components/chat-session-workspace-reader.ts";
import {
  clearSessionWorkspacePreviews,
  getSessionWorkspace,
  loadSessionWorkspace,
  openSessionWorkspacePreview,
  selectSessionWorkspacePreview,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import { openSessionWorkspaceFile } from "@ui/pages/chat/components/chat-session-workspace.ts";
import type { SessionWorkspaceHost } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { toastRecorder } from "../../../pages/chat/composer-state/testing/composer-page";
import { eventually } from "../../media/previews/testing/preview-page";
import { createPreviewPage } from "./preview-page";
import {
  createWorkspaceHost,
  fileFixture,
  mountSessionCatalog,
  nextWorkspaceUpdate,
  sessionCapability,
  textResponse,
} from "./testing/workspace-page";
import { describeWorkspaceRow, openWorkspaceRow } from "./workspace-row";

type FileResult = SessionWorkspaceGetResult;

function filePreview(host: SessionWorkspaceHost) {
  const preview = getSessionWorkspace(host).previews[0]!;
  if (preview.content.kind !== "file") {
    throw new Error("Expected file preview");
  }
  return { preview, content: preview.content };
}

const openPreview = (host: SessionWorkspaceHost, id: string, temporary = false) =>
  openSessionWorkspacePreview(
    host,
    id,
    id,
    { kind: "markdown", content: id },
    temporary ? "preview" : undefined,
  );

async function readFile(host: SessionWorkspaceHost, path: string, line?: number) {
  void openSessionWorkspaceFile(host, { path, ...(line === undefined ? {} : { line }) });
  await nextWorkspaceUpdate(host);
}

const macrotask = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

describe("open files of a workspace", () => {
  it.each([12, 200])(
    "projects %i held siblings only when a new folder listing arrives",
    async (count) => {
      const path = "reports/current.txt";
      const { host, getFile } = fileFixture(path, "current report", true);
      let visited = 0;
      const entries = Array.from({ length: count }, (_, index) => ({
        kind: "file" as const,
        path: `item-${index}.txt`,
        get name() {
          visited++;
          return this.path;
        },
      }));
      const listing = {
        sessionKey: host.sessionKey,
        root: "/workspace",
        files: [],
        browser: {
          path: "",
          entries: [...entries, { kind: "directory" as const, name: "reports", path: "reports" }],
        },
      };
      const pending = Promise.withResolvers<typeof listing>();
      const listFiles = vi.fn().mockResolvedValueOnce(listing).mockReturnValue(pending.promise);
      host.sessions.listFiles = listFiles;
      const { catalog, view } = mountSessionCatalog(host, {
        expanded: true,
        presentation: "desktop",
      });
      const rows = () => catalog.project()?.rows ?? [];
      await eventually(() => expect(rows()).toHaveLength(count + 1));
      visited = 0;
      view()!.onToggleDirectory!("reports");
      await eventually(() => {
        expect(rows()).toHaveLength(count + 1);
        expect(view()!.navigation?.expandedPaths).toContain("reports");
      });
      expect(visited).toBe(0);
      pending.resolve({
        ...listing,
        browser: { path: "reports", entries: [{ name: "current.txt", path, kind: "file" }] },
      });
      const children = () => catalog.childrenByPath().get("reports") ?? [];
      await eventually(() => expect(children()).toHaveLength(1));
      const settledVisits = visited;
      expect(settledVisits).toBeLessThanOrEqual(count);
      for (const expanded of [false, true]) {
        view()!.onToggleDirectory!("reports");
        TestBed.tick();
        expect(view()!.navigation?.expandedPaths.includes("reports")).toBe(expanded);
        expect(children()).toHaveLength(1);
      }
      const row = children()[0]!;
      openWorkspaceRow(row, view()!);
      await eventually(() => expect(filePreview(host).content.content).toBe("current report"));
      TestBed.tick();
      expect(describeWorkspaceRow(row, view()!).selected).toBe(true);
      expect(getFile).toHaveBeenCalledExactlyOnceWith(host.sessionKey, `/workspace/${path}`, {
        agentId: "main",
      });
      expect(listFiles.mock.calls.map(([, options]) => options.path)).toEqual(["", "reports"]);
      expect(children()).toHaveLength(1);
      expect(visited).toBe(settledVisits);
    },
  );

  it("opens a file while the catalog is read again", async () => {
    const { host, workspace } = fileFixture("inventory.csv", "notebooks");
    const listing = {
      sessionKey: host.sessionKey,
      root: "/workspace",
      files: [],
      browser: {
        path: "",
        entries: [{ name: "reports", path: "reports", kind: "directory" as const }],
      },
    };
    const pending = Promise.withResolvers<typeof listing>();
    onTestFinished(() => pending.resolve(listing));
    const listFiles = vi.fn().mockResolvedValueOnce(listing).mockReturnValue(pending.promise);
    host.sessions.listFiles = listFiles;
    const { catalog } = mountSessionCatalog(host, { expanded: true, presentation: "desktop" });
    await eventually(() => expect(catalog.project()?.rows).toHaveLength(1));
    loadSessionWorkspace(host, workspace);
    await vi.waitFor(() => expect(listFiles).toHaveBeenCalledTimes(2));
    await openSessionWorkspaceFile(host, { path: "inventory.csv" });
    TestBed.tick();
    expect(filePreview(host).content.content).toBe("notebooks");
    expect(catalog.read()).toEqual({ loading: false, refreshing: true, error: null });
    expect(catalog.project()?.rows).toHaveLength(1);
    expect(catalog.hasContents()).toBe(true);
    pending.resolve(listing);
    await workspace.readResult;
    TestBed.tick();
    // An explicit retry forgets the listing, so it shows a placeholder.
    listFiles.mockReturnValue(new Promise(() => {}));
    catalog.retry();
    TestBed.tick();
    expect(catalog.hasContents()).toBe(false);
    expect(catalog.noFiles()).toBe(false);
  });

  it("preserves a draft created during a read", async () => {
    const { host, response: initial, getFile } = fileFixture("draft.md");
    initial.file.hash = "old";
    const read = Promise.withResolvers<FileResult>();
    getFile.mockResolvedValueOnce(initial).mockReturnValue(read.promise);
    await readFile(host, "draft.md");
    const { preview, content } = filePreview(host);
    onTestFinished(() => setFileDraft(content, null));
    void openSessionWorkspaceFile(host, { path: "draft.md" });
    await vi.waitFor(() => expect(getFile).toHaveBeenCalledTimes(2));
    setFileDraft(content, { content: "UNSAVED", expectedHash: "old" });
    const updated = nextWorkspaceUpdate(host);
    read.resolve({ ...initial, file: { ...initial.file, content: "NEW", hash: "new" } });
    await updated;
    expect(preview.content).toBe(content);
    expect(readFileDraft(content)?.content).toBe("UNSAVED");
  });

  it.each(["session", "connection", "closed"])(
    "ignores a revalidation after its %s changes",
    async (change) => {
      const { host, response: initial, getFile } = fileFixture("stale.md");
      const read = Promise.withResolvers<FileResult>();
      getFile.mockResolvedValueOnce(initial).mockReturnValue(read.promise);
      await readFile(host, "stale.md");
      const { preview, content } = filePreview(host);
      void openSessionWorkspaceFile(host, { path: "stale.md" });
      await vi.waitFor(() => expect(getFile).toHaveBeenCalledTimes(2));
      if (change === "session") {
        host.sessionKey = "agent:main:other";
      } else if (change === "connection") {
        host.connectionEpoch += 1;
      } else {
        await requestCloseSessionWorkspacePreview(host, preview.id);
      }
      const workspace = getSessionWorkspace(host);
      read.resolve({ ...initial, file: { ...initial.file, content: "STALE" } });
      await macrotask();
      expect(preview.content).toBe(content);
      expect(workspace.previews).toEqual([]);
    },
  );

  it.each([
    ["notes.md", "older first", false, false],
    ["notes.md", "newer first", false, false],
    ["./notes.md", "newer first", false, false],
    ["notes.md", "older first", true, false],
    ["notes.md", "newer first", true, false],
    ["notes.md", "older first", true, true],
  ] as const)(
    "keeps latest alias intent after %s with %s (failed=%s, unrelated=%s)",
    async (olderPath, order, failed, unrelatedError) => {
      const { host, response, getFile, workspace } = fileFixture("notes.md", "CURRENT", true);
      const pending = new Map<string, PromiseWithResolvers<FileResult>>();
      getFile.mockResolvedValueOnce(response).mockImplementation((_key, path: string) => {
        const request = Promise.withResolvers<FileResult>();
        pending.set(path, request);
        return request.promise;
      });
      await readFile(host, "notes.md");
      const { preview: retained } = filePreview(host);
      void openSessionWorkspaceFile(host, { path: olderPath });
      void openSessionWorkspaceFile(host, { path: "/workspace/notes.md" });
      await vi.waitFor(() => expect(pending.size).toBe(2));
      const older = () => {
        const request = pending.get(olderPath)!;
        if (failed) {
          request.reject(new Error("Temporary read failure"));
        } else {
          request.resolve({ ...response, file: { ...response.file, content: "OLD" } });
        }
      };
      const newer = () => pending.get("/workspace/notes.md")!.resolve(response);
      const steps = order === "older first" ? [older, newer] : [newer, older];
      const firstUpdated = nextWorkspaceUpdate(host);
      steps[0]!();
      await firstUpdated;
      if (unrelatedError) {
        host.sessions.listFiles = vi.fn().mockRejectedValue(new Error("List failed"));
        loadSessionWorkspace(host, workspace, true);
        await nextWorkspaceUpdate(host);
        expect(workspace.error).toBe("List failed");
      }
      const secondUpdated = nextWorkspaceUpdate(host);
      steps[1]!();
      await secondUpdated;
      expect(workspace.previews).toEqual([retained]);
      expect(retained.content).toMatchObject({ content: "CURRENT" });
      expect(workspace.error).toBe(unrelatedError ? "List failed" : null);
    },
  );

  it("renders newer alias content before an older canonical read settles", async () => {
    const { host, response: initial, getFile } = fileFixture("notes.md", "INITIAL", true);
    const older = Promise.withResolvers<FileResult>();
    const newer = Promise.withResolvers<FileResult>();
    onTestFinished(() => older.resolve(initial));
    getFile
      .mockResolvedValueOnce(initial)
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    await openSessionWorkspaceFile(host, { path: "notes.md" });
    const { preview } = filePreview(host);
    const { view } = mountSessionCatalog(host);
    const page = createPreviewPage(
      () => {
        view();
        return { preview: getSessionWorkspace(host).previews[0]! };
      },
      { injector: createPageInjector() },
    );
    const shown = () => {
      const state = page();
      return state.status === "ready" && state.content.kind === "file" ? state.content.content : "";
    };
    await eventually(() => expect(shown()).toBe("INITIAL"));
    void openSessionWorkspaceFile(host, { path: "notes.md" });
    void openSessionWorkspaceFile(host, { path: "/workspace/notes.md" });
    newer.resolve({ ...initial, file: { ...initial.file, content: "CURRENT" } });
    await eventually(() => expect(shown()).toBe("CURRENT"));
    expect(getSessionWorkspace(host).previews).toEqual([preview]);
  });

  it.each([
    ["README.md", "/workspace/README.md", false],
    ["/workspace/README.md", "README.md", true],
  ] as const)("reconciles %s and %s with dirty=%s", async (firstPath, aliasPath, dirty) => {
    const { host, response, getFile, workspace } = fileFixture(
      "README.md",
      "Original buffer",
      true,
    );
    await readFile(host, firstPath, 2);
    const { preview: retained, content: original } = filePreview(host);
    if (dirty) {
      setFileDraft(original, { content: "Unsaved buffer", expectedHash: "original" });
      onTestFinished(() => setFileDraft(original, null));
    }
    getFile.mockResolvedValue({
      ...response,
      file: { ...response.file, content: "New disk buffer" },
    });
    await readFile(host, aliasPath, 7);
    expect(workspace.previews).toEqual([retained]);
    expect(retained.content).toMatchObject({
      content: dirty ? "Original buffer" : "New disk buffer",
      navigation: { line: 7 },
    });
    if (dirty) {
      expect(retained.content).toBe(original);
      expect(readFileDraft(original)?.content).toBe("Unsaved buffer");
    }
    expect(workspace.activePreviewId).toBe(retained.id);
    const revalidation = openSessionWorkspaceFile(host, { path: aliasPath, line: 9 });
    expect(retained.content).toMatchObject({ navigation: { line: 9 } });
    await vi.waitFor(() => expect(getFile).toHaveBeenCalledTimes(dirty ? 2 : 3));
    setFileDraft(original, null);
    await revalidation;
  });

  it("merges late aliases without stealing selection or replacing newer line intent", async () => {
    const { host, response, workspace, getFile } = fileFixture("README.md", "File contents", true);
    const pending = new Map<string, (value: FileResult) => void>();
    getFile.mockImplementation(
      (_key: string, path: string) =>
        new Promise<FileResult>((resolve) => {
          pending.set(path, resolve);
        }),
    );
    void openSessionWorkspaceFile(host, { path: "README.md", line: 2 });
    void openSessionWorkspaceFile(host, { path: "/workspace/README.md", line: 7 });
    await vi.waitFor(() => expect(pending.size).toBe(2));
    const aliasUpdated = nextWorkspaceUpdate(host);
    pending.get("/workspace/README.md")!(response);
    await aliasUpdated;
    const retained = workspace.previews[1]!;
    openPreview(host, "attachment:other");
    const olderUpdated = nextWorkspaceUpdate(host);
    pending.get("README.md")!(response);
    await olderUpdated;
    expect(workspace.previews).toHaveLength(2);
    expect(workspace.previews[0]).toBe(retained);
    expect(workspace.activePreviewId).toBe("attachment:other");
    expect(retained.content).toMatchObject({ navigation: { line: 7 } });
    void openSessionWorkspaceFile(host, { path: "README.md", line: 9 });
    expect(workspace.activePreviewId).toBe(retained.id);
    expect(retained.content).toMatchObject({ navigation: { line: 9 } });
    await vi.waitFor(() => expect(getFile).toHaveBeenCalledTimes(3));
  });

  it("reconciles canonical aliases for non-text previews", async () => {
    const { host, response, getFile, workspace } = fileFixture("asset.png", "iVBORw0KGgo=", true);
    Object.assign(response.file, {
      previewKind: "image",
      mimeType: "image/png",
      contentEncoding: "base64",
    });
    await readFile(host, "asset.png");
    const original = workspace.previews[0]!;
    await readFile(host, "/workspace/asset.png");
    expect(workspace.activePreviewId).toBe(original.id);
    getFile.mockResolvedValue({ ...response, file: { ...response.file, content: "TkVX" } });
    await readFile(host, "asset.png");
    expect(original.content).toMatchObject({ src: "data:image/png;base64,TkVX" });
    expect(workspace.previews).toEqual([original]);
  });

  it("uses the newest explicit line when the same file is reopened during its read", async () => {
    const read = Promise.withResolvers<FileResult>();
    const getFile = vi.fn().mockReturnValue(read.promise);
    const host = createWorkspaceHost({ sessions: sessionCapability({ getFile }) });
    void openSessionWorkspaceFile(host, { path: "pending.ts", line: 2 });
    void openSessionWorkspaceFile(host, { path: "pending.ts", line: 7 });
    const updated = nextWorkspaceUpdate(host);
    read.resolve(textResponse(host, "pending.ts", "one\ntwo"));
    await updated;
    expect(getSessionWorkspace(host).previews).toHaveLength(1);
    expect(filePreview(host).content).toMatchObject({ kind: "file", line: 7 });
    expect(getFile).toHaveBeenCalledOnce();
  });
});

describe("links between documents", () => {
  it.each(["managed", "unmanaged", "repository", "denied"] as const)(
    "validates a document link before reusing a dirty target (%s)",
    async (scope) => {
      const toasts = toastRecorder();
      const { host, response, getFile, workspace } = fileFixture(
        "reports/evidence.md",
        "Disk evidence",
        true,
      );
      const isRepository = scope === "repository";
      if (isRepository) {
        response.root = undefined;
        response.sessionKey = "agent:main:repository-source";
      }
      const requestPath = (path: string) => (isRepository ? path : `/workspace/${path}`);
      const managed = {
        workspaceId: "report-workspace",
        root: response.root ?? null,
        fileRoot: isRepository ? null : "/workspace/nested-cwd",
      };
      response.source = scope === "unmanaged" ? undefined : managed;
      await openSessionWorkspaceFile(host, {
        path: requestPath("reports/evidence.md"),
        sessionKey: response.sessionKey,
      });
      const { preview: retained, content: original } = filePreview(host);
      setFileDraft(original, { content: "Unsaved evidence", expectedHash: "original" });
      onTestFinished(() => setFileDraft(original, null));
      getFile.mockResolvedValue({
        ...response,
        file: {
          ...response.file,
          name: "report.md",
          path: "reports/report.md",
          workspacePath: "reports/report.md",
          content: "# Report",
        },
      });
      const sourcePreview = await openSessionWorkspaceFile(host, {
        path: requestPath("reports/report.md"),
        sessionKey: response.sessionKey,
      });
      if (sourcePreview?.content.kind !== "file") {
        throw new Error("Report did not open");
      }
      const source = sourcePreview.content;
      const held = Promise.withResolvers<FileResult>();
      getFile.mockImplementationOnce(() => held.promise);
      const link = { path: "evidence.md", relativeTo: source };
      const opening = openSessionWorkspaceFile(host, link, "preview");
      await vi.waitFor(() =>
        expect(getFile).toHaveBeenLastCalledWith(
          response.sessionKey,
          isRepository ? "./reports/evidence.md" : "/workspace/reports/evidence.md",
          { agentId: "main" },
        ),
      );
      expect(workspace.activePreviewId).toBe(sourcePreview.id);
      held.resolve(response);
      await opening;
      expect(workspace.activePreviewId).toBe(retained.id);
      expect(retained.content).toBe(original);
      expect(readFileDraft(original)?.content).toBe("Unsaved evidence");

      selectSessionWorkspacePreview(host, sourcePreview.id);
      if (scope === "denied") {
        getFile.mockRejectedValueOnce(new Error("Access denied"));
      } else {
        getFile.mockResolvedValueOnce(
          scope === "unmanaged"
            ? { ...response, root: "/replacement" }
            : { ...response, source: { ...managed, workspaceId: "replacement-workspace" } },
        );
      }
      await openSessionWorkspaceFile(host, link, "preview");
      expect(workspace.activePreviewId).toBe(sourcePreview.id);
      expect(workspace.error).toContain(scope === "denied" ? "Access denied" : "workspace changed");
      await eventually(() => expect(JSON.stringify(toasts())).toContain(workspace.error));
      expect(retained.content).toBe(original);
      expect(readFileDraft(original)?.content).toBe("Unsaved evidence");
    },
  );

  it.each([
    { path: "reports/report.md", link: "../../../outside.md", request: "./../../outside.md" },
    { path: "report.md", link: "missing.md", request: "./missing.md" },
  ])(
    "keeps rootless document target $link explicit and authorized by the Gateway",
    async ({ path, link, request }) => {
      const toasts = toastRecorder();
      const { host, response, getFile, workspace } = fileFixture(path, "# Report", true);
      response.root = undefined;
      const preview = await openSessionWorkspaceFile(host, { path });
      if (preview?.content.kind !== "file") {
        throw new Error("Report did not open");
      }
      const listFiles = vi.fn();
      host.sessions.listFiles = listFiles;
      getFile.mockRejectedValueOnce(
        new GatewayRequestError({
          code: "INVALID_REQUEST",
          message: "session file not found",
          details: { type: "session_file_not_found" },
        }),
      );
      await openSessionWorkspaceFile(host, { path: link, relativeTo: preview.content }, "preview");
      expect(getFile).toHaveBeenLastCalledWith(host.sessionKey, request, { agentId: "main" });
      expect(listFiles).not.toHaveBeenCalled();
      expect(workspace.activePreviewId).toBe(preview.id);
      expect(workspace.previews).toEqual([preview]);
      await eventually(() => expect(JSON.stringify(toasts())).toContain("session file not found"));
    },
  );
});

describe("closing previews", () => {
  it("restores the catalog without reading it until the files are shown", async () => {
    const host = createWorkspaceHost();
    const workspace = getSessionWorkspace(host);
    const listFiles = vi.fn().mockResolvedValue({
      sessionKey: host.sessionKey,
      files: [],
      browser: { path: "other", entries: [] },
    });
    host.sessions.listFiles = listFiles;
    workspace.browserPath = "catalog";
    workspace.browserSearch = "needle";
    workspace.filter = "read";
    Object.assign(workspace.tree!, {
      expandedPaths: ["", "catalog"],
      searchOpen: true,
      treeScroll: 40,
    });
    openPreview(host, "file:preview.md");
    createSessionWorkspaceProps(host).onBrowsePath("other");
    await workspace.readResult;
    listFiles.mockClear();

    clearSessionWorkspacePreviews(host);
    const { view, source } = mountSessionCatalog(host, { presented: false, expanded: true });
    expect(view()!.navigation).toMatchObject({
      browserPath: "catalog",
      browserSearch: "needle",
      filter: "read",
      expandedPaths: ["", "catalog"],
      searchOpen: true,
      treeVisible: true,
      treeScroll: 40,
    });
    expect(workspace.previews).toEqual([]);
    expect(view()!.activeId).toBeNull();
    source.set({ host, workspace: { presented: true, expanded: false } });
    TestBed.tick();
    expect(listFiles).not.toHaveBeenCalled();
    source.set({ host, workspace: { presented: true, expanded: true } });
    TestBed.tick();
    await workspace.readResult;
    expect(listFiles).toHaveBeenCalledExactlyOnceWith(host.sessionKey, {
      path: "",
      search: "needle",
      agentId: "main",
    });

    view()!.onBrowsePath("newer");
    await workspace.readResult;
    view()!.onSetFilter("changed");
    TestBed.tick();
    listFiles.mockClear();
    clearSessionWorkspacePreviews(host);
    TestBed.tick();
    expect(view()!.navigation).toMatchObject({
      browserPath: "newer",
      browserSearch: "",
      filter: "changed",
      treeVisible: true,
    });
    expect(listFiles).not.toHaveBeenCalled();
  });

  it("closes only the selected preview, and all of them after a reconnect", async () => {
    const host = createWorkspaceHost();
    openPreview(host, "file:a");
    openPreview(host, "file:b");
    await requestCloseSessionWorkspacePreview(host, "file:a");
    expect(getSessionWorkspace(host).activePreviewId).toBe("file:b");
    selectSessionWorkspacePreview(host, null);
    expect(getSessionWorkspace(host).previews).toHaveLength(1);
    host.connectionEpoch++;
    expect(getSessionWorkspace(host).previews).toEqual([]);
  });

  it("retains a dirty temporary editor when another preview opens", async () => {
    const { host } = fileFixture("draft.md");
    await openSessionWorkspaceFile(host, { path: "draft.md" });
    const { preview: loaded, content } = filePreview(host);
    await requestCloseSessionWorkspacePreview(host, loaded.id);
    const retained = openSessionWorkspacePreview(host, loaded.id, loaded.label, content, "preview");
    setFileDraft(content, { content: "UNSAVED", expectedHash: "old" });
    onTestFinished(() => setFileDraft(content, null));
    const next = openPreview(host, "next.md", true);
    expect(getSessionWorkspace(host).previews).toEqual([retained, next]);
    expect(retained.content).toBe(content);
    expect(retained.pinned).toBe(true);
    expect(readFileDraft(content)?.content).toBe("UNSAVED");
  });
});

describe("the page of one preview", () => {
  it("reports a failed read and shows the file after the next one, in the same tab", async () => {
    const first = Promise.withResolvers<FileResult>();
    const retry = Promise.withResolvers<FileResult>();
    const getFile = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise);
    const host = createWorkspaceHost({ sessions: sessionCapability({ getFile }) });
    void openSessionWorkspaceFile(host, { path: "retry.txt" });
    const preview = getSessionWorkspace(host).previews[0]!;
    const { view } = mountSessionCatalog(host);
    const page = createPreviewPage(
      () => {
        view();
        return { preview: getSessionWorkspace(host).previews[0]! };
      },
      { injector: createPageInjector() },
    );
    TestBed.tick();
    expect(page()).toEqual({ status: "loading" });
    first.reject(new Error("temporary failure"));
    await eventually(() =>
      expect(page()).toEqual({ status: "failed", message: "temporary failure" }),
    );
    void openSessionWorkspaceFile(host, { path: "retry.txt" });
    retry.resolve(textResponse(host, "retry.txt", "Ready"));
    await eventually(() =>
      expect(page()).toMatchObject({
        status: "ready",
        content: { kind: "file", content: "Ready" },
      }),
    );
    expect(getSessionWorkspace(host).previews).toEqual([preview]);
  });
});
