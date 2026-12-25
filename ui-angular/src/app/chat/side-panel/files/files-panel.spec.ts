import {
  Component,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  inputBinding,
  signal,
  viewChild,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { registerMcpAppUnmountTarget } from "@ui/components/mcp-app-unmount.ts";
import {
  PANEL_HOSTED_TABS_CHANGE_EVENT,
  readPanelHostedTabs,
} from "@ui/components/panel-hosted-tabs.ts";
import { i18n } from "@ui/i18n/index.ts";
import type {
  SessionWorkspacePreview,
  SidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../media/previews/testing/preview-page";
import { createFilesPanel, type FilesPanelInput } from "./files-panel";
import { publishHostedTabs } from "./hosted-tabs";
import { stubResize } from "./testing/layout";

let resize: ReturnType<typeof stubResize>;
beforeEach(() => {
  resize = stubResize();
});

const markdown = (id: string, patch: Partial<SessionWorkspacePreview> = {}) => ({
  id,
  label: id,
  content: { kind: "markdown", content: id } satisfies SidebarContent,
  ...patch,
});
const textFile = (id: string): SessionWorkspacePreview => ({
  id,
  label: id,
  content: { kind: "file", path: `src/${id}`, name: id, content: "" },
});
const icons = [{ src: "https://example.test/parts.svg", mimeType: "image/svg+xml" }];
const app = (id: string): SessionWorkspacePreview => ({
  id,
  label: "Parts tray",
  content: {
    kind: "mcp-app",
    observeRetirement: () => () => {},
    title: "Parts tray",
    launch: {
      owner: gatewayClient(),
      sessionKey: "agent:main:files",
      serverName: "parts",
      entrypoint: {
        title: "Parts tray",
        toolName: "tray",
        resourceUri: "ui://parts/tray",
        icons,
        entrypoint: { type: "thread" },
      },
    },
  },
});

/** Registers a page the way the view of the panel has to. */
@Directive({ selector: "[testFilesPage]" })
class TestFilesPage {
  readonly page = input.required<string>({ alias: "testFilesPage" });
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const { panel } = inject(TestFilesPanel);
    effect((onCleanup) => onCleanup(panel.registerPage(this.page(), element)));
  }
}

@Component({
  imports: [TestFilesPage],
  template: `
    <div #content>
      <div #catalog tabindex="-1"></div>
      @for (page of panel.pages(); track page.preview.id) {
        <div [testFilesPage]="page.preview.id" [attr.data-page]="page.preview.id"></div>
      }
    </div>
  `,
})
class TestFilesPanel {
  readonly input = input.required<FilesPanelInput>();
  readonly content = viewChild<ElementRef<HTMLElement>>("content");
  readonly catalog = viewChild<ElementRef<HTMLElement>>("catalog");
  readonly injector = inject(Injector);
  readonly panel = createFilesPanel(this.input, {
    content: () => this.content()?.nativeElement,
    catalog: () => this.catalog()?.nativeElement,
  });
}

function mountPanel(patch: Partial<FilesPanelInput> = {}) {
  const onSelect = vi.fn((id: string | null) => update({ activeId: id }));
  const onClose = vi.fn((id: string) => {
    const previews = values().previews.filter((entry) => entry.id !== id);
    update({ previews, activeId: previews[0]?.id ?? null });
  });
  const values = signal<FilesPanelInput>({
    sessionKey: "agent:main:files",
    previews: [markdown("notes.md")],
    activeId: "notes.md",
    tabsInHeader: true,
    presentation: "desktop",
    treeVisible: true,
    folderView: false,
    onSelect,
    onClose,
    ...patch,
  });
  const fixture = TestBed.createComponent(TestFilesPanel, {
    bindings: [inputBinding("input", values)],
  });
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => element.remove());
  const { panel, injector } = fixture.componentInstance;
  const update = (next: Partial<FilesPanelInput>) =>
    values.update((current) => ({ ...current, ...next }));
  const render = () => fixture.detectChanges();
  render();
  return {
    panel,
    input: values,
    element,
    content: element.querySelector<HTMLElement>("div")!,
    catalog: element.querySelector<HTMLElement>("[tabindex]")!,
    onSelect,
    onClose,
    injector,
    render,
    page: (id: string) => element.querySelector<HTMLElement>(`[data-page="${id}"]`),
    update(next: Partial<FilesPanelInput>) {
      update(next);
      render();
    },
    close() {
      fixture.destroy();
      element.remove();
    },
  };
}

