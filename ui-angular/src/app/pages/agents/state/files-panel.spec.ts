import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { AgentFileEntry } from "@ui/api/types.ts";
import type { AgentFileOutcome } from "@ui/pages/agents/files.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createAgentFilesPanel, type AgentFilesInput } from "./files-panel";
import { eventually } from "./testing/page-fixture";

const file = (name: string, overrides: Partial<AgentFileEntry> = {}): AgentFileEntry => ({
  name,
  path: `/work/${name}`,
  missing: false,
  ...overrides,
});

function mount(
  dataOverrides: Partial<AgentFilesInput["data"]> = {},
  overrides: Partial<AgentFilesInput> = {},
) {
  const calls = {
    onFileDraftChange: vi.fn<AgentFilesInput["onFileDraftChange"]>(),
    onFileOverwrite: vi.fn<AgentFilesInput["onFileOverwrite"]>(),
    onFileReload: vi.fn<AgentFilesInput["onFileReload"]>(),
    onFileReset: vi.fn<AgentFilesInput["onFileReset"]>(),
    onFileSave: vi.fn<AgentFilesInput["onFileSave"]>(),
    onLoadFiles: vi.fn<AgentFilesInput["onLoadFiles"]>(),
    onSelectFile: vi.fn<AgentFilesInput["onSelectFile"]>(),
  };
  let retirement = Promise.withResolvers<void>();
  const input = signal<AgentFilesInput>({
    agentId: "main",
    canWrite: true,
    listLoading: false,
    listRead: null,
    presentationRetired: () => retirement.promise,
    data: {
      agentFileActive: "AGENTS.md",
      agentFileConflict: null,
      agentFileEditors: { "AGENTS.md": { content: "one two", draft: "one two three\n" } },
      agentFileOutcome: null,
      agentFileRead: null,
      agentFileSaving: false,
      agentFilesList: {
        agentId: "main",
        workspace: "/work",
        files: [
          file("AGENTS.md"),
          file("SOUL.md", { missing: true }),
          file("BOOTSTRAP.md", { missing: true, expectedAbsent: true }),
        ],
      },
      agentFilesLoading: false,
      ...dataOverrides,
    },
    ...calls,
    ...overrides,
  });
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  onTestFinished(() => injector.destroy());
  const panel = runInInjectionContext(injector, () => createAgentFilesPanel(input));
  TestBed.tick();
  return {
    ...calls,
    panel,
    /** The page publishes the same object again after it changed something in it. */
    changeInPlace(patch: Partial<AgentFilesInput["data"]>) {
      Object.assign(input().data, patch);
      input.update((current) => ({ ...current }));
    },
    retire() {
      const previous = retirement;
      retirement = Promise.withResolvers<void>();
      previous.resolve();
      input.update((current) => ({ ...current }));
    },
    setData(patch: Partial<AgentFilesInput["data"]>) {
      input.update((current) => ({ ...current, data: { ...current.data, ...patch } }));
      TestBed.tick();
    },
  };
}

