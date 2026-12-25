import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { stubResize } from "./testing/layout";
import {
  breadcrumbFolders,
  createWorkspaceBreadcrumb,
  fitBreadcrumb,
  shortenFilename,
  type BreadcrumbSource,
} from "./workspace-breadcrumb";

describe("a path that has to fit", () => {
  const folders = ["", "a", "a/b", "a/b/c"].map((path) => ({ path, width: 50 }));

  it("hides the middle first, then the root and the folder of the file last", () => {
    const hidden = (available: number) =>
      fitBreadcrumb(folders, { available, nameWidth: 60, menuWidth: 38 }).hidden;
    expect(hidden(260)).toEqual([]);
    expect(hidden(259)).toEqual(["a"]);
    expect(hidden(247)).toEqual(["a", "a/b"]);
    expect(hidden(197)).toEqual(["a", "a/b", ""]);
    expect(hidden(147)).toEqual(["a", "a/b", "", "a/b/c"]);
  });

  it("gives the name what is left", () => {
    const size = { nameWidth: 60, menuWidth: 38 };
    expect(fitBreadcrumb(folders, { available: 300, ...size }).room).toBe(100);
    expect(fitBreadcrumb(folders, { available: 70, ...size }).room).toBe(32);
    expect(fitBreadcrumb(folders, { available: 20, ...size }).room).toBe(0);
    expect(fitBreadcrumb([], { available: 20, ...size })).toEqual({ hidden: [], room: 20 });
  });

  it("shortens a name in the middle and keeps its extension", () => {
    const fits = (limit: number) => (candidate: string) => Array.from(candidate).length <= limit;
    expect(shortenFilename("quarterly-report.md", fits(12))).toBe("quart…ort.md");
    expect(shortenFilename("quarterly-report.md", fits(1))).toBe("….md");
    const emoji = shortenFilename("📁📁📁📁📁📁.md", fits(7));
    expect(emoji).toBe("📁📁…📁.md");
  });

  it("names the folders above a file, except for a file outside the workspace", () => {
    const source = { path: "docs/guide/index.md", rootLabel: "workspace" };
    expect(breadcrumbFolders(source)).toEqual([
      { path: "", label: "workspace" },
      { path: "docs", label: "docs" },
      { path: "docs/guide", label: "guide" },
    ]);
    expect(breadcrumbFolders({ ...source, sourceLabel: "Attachment" })).toEqual([]);
    expect(breadcrumbFolders({ ...source, path: "" })).toEqual([]);
  });
});

describe("the breadcrumb of a view", () => {
  let resize: ReturnType<typeof stubResize>;
  beforeEach(() => {
    resize = stubResize();
  });

  const sized = (width: number) => {
    const element = document.createElement("span");
    Object.defineProperty(element, "offsetWidth", { value: width });
    return element;
  };

  it("fits again after a change of the width and never shows a name of another file", async () => {
    // One pixel for each character, and the space between them.
    const context = {
      font: "",
      letterSpacing: "0px",
      measureText: (text: string) => ({
        width: text.length * (1 + (Number.parseFloat(context.letterSpacing) || 0)),
      }),
    };
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(context as never);
    onTestFinished(() => getContext.mockRestore());
    const source = signal<BreadcrumbSource>({
      path: "docs/quarterly-report.md",
      rootLabel: "workspace",
    });
    const container = document.createElement("nav");
    document.body.append(container);
    onTestFinished(() => container.remove());
    const nameElement = document.createElement("span");
    container.append(nameElement);
    const injector = createPageInjector();
    const breadcrumb = createWorkspaceBreadcrumb(
      source,
      {
        container: () => container,
        source: () => null,
        name: () => sized(source().path.length),
        current: () => nameElement,
        folder: () => sized(40),
      },
      { injector, menuWidth: 10 },
    );
    resize(container, 200);
    TestBed.tick();
    await vi.waitFor(() => expect(breadcrumb.hiddenFolders()).toEqual([]));
    expect(breadcrumb.shownName()).toBe("quarterly-report.md");
    expect(breadcrumb.menuIndex()).toBe(-1);
    expect(breadcrumb.title()).toBe("docs/quarterly-report.md");

    resize(container, 80);
    await vi.waitFor(() =>
      expect(breadcrumb.hiddenFolders().map(({ label }) => label)).toEqual(["workspace"]),
    );
    expect(breadcrumb.menuIndex()).toBe(0);
    resize(container, 22);
    await vi.waitFor(() => expect(breadcrumb.shownName()).toBe("quart…ort.md"));
    expect(breadcrumb.folders().every(({ hidden }) => hidden)).toBe(true);

    // A page that spaces its letters leaves room for fewer of them.
    nameElement.style.letterSpacing = "1px";
    resize(container, 21);
    await vi.waitFor(() => expect(breadcrumb.shownName()).toBe("q….md"));
    nameElement.style.letterSpacing = "";
    resize(container, 22);
    await vi.waitFor(() => expect(breadcrumb.shownName()).toBe("quart…ort.md"));

    source.set({ path: "docs/other.md", rootLabel: "workspace" });
    expect(breadcrumb.shownName()).toBe("other.md");
    injector.destroy();
    resize(container, 500);
    TestBed.tick();
    expect(breadcrumb.folders()).toHaveLength(2);
  });
});
