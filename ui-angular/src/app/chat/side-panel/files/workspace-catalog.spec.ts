import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { sessionWorkspaceForHost } from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  createPageInjector,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../media/previews/testing/preview-page";
import { createDirectoryBranch, openFolder, opensInPlace } from "./directory-branch";
import { createSessionWorkspaceView, type SessionWorkspaceSource } from "./session-workspace";
import {
  createWorkspace,
  createWorkspaceHost,
  file,
  mountCatalog,
  mountSessionCatalog,
  sessionCapability,
  type WorkspaceFixture,
} from "./testing/workspace-page";
import { createWorkspaceRead } from "./workspace-read";
import {
  createWorkspaceRowDownload,
  describeWorkspaceRow,
  formatWorkspaceFileSize,
  openWorkspaceRow,
} from "./workspace-row";

type List = NonNullable<SessionWorkspaceProps["list"]>;
const names = (rows: readonly { path: string }[] | undefined) => rows?.map(({ path }) => path);
const entry = (path: string, kind: "file" | "directory" = "file") => ({
  kind,
  path,
  name: path.split("/").at(-1)!,
});

describe("the read of a folder", () => {
  function mountRead(overrides: WorkspaceFixture) {
    const workspace = signal(createWorkspace(overrides));
    const read = createWorkspaceRead(workspace, { injector: createPageInjector() });
    TestBed.tick();
    return {
      read,
      update(patch: Partial<SessionWorkspaceProps>) {
        workspace.update((current) => ({ ...current, ...patch }));
        TestBed.tick();
      },
    };
  }

  it("shows a placeholder for a new place, and keeps the files while the same place is read", async () => {
    const first = Promise.withResolvers<void>();
    const { read, update } = mountRead({ loading: true, readResult: first.promise });
    expect(read()).toEqual({ loading: true, refreshing: false, error: null });
    first.resolve();
    await eventually(() => expect(read().loading).toBe(false));
    const second = Promise.withResolvers<void>();
    update({ readResult: second.promise });
    expect(read()).toEqual({ loading: false, refreshing: true, error: null });
    update({ browserPath: "docs" });
    expect(read()).toMatchObject({ loading: true, refreshing: false });
    second.resolve();
    await eventually(() => expect(read().loading).toBe(false));
  });

  it("ignores the end of a read that was replaced", async () => {
    const older = Promise.withResolvers<void>();
    const { read, update } = mountRead({ loading: true, readResult: older.promise });
    update({ readResult: new Promise<void>(() => {}) });
    older.reject(new Error("Old failure"));
    await older.promise.catch(() => {});
    TestBed.tick();
    expect(read()).toMatchObject({ loading: true, error: null });
  });

  it("reports the error of the store or of the read", async () => {
    const { read, update } = mountRead({ error: "Files refresh failed" });
    expect(read().error).toBe("Files refresh failed");
    const failed = Promise.reject(new Error("Gateway busy"));
    update({ error: null, readResult: failed });
    await eventually(() => expect(read().error).toBe("Gateway busy"));
  });
});