describe("tabs of the files panel", () => {
  it("are published on the element with what the header needs", async () => {
    const page = mountPanel({
      previews: [markdown("a.md", { pinned: false }), textFile("b.ts"), app("app")],
      activeId: "a.md",
    });
    const actions = document.createElement("button");
    publishHostedTabs(page.element, page.panel, {
      injector: page.injector,
      actions: () => actions,
    });
    page.render();
    const hosted = readPanelHostedTabs(page.element)!;
    expect(
      hosted.hostedTabs.map(({ label, title, className }) => [label, title, className]),
    ).toEqual([
      ["a.md", "a.md", "is-preview"],
      ["b.ts", "src/b.ts", undefined],
      ["Parts tray", "Parts tray", undefined],
    ]);
    expect(page.panel.tabs()[2]?.source).toEqual({ kind: "app", icons });
    expect(hosted.activeHostedTabId).toBe("a.md");
    expect(hosted.hostedActions).toBe(actions);
    const first = page.page("a.md");
    hosted.selectHostedTab("b.ts");
    page.render();
    expect(page.onSelect).toHaveBeenCalledWith("b.ts");
    expect(page.panel.pages().map(({ hidden }) => hidden)).toEqual([true, false, true]);
    expect(page.page("a.md")).toBe(first);
    await hosted.closeHostedTab("b.ts");
    expect(page.onClose).toHaveBeenCalledWith("b.ts");
  });

  it("put a browse tab first while the file browser is shown", async () => {
    const page = mountPanel({ previews: [markdown("a.md"), markdown("b.md")], activeId: null });
    const { panel } = page;
    expect(panel.tabs().map(({ id, label }) => [id, label])).toEqual([
      ["browse", "Files"],
      ["a.md", "a.md"],
      ["b.md", "b.md"],
    ]);
    expect(panel.activeTabId()).toBe("browse");
    await panel.closeTab("browse");
    expect(page.onSelect).toHaveBeenLastCalledWith("b.md");
    expect(page.onClose).not.toHaveBeenCalled();
    page.render();
    expect(panel.tabs()).toHaveLength(2);
    panel.selectTab("browse");
    expect(page.onSelect).toHaveBeenLastCalledWith(null);
    page.update({ previews: [] });
    expect(panel.tabs()).toEqual([]);
    expect(panel.activeTabId()).toBeNull();
  });

  it("announce one change for a batch, nothing while detached and one after the return", () => {
    const page = mountPanel();
    const announce = publishHostedTabs(page.element, page.panel, { injector: page.injector });
    page.render();
    const changed = vi.fn(() => readPanelHostedTabs(page.element)!.hostedTabs[0]?.label);
    page.element.addEventListener(PANEL_HOSTED_TABS_CHANGE_EVENT, changed);
    page.input.update((current) => ({ ...current, previews: [markdown("draft.md")] }));
    page.input.update((current) => ({ ...current, activeId: "draft.md" }));
    page.render();
    expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.results[0]?.value).toBe("draft.md");
    page.update({ previews: [...page.input().previews] });
    expect(changed).toHaveBeenCalledOnce();
    page.element.remove();
    page.update({ previews: [markdown("latest.md")], activeId: "latest.md" });
    expect(changed).toHaveBeenCalledOnce();
    expect(readPanelHostedTabs(page.element)!.activeHostedTabId).toBe("latest.md");
    document.body.append(page.element);
    announce();
    announce();
    expect(changed).toHaveBeenCalledTimes(2);
    expect(changed.mock.results[1]?.value).toBe("latest.md");
  });

  it("announce a translated browse tab", async () => {
    const before = i18n.getLocale();
    onTestFinished(async () => {
      await i18n.setLocale(before);
    });
    await i18n.setLocale("en");
    const page = mountPanel({ activeId: null });
    publishHostedTabs(page.element, page.panel, { injector: page.injector });
    page.render();
    const label = () => readPanelHostedTabs(page.element)!.hostedTabs[0]?.label;
    expect(label()).toBe("Files");
    const changed = vi.fn(label);
    page.element.addEventListener(PANEL_HOSTED_TABS_CHANGE_EVENT, changed);
    await i18n.setLocale("de");
    page.render();
    expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.results[0]?.value).toBe("Dateien");
  });
});

