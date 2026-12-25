import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../media/previews/testing/preview-page";
import { createSessionWorkspaceView } from "./session-workspace";
import { stubResize } from "./testing/layout";
import {
  createWorkspace,
  createWorkspaceHost,
  file,
  sessionCapability,
  type WorkspaceFixture,
} from "./testing/workspace-page";
import { createMobileWorkspaceCatalog } from "./workspace-mobile-catalog";

let resize: ReturnType<typeof stubResize>;
beforeEach(() => {
  resize = stubResize();
});

const entry = (path: string, kind: "file" | "directory" = "file", size?: number) => ({
  kind,
  path,
  name: path.split("/").at(-1)!,
  ...(size === undefined ? {} : { size }),
});

function mountMobile(workspace: () => SessionWorkspaceProps, injector = createPageInjector()) {
  const root = document.createElement("div");
  const scroll = document.createElement("div");
  const content = document.createElement("div");
  const searchField = document.createElement("input");
  const breadcrumbs = document.createElement("div");
  scroll.append(content);
  root.append(searchField, breadcrumbs, scroll);
  document.body.append(root);
  onTestFinished(() => root.remove());
  const catalog = createMobileWorkspaceCatalog(
    workspace,
    {
      scroll: () => scroll,
      content: () => content,
      searchField: () => searchField,
      breadcrumbs: () => breadcrumbs,
    },
    { injector },
  );
  TestBed.tick();
  return { catalog, scroll, content, searchField, breadcrumbs };
}

function mountFixture(overrides: WorkspaceFixture) {
  const workspace = signal(createWorkspace({ presentation: "mobile", ...overrides }));
  return {
    ...mountMobile(workspace),
    update(patch: WorkspaceFixture) {
      workspace.set(createWorkspace({ presentation: "mobile", ...overrides, ...patch }));
      TestBed.tick();
    },
  };
}