describe("the plain catalog", () => {
  it("opens a folder of a search as a folder, not as a file", () => {
    const onBrowsePath = vi.fn();
    const onOpenFile = vi.fn();
    const { catalog, workspace } = mountCatalog(
      createWorkspace({
        browserSearch: "reports",
        onBrowsePath,
        onOpenFile,
        list: {
          files: [],
          browser: {
            path: "",
            search: "reports",
            entries: [entry("reports/monthly", "directory")],
          },
        },
      }),
    );
    expect(catalog.plain()).toBe(true);
    expect(catalog.search.open()).toBe(true);
    const project = catalog.project()!;
    expect(project).toMatchObject({ heading: null, expanded: true, resultsFor: "reports" });
    const [row] = project.rows;
    expect(opensInPlace(row!, workspace())).toBe(false);
    expect(describeWorkspaceRow(row!, workspace(), { directory: true })).toMatchObject({
      label: "reports/monthly",
      hasActions: false,
    });
    openFolder(row!, workspace());
    expect(onBrowsePath).toHaveBeenCalledExactlyOnceWith("reports/monthly");
    expect(onOpenFile).not.toHaveBeenCalled();
  });

  it("shows what is known of a missing file and only refuses its download", () => {
    const onDownloadFile = vi.fn();
    const onOpenFile = vi.fn();
    const { catalog, workspace } = mountCatalog(
      createWorkspace({
        onDownloadFile,
        onOpenFile,
        list: { files: [{ ...file("missing.md"), missing: true, size: 2048 }] },
      }),
    );
    const [first] = catalog.session()!.entries;
    if (first?.kind !== "file") {
      throw new Error("Expected a file");
    }
    expect(describeWorkspaceRow(first.file, workspace())).toMatchObject({
      name: "missing.md",
      parts: { stem: "missing", extension: ".md" },
      details: "2 KB",
      missing: true,
      activity: { changed: true },
      hasActions: true,
    });
    createWorkspaceRowDownload(() => first.file, workspace, {
      injector: createPageInjector(),
    }).start();
    expect(onDownloadFile).not.toHaveBeenCalled();
    openWorkspaceRow(first.file, workspace());
    expect(onOpenFile).toHaveBeenCalledExactlyOnceWith("missing.md", "session", undefined);
  });

  it("formats sizes", () => {
    expect([undefined, -1, 0, 512, 2048, 1_572_864].map(formatWorkspaceFileSize)).toEqual([
      "",
      "",
      "0 B",
      "512 B",
      "2 KB",
      "1.5 MB",
    ]);
  });

  it("offers the way up from a folder that is gone", () => {
    const { catalog, update } = mountCatalog(
      createWorkspace({ browserPath: "docs/old", list: { files: [] } }),
    );
    expect(catalog.folderUnavailable()).toBe(true);
    expect(catalog.parentPath()).toBe("docs");
    expect(catalog.noFiles()).toBe(false);
    update({ browserPath: "" });
    expect(catalog.folderUnavailable()).toBe(false);
    expect(catalog.noFiles()).toBe(true);
  });
});

describe("the download of a row", () => {
  it.each(
    (["session", "workspace"] as const).flatMap((origin) =>
      (["connection", "removal"] as const).map((changed) => ({ origin, changed })),
    ),
  )("of a $origin file is not saved after $changed", async ({ origin, changed }) => {
    const pending = Promise.withResolvers<{ filename: string; url: string }>();
    const onDownloadFile = vi.fn(
      (_path: string, _origin: "session" | "workspace", _signal: AbortSignal) => pending.promise,
    );
    const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    onTestFinished(() => save.mockRestore());
    const page = mountCatalog(
      createWorkspace({
        connectionEpoch: 1,
        onDownloadFile,
        list:
          origin === "session"
            ? { files: [file("report.md")] }
            : { files: [], browser: { path: "", entries: [entry("report.md")] } },
      }),
    );
    const [first] = page.catalog.session()?.entries ?? [];
    const row = first?.kind === "file" ? first.file : page.catalog.project()!.rows[0]!;
    const rowInjector = createPageInjector();
    const release = vi.fn();
    const download = createWorkspaceRowDownload(() => row, page.workspace, {
      injector: rowInjector,
      onStart: () => release,
    });
    download.start();
    download.start();
    expect(onDownloadFile).toHaveBeenCalledOnce();
    expect(onDownloadFile.mock.calls[0]?.slice(0, 2)).toEqual(["report.md", origin]);
    expect(download.pending()).toBe(true);
    if (changed === "removal") {
      rowInjector.destroy();
      expect(onDownloadFile.mock.calls[0]?.[2].aborted).toBe(true);
    } else {
      page.update({ connectionEpoch: 2 });
    }
    pending.resolve({ filename: "report.md", url: "/api/artifacts/download/report" });
    await pending.promise;
    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
    expect(save).not.toHaveBeenCalled();
  });
});