describe("pages of the files panel", () => {
  it("show the browser as a column beside a file", () => {
    const page = mountPanel({ previews: [textFile("a.ts")], activeId: "a.ts" });
    const { panel } = page;
    expect(panel.reading()).toBe(true);
    expect(panel.catalog()).toEqual({ hidden: false, inert: false });
    page.update({ treeVisible: false });
    expect(panel.catalog()).toEqual({ hidden: false, inert: true });
    page.update({ previews: [markdown("a.md")], activeId: "a.md" });
    expect(panel.reading()).toBe(false);
    expect(panel.catalog()).toEqual({ hidden: true, inert: false });
    page.update({ activeId: null });
    expect(panel.catalog()).toEqual({ hidden: false, inert: false });
    page.update({ previews: [textFile("a.ts")], activeId: "a.ts", presentation: "mobile" });
    expect(panel.reading()).toBe(false);
    expect(panel.catalog().hidden).toBe(true);
    page.update({ presentation: "desktop", folderView: true });
    expect(panel.reading()).toBe(false);
  });

  it("show the browser over a preview that asks for it", () => {
    const { panel } = mountPanel({
      previews: [markdown("a.md", { catalogVisible: true })],
      activeId: "a.md",
    });
    expect(panel.catalog().hidden).toBe(false);
    expect(panel.pages()[0]?.hidden).toBe(true);
  });

  it("resize the column within both minimum widths", () => {
    const page = mountPanel({ previews: [textFile("a.ts")], activeId: "a.ts" });
    const { panel } = page;
    expect(panel.divider()).toBeNull();
    resize(page.content, 352);
    expect(panel.divider()).toBeNull();
    resize(page.content, 960);
    expect(panel.divider()).toMatchObject({
      ratio: 0.25,
      minRatio: 176 / 960,
      maxRatio: 1 - 176 / 960,
    });
    panel.resizeTree(0.5);
    expect(panel.treeWidth()).toBe(480);
    page.content.style.direction = "rtl";
    panel.resizeTree(0.75);
    expect(panel.treeWidth()).toBe(240);
    page.content.style.direction = "";
    panel.resizeTree(0.5);
    page.update({ sessionKey: "agent:main:other" });
    expect(panel.treeWidth()).toBe(240);
  });

  it("move the focus to the browser only for the page on screen", async () => {
    const page = mountPanel({
      previews: [textFile("a.ts"), textFile("b.ts")],
      activeId: "a.ts",
    });
    page.panel.browseFiles("b.ts");
    expect(page.onSelect).not.toHaveBeenCalled();
    page.panel.browseFiles("a.ts");
    page.render();
    await eventually(() => expect(document.activeElement).toBe(page.catalog));
    expect(page.input().activeId).toBeNull();
    expect(page.input().previews).toHaveLength(2);

    page.catalog.blur();
    page.update({ activeId: "a.ts" });
    page.panel.browseFiles("a.ts");
    page.update({ activeId: "b.ts" });
    expect(document.activeElement).not.toBe(page.catalog);
  });
});

describe("closing an app", () => {
  it.each(["close", "reopen", "disconnect"])(
    "keeps its frame until the app has ended, then handles %s",
    async (outcome) => {
      const pending = Promise.withResolvers<void>();
      const page = mountPanel({ previews: [app("app"), markdown("notes.md")], activeId: "app" });
      const connectedAtTeardown: boolean[] = [];
      const restart = vi.fn();
      const view = Object.assign(document.createElement("div"), {
        teardown: vi.fn(() => {
          connectedAtTeardown.push(view.isConnected);
          return pending.promise;
        }),
        restartAfterTeardown: restart,
      });
      page.page("app")!.append(view);
      onTestFinished(registerMcpAppUnmountTarget(view));
      const editor = document.createElement("textarea");
      page.page("notes.md")!.append(editor);
      editor.value = "Unsaved draft";
      const previews = page.input().previews;

      await page.panel.closeTab("app");
      page.render();
      expect(connectedAtTeardown).toEqual([true]);
      expect(view.isConnected).toBe(true);
      expect(page.panel.tabs().map(({ id }) => id)).toEqual(["notes.md"]);
      expect(page.panel.rendered().activeId).toBe("app");

      if (outcome === "reopen") {
        page.update({ previews, activeId: "app" });
      } else if (outcome === "disconnect") {
        page.close();
      }
      pending.resolve();
      await pending.promise;
      if (outcome === "reopen") {
        await eventually(() => expect(restart).toHaveBeenCalledOnce());
        expect(view.isConnected).toBe(true);
      } else {
        await eventually(() => expect(view.isConnected).toBe(false));
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(restart).not.toHaveBeenCalled();
      }
      expect(view.teardown).toHaveBeenCalledOnce();
      if (outcome !== "disconnect") {
        expect(page.page("notes.md")?.firstChild).toBe(editor);
        expect(editor.value).toBe("Unsaved draft");
      }
    },
  );
});
