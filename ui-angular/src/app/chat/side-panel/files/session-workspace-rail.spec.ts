import { TestBed } from "@angular/core/testing";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { eventually } from "../../media/previews/testing/preview-page";
import { stubResize } from "./testing/layout";
import {
  createWorkspace,
  createWorkspaceHost,
  file,
  originClient,
  sessionCapability,
} from "./testing/workspace-page";
import { mountRail, mountSessionRail } from "./testing/workspace-views";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(() => void stubResize());

type List = NonNullable<SessionWorkspaceProps["list"]>;
type Listing = Omit<List, "sessionKey">;
const entry = (path: string, kind: "file" | "directory" = "file") => ({
  kind,
  path,
  name: path.split("/").at(-1)!,
});
const navigation = (patch: Partial<NonNullable<SessionWorkspaceProps["navigation"]>> = {}) => ({
  browserPath: "",
  browserSearch: "",
  filter: "all" as const,
  expandedPaths: [""],
  searchOpen: false,
  sessionExpanded: true,
  treeVisible: true,
  treeScroll: 0,
  sessionScroll: 0,
  ...patch,
});
const tree: Listing = {
  root: "/workspace",
  files: [],
  browser: { path: "", entries: [entry("docs", "directory"), entry("tail.ts")] },
};