describe("the catalog of a session", () => {
  const listing = (list: Partial<List> = {}): List => ({
    sessionKey: "agent:main:files",
    root: "/workspace",
    files: [],
    ...list,
  });

  it("keeps the rows of a search until the next one is answered", async () => {
    const path = "reports/annual/report.md";
    const root = listing({ browser: { path: "", entries: [entry("reports", "directory")] } });
    const queries: { query: string; answer: (list: List) => void }[] = [];
    const listFiles = vi
      .fn((_key: string, options?: { search?: string }) => {
        const { promise, resolve } = Promise.withResolvers<List>();
        queries.push({ query: options?.search ?? "", answer: resolve });
        return promise;
      })
      .mockResolvedValueOnce(root);
    const host = createWorkspaceHost({ sessions: sessionCapability({ listFiles }) });
    const { catalog, view } = mountSessionCatalog(host);
    await eventually(() => expect(names(catalog.project()?.rows)).toEqual(["reports"]));
    const answer = async (query: string, include: boolean) => {
      queries
        .at(-1)!
        .answer(
          listing({ browser: { path: "", search: query, entries: include ? [entry(path)] : [] } }),
        );
      await host.sessionWorkspaceState!.readResult;
      TestBed.tick();
    };
    catalog.search.setQuery("report");
    await vi.waitFor(() => expect(queries).toHaveLength(1));
    await answer("report", true);
    expect(names(catalog.project()?.rows)).toEqual([path]);
    for (const [index, query] of ["rep", "absent"].entries()) {
      catalog.search.setQuery(query);
      await vi.waitFor(() => expect(queries).toHaveLength(index + 2));
      TestBed.tick();
      expect(queries.at(-1)!.query).toBe(query);
      expect(view()!.browserSearch).toBe(query);
      expect(names(catalog.project()?.rows)).toEqual([path]);
      expect(catalog.project()?.resultsFor).toBe(index ? "rep" : "report");
      expect(catalog.search.empty()).toBe(false);
      await answer(query, index === 0);
    }
    await eventually(() => expect(catalog.project()?.rows).toEqual([]));
    expect(catalog.search.empty()).toBe(true);
  });

  it.each(["changed", "read", "artifacts"] as const)(
    "opens the collapsed session files for the filter %s only",
    async (filter) => {
      const listFiles = vi.fn(async () =>
        listing({
          files: [file("changed.md"), file("read.md", "read")],
          browser: { path: "", entries: [] },
        }),
      );
      const request: RequestHandler = async () => ({
        artifacts: [{ id: "report", title: "Report", type: "file", download: { mode: "bytes" } }],
      });
      const host = createWorkspaceHost({ request, sessions: sessionCapability({ listFiles }) });
      const { catalog, view } = mountSessionCatalog(host);
      await eventually(() => expect(catalog.session()?.entries).toHaveLength(3));
      const expandedPaths = [...host.sessionWorkspaceState!.tree!.expandedPaths];
      catalog.session()!.toggle();
      await eventually(() => expect(catalog.session()!.expanded).toBe(false));
      view()!.onRetry();
      await host.sessionWorkspaceState!.readResult;
      TestBed.tick();
      expect(catalog.session()!.expanded).toBe(false);
      view()!.onSetFilter("all");
      TestBed.tick();
      expect(catalog.session()!.expanded).toBe(false);
      const choices = catalog.filterMenu()!.choices;
      choices.find(({ id }) => id === filter)!.choose();
      await eventually(() => expect(catalog.session()!.expanded).toBe(true));
      expect(
        catalog
          .session()!
          .entries.map((item) => (item.kind === "file" ? item.file.name : item.entry.label)),
      ).toEqual([filter === "changed" ? "changed.md" : filter === "read" ? "read.md" : "Report"]);
      expect(host.sessionWorkspaceState!.tree!.expandedPaths).toEqual(expandedPaths);
      expect(listFiles).toHaveBeenCalledTimes(2);
    },
  );

  it.each([undefined, "desktop"] as const)(
    "returns to the %s files and their focus after an incomplete search",
    async (presentation) => {
      const listFiles = vi.fn(async (_key: string, options?: { search?: string }) =>
        listing({
          files: [file("read.md", "read")],
          browser: {
            path: "",
            entries: [],
            ...(options?.search ? { search: options.search, truncated: true } : {}),
          },
        }),
      );
      const host = createWorkspaceHost({ sessions: sessionCapability({ listFiles }) });
      const { catalog, elements } = mountSessionCatalog(host, { expanded: true, presentation });
      await host.sessionWorkspaceState!.readResult;
      TestBed.tick();
      if (presentation === "desktop") {
        catalog.search.show();
        await eventually(() => expect(document.activeElement).toBe(elements.searchField));
      }
      catalog.search.setQuery("absent");
      await eventually(() => expect(catalog.search.truncated()).toBe(true));
      catalog.search.close();
      await host.sessionWorkspaceState!.readResult;
      await eventually(() => {
        expect(catalog.search.truncated()).toBe(false);
        expect(document.activeElement).toBe(
          presentation === "desktop" ? elements.searchButton : elements.searchField,
        );
      });
      expect(host.sessionWorkspaceState!.browserSearch).toBe("");
      expect(host.sessionWorkspaceState!.tree!.searchOpen).toBe(false);
      expect(listFiles.mock.calls.map(([, options]) => options?.search ?? "")).toEqual([
        "",
        "absent",
        "",
      ]);
    },
  );

  it("reads a folder of the tree once", async () => {
    const path = "reports/current.txt";
    const listFiles = vi.fn(async (_key: string, options?: { path?: string }) =>
      options?.path === "reports"
        ? listing({ browser: { path: "reports", entries: [entry(path)] } })
        : listing({
            browser: { path: "", entries: [entry("a.txt"), entry("reports", "directory")] },
          }),
    );
    const host = createWorkspaceHost({ sessions: sessionCapability({ listFiles }) });
    const { catalog, view, injector } = mountSessionCatalog(host, {
      expanded: true,
      presentation: "desktop",
    });
    await eventually(() => expect(catalog.project()?.rows).toHaveLength(2));
    const folder = catalog.project()!.rows.find(({ directory }) => directory)!;
    expect(opensInPlace(folder, view()!)).toBe(true);
    const branch = createDirectoryBranch(
      () => folder,
      () => view()!,
      { injector },
    );
    TestBed.tick();
    expect(branch.expanded()).toBe(false);
    branch.toggle();
    TestBed.tick();
    expect(branch.expanded()).toBe(true);
    await eventually(() => expect(names(catalog.childrenByPath().get("reports"))).toEqual([path]));
    expect(branch.status()).toBeNull();
    branch.toggle();
    branch.toggle();
    TestBed.tick();
    expect(listFiles.mock.calls.map(([, options]) => options?.path)).toEqual(["", "reports"]);
  });

  it("reports a folder that cannot be read and tries again", async () => {
    let fails = true;
    const listFiles = vi.fn(async (_key: string, options?: { path?: string }) => {
      if (options?.path && fails) {
        throw new Error("Folder is locked");
      }
      return listing({
        browser: options?.path
          ? { path: options.path, entries: [entry("docs/a.md")] }
          : { path: "", entries: [entry("docs", "directory")] },
      });
    });
    const host = createWorkspaceHost({ sessions: sessionCapability({ listFiles }) });
    const { catalog, view, injector } = mountSessionCatalog(host, {
      expanded: true,
      presentation: "desktop",
    });
    await eventually(() => expect(catalog.project()?.rows).toHaveLength(1));
    const folder = catalog.project()!.rows[0]!;
    const branch = createDirectoryBranch(
      () => folder,
      () => view()!,
      { injector },
    );
    branch.toggle();
    await eventually(() =>
      expect(branch.status()).toEqual({ kind: "failed", message: "Folder is locked" }),
    );
    fails = false;
    branch.toggle();
    branch.toggle();
    await eventually(() => expect(branch.status()).toBeNull());
    expect(names(catalog.childrenByPath().get("docs"))).toEqual(["docs/a.md"]);
  });

  it("follows the page to another session and stops with its owner", async () => {
    const first = createWorkspaceHost();
    const listFiles = vi.fn(async () =>
      listing({ sessionKey: "agent:main:other", files: [file("other.md")] }),
    );
    const second = createWorkspaceHost({
      sessionKey: "agent:main:other",
      sessions: sessionCapability({ listFiles }),
    });
    const injector = createPageInjector();
    const source = signal<SessionWorkspaceSource | null>({ host: first });
    const view = createSessionWorkspaceView(source, { injector });
    TestBed.tick();
    expect(view()?.sessionKey).toBe("agent:main:files");
    source.set({ host: second, workspace: { expanded: true } });
    await eventually(() => expect(view()?.list?.files).toHaveLength(1));
    source.set(null);
    TestBed.tick();
    expect(view()).toBeNull();
    source.set({ host: second });
    TestBed.tick();
    const before = view();
    const publish = () => sessionWorkspaceForHost(second).publish();
    publish();
    TestBed.tick();
    const latest = view();
    expect(latest).not.toBe(before);
    injector.destroy();
    publish();
    TestBed.tick();
    expect(view()).toBe(latest);
  });
});