describe("the file catalog of the phone", () => {
  it("groups the files of the session and of the workspace", () => {
    const onOpenFile = vi.fn();
    const onOpenArtifact = vi.fn();
    const onBrowsePath = vi.fn();
    const { catalog } = mountFixture({
      onOpenFile,
      onOpenArtifact,
      onBrowsePath,
      list: {
        files: [
          file("src/changed.ts"),
          { ...file("notes.md", "read"), missing: true },
          // The same file under its other name.
          { ...file("/workspace/a.md", "read"), workspacePath: "a.md" },
          { ...file("a.md", "read"), workspacePath: "a.md" },
        ],
        artifacts: [
          {
            id: "chart",
            title: "Chart.png",
            type: "file",
            mimeType: "image/png",
            download: { mode: "bytes" },
          },
        ],
        browser: { path: "", entries: [entry("docs", "directory"), entry("read.me")] },
      },
    });
    expect(catalog.status()).toEqual({ kind: "ready" });
    expect(catalog.groups().map(({ kind, count, expanded }) => [kind, count, expanded])).toEqual([
      ["changed", 1, true],
      ["read", 2, false],
      ["artifacts", 1, false],
      ["workspace", 2, true],
    ]);
    const [changed, read, artifacts, workspace] = catalog.groups().map(({ rows }) => rows);
    expect(changed![0]).toMatchObject({
      label: "src/changed.ts",
      parts: { stem: "changed", extension: ".ts" },
      parent: "src",
      kind: "code",
      detail: null,
    });
    expect(read![0]).toMatchObject({ detail: "Missing", parent: null });
    expect(artifacts![0]).toMatchObject({ kind: "image" });
    expect(workspace![0]).toMatchObject({ kind: "folder", parts: { stem: "docs", extension: "" } });
    changed![0]!.open();
    artifacts![0]!.open();
    workspace![0]!.open();
    workspace![1]!.open();
    expect(onOpenFile.mock.calls).toEqual([
      ["src/changed.ts", "session"],
      ["read.me", "workspace"],
    ]);
    expect(onOpenArtifact).toHaveBeenCalledExactlyOnceWith("chart");
    expect(onBrowsePath).toHaveBeenCalledExactlyOnceWith("docs");
  });

  it("shows a folder with an escaped name as one page and leads back", () => {
    const onBrowsePath = vi.fn();
    const { catalog } = mountFixture({
      onBrowsePath,
      browserPath: "./@team",
      list: {
        files: [file("hidden-here.md")],
        browser: { path: "./@team", entries: [entry("./@team/plan.md", "file", 2048)] },
      },
    });
    expect(catalog.groups()).toHaveLength(1);
    expect(catalog.groups()[0]).toMatchObject({
      kind: "workspace",
      expanded: true,
      rows: [{ detail: "2 KB", parent: null }],
    });
    const folder = catalog.folder()!;
    expect(folder.breadcrumbs.map(({ path, label, current }) => [path, label, current])).toEqual([
      ["", "Root", false],
      ["./@team", "@team", true],
    ]);
    expect(catalog.searchLabel()).toContain("@team");
    folder.back();
    expect(onBrowsePath).toHaveBeenCalledExactlyOnceWith("");
  });

  it("tells an empty, an unavailable and an unread workspace apart", async () => {
    const { catalog, update } = mountFixture({ connected: false });
    expect(catalog.status()).toMatchObject({ kind: "unavailable" });
    update({ connected: true });
    expect(catalog.status()).toEqual({ kind: "loading" });
    expect(catalog.busy()).toBe(true);
    update({ list: { files: [] } });
    expect(catalog.status()).toMatchObject({ kind: "unavailable" });
    update({ list: { files: [], browser: { path: "", entries: [] } } });
    expect(catalog.status()).toMatchObject({ kind: "empty" });
    expect(catalog.busy()).toBe(false);
    update({ list: { files: [] }, browserPath: "gone" });
    expect(catalog.status()).toMatchObject({ kind: "unavailable" });
    update({ list: { files: [] }, error: "Files refresh failed" });
    expect(catalog.status()).toEqual({ kind: "error", message: "Files refresh failed" });
    expect(catalog.groups()).toEqual([]);
  });

  it("answers a search only with the listing of that search", () => {
    const onSearchOpenChange = vi.fn();
    const { catalog, update, searchField } = mountFixture({
      onSearchOpenChange,
      browserSearch: "PLAN",
      list: { files: [file("plan.md")], browser: { path: "", search: "pl", entries: [] } },
    });
    expect(catalog.status()).toEqual({ kind: "loading" });
    update({
      list: {
        files: [file("plan.md"), file("other.md")],
        browser: {
          path: "",
          search: "plan",
          truncated: true,
          entries: [entry("docs/plan-b.md")],
        },
      },
    });
    const groups = catalog.groups();
    expect(groups.map(({ kind, count }) => [kind, count])).toEqual([
      ["changed", 1],
      ["workspace", 1],
    ]);
    expect(groups[1]).toMatchObject({
      rows: [{ parent: "docs" }],
      notice: { offersBrowsing: true },
    });
    catalog.browseFiles();
    expect(onSearchOpenChange).toHaveBeenCalledExactlyOnceWith(false);
    expect(document.activeElement).toBe(searchField);
  });

  it("saves the scroll position of each folder and returns to it", async () => {
    const listFiles = vi.fn(async (_key: string, options?: { path?: string }) => ({
      sessionKey: "agent:main:files",
      files: [],
      browser: options?.path
        ? { path: options.path, entries: [entry("docs/a.md")] }
        : { path: "", entries: [entry("docs", "directory")] },
    }));
    const host = createWorkspaceHost({ sessions: sessionCapability({ listFiles }) });
    const injector = createPageInjector();
    const view = createSessionWorkspaceView(
      () => ({ host, workspace: { expanded: true, presentation: "mobile" } }),
      { injector },
    );
    TestBed.tick();
    const { catalog, scroll } = mountMobile(() => view()!, injector);
    await eventually(() => expect(catalog.groups()).toHaveLength(1));
    scroll.scrollTop = 64;
    catalog.scrolled();
    expect(host.sessionWorkspaceState!.mobileNavigation?.scrollTop).toBe(64);
    catalog.groups()[0]!.rows[0]!.open();
    await eventually(() => expect(catalog.folder()).not.toBeNull());
    await eventually(() => expect(catalog.status()).toEqual({ kind: "ready" }));
    expect(scroll.scrollTop).toBe(host.sessionWorkspaceState!.mobileNavigation?.scrollTop);
    catalog.folder()!.back();
    await eventually(() => {
      expect(catalog.folder()).toBeNull();
      expect(catalog.status()).toEqual({ kind: "ready" });
    });
    catalog.groups()[0]!.toggle();
    TestBed.tick();
    expect(catalog.groups()[0]!.expanded).toBe(false);
  });

  it("fades the ends that hide content", () => {
    const { catalog, scroll } = mountFixture({ list: { files: [file("a.md")] } });
    Object.defineProperty(scroll, "scrollHeight", { value: 300 });
    Object.defineProperty(scroll, "clientHeight", { value: 100 });
    resize(scroll, 320, 100);
    expect(catalog.fades()).toEqual({ top: false, bottom: true });
    scroll.scrollTop = 100;
    catalog.scrolled();
    expect(catalog.fades()).toEqual({ top: true, bottom: true });
    scroll.scrollTop = 200;
    catalog.scrolled();
    expect(catalog.fades()).toEqual({ top: true, bottom: false });
  });
});