describe("files", () => {
  it("separates files that can be added from files that are missing", () => {
    const { panel, setData } = mount();
    expect(panel.tabs()).toEqual([
      { name: "AGENTS.md", label: "AGENTS", missing: false },
      { name: "SOUL.md", label: "SOUL", missing: true },
    ]);
    expect(panel.creatable()).toEqual([{ name: "BOOTSTRAP.md", label: "BOOTSTRAP" }]);
    setData({ agentFileActive: "BOOTSTRAP.md" });
    expect(panel.tabs()?.map(({ name }) => name)).toContain("BOOTSTRAP.md");
    expect(panel.creatable()).toEqual([]);
    expect(panel.missingHint()).toBeTruthy();
  });

  it("follows a state that is changed in place", () => {
    const { changeInPlace, panel } = mount({ agentFileActive: null });
    expect(panel.entry()).toBeNull();
    changeInPlace({ agentFileActive: "AGENTS.md" });
    expect(panel.entry()?.name).toBe("AGENTS.md");
  });

  it("does not show the files of another agent", () => {
    const { panel } = mount({}, { agentId: "writer" });
    expect(panel.tabs()).toBeNull();
    expect(panel.entry()).toBeNull();
  });

  it("waits for a running read before another file opens", async () => {
    const read = Promise.withResolvers<AgentFileOutcome>();
    const page = mount({ agentFileRead: read.promise, agentFileOutcome: read.promise });
    page.panel.select("SOUL.md");
    expect(page.onSelectFile).not.toHaveBeenCalled();
    read.resolve({ error: "File is locked" });
    await eventually(() => expect(page.panel.error()).toBe("File is locked"));
    page.panel.select("SOUL.md");
    expect(page.onSelectFile).toHaveBeenCalledExactlyOnceWith("SOUL.md");
  });

  it("describes the draft and not the saved file", () => {
    expect(mount().panel.preview()).toMatchObject({
      path: "AGENTS.md",
      markdown: "one two three\n",
      words: 3,
      lines: 2,
    });
  });
});

describe("saving", () => {
  it("saves a changed draft once and shows the write until it ends", async () => {
    const write = Promise.withResolvers<boolean>();
    const page = mount();
    page.onFileSave.mockReturnValue(write.promise);
    const done = page.panel.save();
    void page.panel.save();
    expect(page.panel.saving()).toBe(true);
    expect(page.onFileSave).toHaveBeenCalledExactlyOnceWith("AGENTS.md");
    write.resolve(true);
    await done;
    expect(page.panel.saving()).toBe(false);
  });

  it("does not show a write that belongs to a page that was left", async () => {
    const page = mount();
    page.onFileSave.mockReturnValue(new Promise<boolean>(() => {}));
    const done = page.panel.save();
    page.retire();
    expect(page.panel.saving()).toBe(false);
    await done;
  });

  it("changes nothing without write access or a changed draft", async () => {
    const readOnly = mount({}, { canWrite: false });
    readOnly.panel.edit("next");
    readOnly.panel.reset();
    await readOnly.panel.save();
    expect(readOnly.onFileDraftChange).not.toHaveBeenCalled();
    expect(readOnly.onFileReset).not.toHaveBeenCalled();
    expect(readOnly.onFileSave).not.toHaveBeenCalled();
    const clean = mount({
      agentFileEditors: { "AGENTS.md": { content: "same", draft: "same" } },
    });
    await clean.panel.save();
    expect(clean.onFileSave).not.toHaveBeenCalled();
  });
});

describe("conflict", () => {
  it("offers the file on disk or the draft", async () => {
    const page = mount({ agentFileConflict: "AGENTS.md" });
    expect(page.panel.error()).toBeTruthy();
    const resolved = vi.fn();
    await page.panel.reload(resolved);
    expect(page.onFileReload).toHaveBeenCalledExactlyOnceWith("AGENTS.md", resolved);
    await page.panel.overwrite(resolved);
    expect(page.onFileOverwrite).toHaveBeenCalledExactlyOnceWith("AGENTS.md", resolved);
  });

  it("does not resolve twice, without a conflict or without write access", async () => {
    const busy = mount({ agentFileConflict: "AGENTS.md", agentFileSaving: true });
    await busy.panel.reload();
    await busy.panel.overwrite();
    const none = mount();
    await none.panel.overwrite();
    const readOnly = mount({ agentFileConflict: "AGENTS.md" }, { canWrite: false });
    await readOnly.panel.overwrite();
    for (const page of [busy, none, readOnly]) {
      expect(page.onFileOverwrite).not.toHaveBeenCalled();
    }
    expect(busy.onFileReload).not.toHaveBeenCalled();
    await readOnly.panel.reload();
    expect(readOnly.onFileReload).toHaveBeenCalledOnce();
  });
});
