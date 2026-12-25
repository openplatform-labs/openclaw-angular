import { Component, input, signal, viewChild, type WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { readPanelHostedTabs } from "@ui/components/panel-hosted-tabs.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createSessionWorkspaceProps } from "@ui/pages/chat/components/chat-session-workspace-panel.ts";
import { requestCloseSessionWorkspacePreview } from "@ui/pages/chat/components/chat-session-workspace-reader.ts";
import {
  getSessionWorkspace,
  loadSessionWorkspace,
  selectSessionWorkspacePreview,
  sessionWorkspaceForHost,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { SessionWorkspaceHost } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import { openSessionWorkspaceFile } from "@ui/pages/chat/components/chat-session-workspace.ts";
import type { SessionWorkspacePreview } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { eventually } from "../../media/previews/testing/preview-page";
import { ChatFilesPanel } from "./chat-files-panel";
import type { FilesPanelDetail, FilesPanelInput } from "./files-panel";
import { stubResize } from "./testing/layout";
import { createWorkspaceHost, fileFixture, textResponse } from "./testing/workspace-page";
import { queries } from "./testing/workspace-views";

prepareJsdomForCarbon();
beforeEach(() => void stubResize());

@Component({
  selector: "app-test-detail",
  template: `
    @let content = detail().content;
    <p>{{ content.kind === "file" ? content.content : content.kind }}</p>
    <textarea></textarea>
    <button type="button" (click)="detail().onBrowseFiles()">Browse linked file</button>
  `,
})
class TestDetail {
  readonly detail = input.required<FilesPanelDetail>();
}

@Component({
  imports: [ChatFilesPanel, TestDetail],
  template: `
    <openclaw-chat-files-panel
      [files]="files()"
      [workspace]="workspace()"
      [renderDetail]="viewer"
    />
    <ng-template #viewer let-detail><app-test-detail [detail]="detail" /></ng-template>
  `,
})
class TestPanel {
  readonly panel = viewChild.required(ChatFilesPanel);
  readonly workspace = signal<SessionWorkspaceProps | undefined>(undefined);
  readonly files: WritableSignal<FilesPanelInput> = signal<FilesPanelInput>({
    sessionKey: "agent:main:files",
    previews: [markdown("same.ts")],
    activeId: "same.ts",
    tabsInHeader: false,
    presentation: undefined,
    treeVisible: true,
    folderView: false,
    onSelect: (activeId) => this.files.update((current) => ({ ...current, activeId })),
    onClose: (id) =>
      this.files.update((current) => ({
        ...current,
        previews: current.previews.filter((entry) => entry.id !== id),
      })),
  });
}

function markdown(id: string, label = id): SessionWorkspacePreview {
  return { id, label, content: { kind: "markdown", content: id } };
}

function mountPanel(patch: Partial<FilesPanelInput> = {}) {
  const fixture = TestBed.createComponent(TestPanel);
  const { files, workspace } = fixture.componentInstance;
  files.update((current) => ({ ...current, ...patch }));
  const root: HTMLElement = fixture.nativeElement;
  // The next component of the test would remove an element with the id of a root.
  root.removeAttribute("id");
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  fixture.autoDetectChanges();
  const element = root.querySelector<HTMLElement>("openclaw-chat-files-panel")!;
  const update = (next: Partial<FilesPanelInput>) => {
    files.update((current) => ({ ...current, ...next }));
    TestBed.tick();
  };
  return {
    element,
    files,
    workspace,
    update,
    ...queries(element),
    catalog: () => element.querySelector<HTMLElement>(".chat-files-panel__catalog")!,
    page: () =>
      element.querySelector<HTMLElement>(
        ".chat-files-panel__page:not(.chat-files-panel__catalog):not([hidden])",
      ),
  };
}

function mountWorkspacePanel(host: SessionWorkspaceHost, presentation?: "desktop") {
  const read = (): Partial<FilesPanelInput> => {
    const workspace = getSessionWorkspace(host);
    return {
      previews: workspace.previews,
      activeId: workspace.activePreviewId,
      presentation,
      treeVisible: true,
      onSelect: (id) => selectSessionWorkspacePreview(host, id),
      onClose: (id) => requestCloseSessionWorkspacePreview(host, id),
    };
  };
  const props = () => createSessionWorkspaceProps(host, { presentation });
  const view = mountPanel(read());
  view.workspace.set(props());
  const stop = sessionWorkspaceForHost(host).subscribe(() => {
    view.files.update((current) => ({ ...current, ...read() }));
    view.workspace.set(props());
  });
  onTestFinished(() => stop());
  TestBed.tick();
  return view;
}

describe("the files panel", () => {
  it.each([12, 200])("reads a folder of %i files once and opens a file in it", async (count) => {
    const path = "reports/current.txt";
    const { host, workspace, getFile } = fileFixture(path, "current report", true);
    const listing = {
      sessionKey: host.sessionKey,
      root: "/workspace",
      files: [],
      browser: {
        path: "",
        entries: [
          ...Array.from({ length: count }, (_, index) => ({
            kind: "file" as const,
            path: `item-${index}.txt`,
            name: `item-${index}.txt`,
          })),
          { kind: "directory" as const, name: "reports", path: "reports" },
        ],
      },
    };
    const listFiles = vi
      .fn()
      .mockResolvedValueOnce(listing)
      .mockResolvedValue({
        ...listing,
        browser: { path: "reports", entries: [{ name: "current.txt", path, kind: "file" }] },
      });
    host.sessions.listFiles = listFiles;
    loadSessionWorkspace(host, workspace);
    await workspace.readResult;
    const panel = mountWorkspacePanel(host, "desktop");
    await eventually(() => expect(panel.query("reports")).not.toBeNull());
    const folder = panel.button("reports");
    folder.click();
    await eventually(() => expect(panel.query(path)).not.toBeNull());
    folder.click();
    await eventually(() => expect(folder.getAttribute("aria-expanded")).toBe("false"));
    folder.click();
    await eventually(() => expect(panel.query(path)).not.toBeNull());
    panel.button(path).click();
    await eventually(() => expect(panel.page()?.textContent).toContain("current report"));
    // Opening the first file hides the tree. Its button in the reader shows it again.
    expect(panel.catalog().querySelector<HTMLElement>("aside")?.hidden).toBe(true);
    panel.workspace()?.onTreeVisibleChange?.(true);
    const rows = () => queries(panel.catalog());
    await eventually(() => expect(rows().query(path)?.getAttribute("aria-current")).toBe("true"));
    expect(getFile).toHaveBeenCalledExactlyOnceWith(host.sessionKey, `/workspace/${path}`, {
      agentId: "main",
    });
    expect(listFiles.mock.calls.map(([, options]) => options.path)).toEqual(["", "reports"]);
  });

  it("gives each panel its own ids and keeps them", () => {
    const panels = [mountPanel(), mountPanel()];
    const tab = (panel: (typeof panels)[number]) =>
      panel.element.querySelector<HTMLElement>(".tabstrip-tab")!;
    const ids = panels.map((panel) => tab(panel).id);
    expect(new Set(ids).size).toBe(2);
    for (const [index, panel] of panels.entries()) {
      const controlled = document.getElementById(tab(panel).getAttribute("aria-controls")!);
      expect(controlled).toBe(panel.element.querySelector(".chat-files-panel__content"));
      panel.update({ previews: [...panel.files().previews] });
      expect(tab(panel).id).toBe(ids[index]);
    }
  });

  it("leads from a file that cannot be read to the browser, and tries again in its tab", async () => {
    const host = createWorkspaceHost();
    const first = Promise.withResolvers<never>();
    const getFile = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(textResponse(host, "retry.txt", "Ready"));
    host.sessions.getFile = getFile;
    const panel = mountWorkspacePanel(host, "desktop");
    void openSessionWorkspaceFile(host, { path: "retry.txt" });
    await eventually(() =>
      expect(panel.page()?.querySelector("app-panel-loading-skeleton")).not.toBeNull(),
    );
    const preview = getSessionWorkspace(host).previews[0]!;
    first.reject(new Error("temporary failure"));
    await eventually(() => expect(panel.element.textContent).toContain("temporary failure"));
    const name = panel.page()!.querySelector<HTMLElement>(".chat-files-panel__path")!;
    expect([name.textContent, name.title]).toEqual(["retry.txt", "retry.txt"]);
    const browse = panel.button("Browse files");
    browse.focus();
    browse.click();
    await eventually(() => expect(document.activeElement).toBe(panel.catalog()));
    expect(panel.catalog().hidden).toBe(false);
    expect(getSessionWorkspace(host).activePreviewId).toBeNull();
    expect(getSessionWorkspace(host).previews).toEqual([preview]);
    void openSessionWorkspaceFile(host, { path: "retry.txt" });
    await eventually(() => expect(panel.page()?.textContent).toContain("Ready"));
    expect(panel.element.textContent).not.toContain("temporary failure");
    expect(getSessionWorkspace(host).previews).toEqual([preview]);
  });

  it("keeps open files while tabs change, move and go to the header", async () => {
    const [a, b] = [markdown("a.md"), markdown("b.txt")];
    const panel = mountPanel({ previews: [a, b], activeId: a.id, tabsInHeader: true });
    const text = panel.page()!.querySelector("textarea")!;
    text.value = "unsaved";
    const hosted = readPanelHostedTabs(panel.element)!;
    expect(hosted.hostedTabs.map((tab) => tab.label)).toEqual(["a.md", "b.txt"]);
    hosted.selectHostedTab(b.id);
    TestBed.tick();
    expect(text.isConnected).toBe(true);
    expect(panel.element.querySelector(".tabstrip")).toBeNull();
    panel.update({ tabsInHeader: false });
    expect(panel.element.querySelectorAll(".tabstrip-tab")).toHaveLength(2);
    panel.update({
      tabsInHeader: true,
      previews: [
        { ...b, label: "renamed-b.txt" },
        { ...a, label: "renamed-a.md" },
      ],
    });
    expect(readPanelHostedTabs(panel.element)?.hostedTabs.map((tab) => tab.label)).toEqual([
      "renamed-b.txt",
      "renamed-a.md",
    ]);
    expect([...panel.element.querySelectorAll("textarea")]).toContain(text);
    expect(text.value).toBe("unsaved");
    await hosted.closeHostedTab(a.id);
    TestBed.tick();
    expect(text.isConnected).toBe(false);
  });

  it("opens the browser from the button that it gives to the header", async () => {
    const before = i18n.getLocale();
    onTestFinished(async () => {
      await i18n.setLocale(before);
    });
    await i18n.setLocale("en");
    const panel = mountPanel({ tabsInHeader: true });
    const { hostedActions } = readPanelHostedTabs(panel.element)!;
    if (!(hostedActions instanceof HTMLElement)) {
      throw new Error("The panel has no button for the header");
    }
    document.body.append(hostedActions);
    onTestFinished(() => hostedActions.remove());
    TestBed.tick();
    expect(hostedActions.getAttribute("aria-label")).toBe("Files");
    hostedActions.click();
    TestBed.tick();
    expect(panel.files().activeId).toBeNull();
    expect(panel.catalog().hidden).toBe(false);
    await i18n.setLocale("de");
    TestBed.tick();
    expect(hostedActions.getAttribute("aria-label")).toBe("Dateien");

    panel.update({ activeId: "same.ts" });
    const link = [...panel.element.querySelectorAll("button")].find(
      (button) => button.textContent === "Browse linked file",
    )!;
    link.focus();
    link.click();
    await eventually(() => expect(document.activeElement).toBe(panel.catalog()));
    expect(link.isConnected).toBe(true);
  });
});