describe("the search field of the desktop catalog", () => {
  it("clears with the first Escape and closes with the second", () => {
    const onSearch = vi.fn();
    const onSearchOpenChange = vi.fn();
    const navigation = {
      browserPath: "",
      browserSearch: "",
      filter: "all" as const,
      expandedPaths: [""],
      searchOpen: true,
      sessionExpanded: true,
      treeVisible: true,
      treeScroll: 0,
      sessionScroll: 0,
    };
    const { catalog, update } = mountCatalog(
      createWorkspace({
        presentation: "desktop",
        browserSearch: "report",
        navigation,
        onSearch,
        onSearchOpenChange,
        list: { files: [], browser: { path: "", entries: [entry("report.md")] } },
      }),
    );
    expect(names(catalog.search.results() ?? undefined)).toEqual(["report.md"]);
    const escape = () => {
      const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
      catalog.search.keydown(event);
      return event.defaultPrevented;
    };
    expect(escape()).toBe(true);
    expect(onSearch).toHaveBeenCalledExactlyOnceWith("");
    update({ browserSearch: "" });
    escape();
    expect(onSearchOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });
});

it("opens a file of the desktop as a preview, and keeps its tab on request", () => {
  const onOpenFile = vi.fn();
  const onOpenArtifact = vi.fn();
  const { catalog, workspace } = mountCatalog(
    createWorkspace({
      presentation: "desktop",
      onOpenFile,
      onOpenArtifact,
      list: {
        files: [file("a.md")],
        artifacts: [{ id: "report", title: "Report", type: "file", download: { mode: "bytes" } }],
      },
    }),
  );
  const rows = catalog
    .session()!
    .entries.flatMap((item) => (item.kind === "file" ? [item.file] : []));
  const [document, artifact] = [
    rows.find(({ artifactId }) => !artifactId)!,
    rows.find(({ artifactId }) => artifactId)!,
  ];
  openWorkspaceRow(document, workspace());
  openWorkspaceRow(document, workspace(), "pinned");
  openWorkspaceRow(artifact, workspace());
  expect(onOpenFile.mock.calls).toEqual([
    ["a.md", "session", "preview"],
    ["a.md", "session", "pinned"],
  ]);
  expect(onOpenArtifact).toHaveBeenCalledExactlyOnceWith("report", "preview");
});