describe("the plain list of files", () => {
  it("opens a folder of a search as a folder", () => {
    const onBrowsePath = vi.fn();
    const onOpenFile = vi.fn();
    const rail = mountRail(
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
    const directory = rail.button("reports/monthly");
    directory.click();
    expect(onBrowsePath).toHaveBeenCalledExactlyOnceWith("reports/monthly");
    expect(onOpenFile).not.toHaveBeenCalled();
    expect(rail.query("Download file")).toBeNull();
    expect(directory.hasAttribute("aria-expanded")).toBe(false);
  });

  it("shows what is known of a missing file and only disables its download", () => {
    const onDownloadFile = vi.fn();
    const onOpenFile = vi.fn();
    const rail = mountRail(
      createWorkspace({
        onDownloadFile,
        onOpenFile,
        list: { files: [{ ...file("missing.md"), missing: true, size: 2048 }] },
      }),
    );
    expect(rail.element.textContent).toContain("2 KB");
    expect(rail.element.textContent).toContain("Missing");
    const download = rail.button("Download file");
    expect(download.hasAttribute("disabled")).toBe(true);
    rail.button("Preview").click();
    expect(onOpenFile).toHaveBeenCalledExactlyOnceWith("missing.md", "session", undefined);
    expect(onDownloadFile).not.toHaveBeenCalled();
  });

  it("keeps a download and the focus until a search without its file is answered", async () => {
    const path = "reports/annual/report.md";
    const listing: List = {
      sessionKey: "agent:main:files",
      root: "/workspace",
      files: [],
      browser: { path: "", entries: [entry("reports", "directory")] },
    };
    const queries: { query: string; response: PromiseWithResolvers<List> }[] = [];
    const listFiles = vi
      .fn()
      .mockResolvedValueOnce(listing)
      .mockImplementation((_key: string, options?: { search?: string }) => {
        const response = Promise.withResolvers<List>();
        queries.push({ query: options?.search ?? "", response });
        return response.promise;
      });
    const download = Promise.withResolvers<{ url: string; filename: string }>();
    const request = vi.fn(
      (method: string, _params?: unknown, _options?: { signal?: AbortSignal }) =>
        method === "sessions.files.download"
          ? download.promise
          : Promise.resolve({ artifacts: [] }),
    );
    const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    onTestFinished(() => save.mockRestore());
    const host = createWorkspaceHost({
      client: originClient(request),
      sessions: sessionCapability({ listFiles }),
    });
    const rail = mountSessionRail(host);
    onTestFinished(() => queries.forEach(({ response }) => response.resolve(listing)));
    await eventually(() => expect(rail.query("reports")).not.toBeNull());
    const accept = async (query: string, include: boolean) => {
      queries.at(-1)!.response.resolve({
        ...listing,
        browser: { path: "", search: query, entries: include ? [entry(path)] : [] },
      });
      await host.sessionWorkspaceState!.readResult;
      TestBed.tick();
    };
    rail.props().onSearch("report");
    await vi.waitFor(() => expect(queries).toHaveLength(1));
    await accept("report", true);
    const action = rail.button("Download file");
    const copy = rail.button("Copy path");
    action.click();
    action.click();
    const downloads = () =>
      request.mock.calls.filter(([method]) => method === "sessions.files.download");
    await vi.waitFor(() => expect(downloads()).toHaveLength(1));
    const [, params, options] = downloads()[0]!;
    expect(params).toMatchObject({ path: `/workspace/${path}` });
    for (const [index, query] of ["rep", "absent"].entries()) {
      rail.props().onSearch(query);
      await vi.waitFor(() => expect(queries).toHaveLength(index + 2));
      TestBed.tick();
      copy.focus();
      expect(queries.at(-1)!.query).toBe(query);
      expect(rail.button(/^Download/)).toBe(action);
      expect(rail.element.textContent).toContain(`Search results: ${index ? "rep" : "report"}`);
      expect(options?.signal?.aborted).toBe(false);
      expect(document.activeElement).toBe(copy);
      await accept(query, index === 0);
      if (index === 0) {
        expect(rail.button(/^Download/)).toBe(action);
        expect(document.activeElement).toBe(copy);
      }
    }
    await eventually(() => expect(options?.signal?.aborted).toBe(true));
    expect(rail.query(/^Download/)).toBeNull();
    download.resolve({ filename: "report.md", url: "/api/artifacts/download/connection/ticket" });
    await download.promise;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(save).not.toHaveBeenCalled();
  });
});

describe("the files of the desktop", () => {
  it.each(["changed", "read", "artifacts"] as const)(
    "opens the collapsed session files for the filter %s",
    async (filter) => {
      const listFiles = vi.fn().mockResolvedValue({
        sessionKey: "agent:main:files",
        files: [file("changed.md"), file("read.md", "read")],
        browser: { path: "", entries: [] },
      });
      const host = createWorkspaceHost({
        request: async () => ({
          artifacts: [{ id: "report", title: "Report", type: "file", download: { mode: "bytes" } }],
        }),
        sessions: sessionCapability({ listFiles }),
      });
      const rail = mountSessionRail(host);
      await eventually(() => expect(rail.query("changed.md")).not.toBeNull());
      const group = () =>
        rail.buttons("Session files").find((button) => button.matches(":not([role])"))!;
      group().click();
      TestBed.tick();
      expect(group().getAttribute("aria-expanded")).toBe("false");
      rail.button("Filter files: All").click();
      const label = filter === "changed" ? "Changed" : filter === "read" ? "Read" : "Session files";
      const choice = () =>
        [...document.querySelectorAll<HTMLElement>("[role=menuitemradio]")].find(
          (item) => item.textContent?.trim() === label,
        );
      await eventually(() => expect(choice()).toBeTruthy());
      choice()!.click();
      await eventually(() => expect(group().getAttribute("aria-expanded")).toBe("true"));
      const name = { changed: "changed.md", read: "read.md", artifacts: "Report" }[filter];
      await eventually(() => expect(rail.query(name)).not.toBeNull());
      expect(listFiles).toHaveBeenCalledOnce();
    },
  );

  it.each([undefined, "desktop"] as const)(
    "returns the focus to the search of %s after an incomplete one",
    async (presentation) => {
      const listFiles = vi.fn(async (_key: string, options?: { search?: string }) => ({
        sessionKey: "agent:main:files",
        files: [file("read.md", "read")],
        browser: {
          path: "",
          entries: [],
          ...(options?.search ? { search: options.search, truncated: true } : {}),
        },
      }));
      const host = createWorkspaceHost({ sessions: sessionCapability({ listFiles }) });
      const rail = mountSessionRail(host, { expanded: true, presentation });
      await host.sessionWorkspaceState!.readResult;
      TestBed.tick();
      if (presentation) {
        rail.button("Search files").click();
        TestBed.tick();
      }
      const field = rail.element.querySelector<HTMLInputElement>("input[type=search]")!;
      field.value = "absent";
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await eventually(() => expect(rail.query("Browse files")).not.toBeNull());
      const recovery = rail.button("Browse files");
      recovery.focus();
      recovery.click();
      await host.sessionWorkspaceState!.readResult;
      await eventually(() =>
        expect(document.activeElement).toBe(presentation ? rail.button("Search files") : field),
      );
      expect(host.sessionWorkspaceState!.browserSearch).toBe("");
      expect(host.sessionWorkspaceState!.tree!.searchOpen).toBe(false);
      expect(rail.query("Browse files")).toBeNull();
    },
  );

  it("opens a folder in place and marks the open file", () => {
    const onToggleDirectory = vi.fn();
    const onOpenFile = vi.fn();
    const rail = mountRail(
      createWorkspace({
        presentation: "desktop",
        activeId: "file:docs/a.ts",
        list: tree,
        navigation: navigation(),
        onToggleDirectory,
        onOpenFile,
      }),
    );
    const folder = rail.button("docs");
    expect(folder.getAttribute("aria-expanded")).toBe("false");
    folder.click();
    expect(onToggleDirectory).toHaveBeenCalledWith("docs");
    rail.update({
      navigation: navigation({ expandedPaths: ["", "docs"] }),
      directories: { docs: { loading: true, error: null } },
    });
    expect(folder.getAttribute("aria-expanded")).toBe("true");
    rail.update({
      directories: {
        docs: {
          loading: false,
          error: null,
          browser: { path: "docs", entries: [entry("docs/a.ts")] },
        },
      },
    });
    const child = rail.button("docs/a.ts");
    expect(child.getAttribute("aria-current")).toBe("true");
    child.click();
    expect(onOpenFile).toHaveBeenCalledWith("docs/a.ts", "workspace", "preview");
    expect(rail.button("docs")).toBe(folder);
  });

  it("keeps its rows when a refresh fails, and says so", () => {
    const onRetry = vi.fn();
    const rail = mountRail(
      createWorkspace({
        presentation: "desktop",
        list: tree,
        navigation: navigation(),
        onRetry,
      }),
    );
    const row = rail.button("tail.ts");
    row.focus();
    rail.update({ error: "The files cannot be read" });
    expect(rail.button("tail.ts")).toBe(row);
    expect(document.activeElement).toBe(row);
    expect(rail.element.textContent).toContain("The files cannot be read");
    rail.button(/^Retry/).click();
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("the files of the phone", () => {
  it("lead back from a folder with an escaped name", () => {
    const onBrowsePath = vi.fn();
    const rail = mountRail(
      createWorkspace({
        presentation: "mobile",
        browserPath: "./@team",
        onBrowsePath,
        list: {
          files: [],
          browser: { path: "./@team", parentPath: "", entries: [entry("./@team/index.html")] },
        },
      }),
    );
    const crumbs = [
      ...rail.element.querySelectorAll<HTMLElement>(".chat-workspace-mobile__breadcrumbs button"),
    ];
    expect(crumbs.slice(1).map((crumb) => crumb.textContent?.trim())).toEqual(["@team"]);
    crumbs[1]!.click();
    expect(onBrowsePath).toHaveBeenLastCalledWith("./@team");
    rail.button("Parent folder").click();
    expect(onBrowsePath).toHaveBeenLastCalledWith("");
  });
});
