import { i18n } from "@ui/i18n/index.ts";
import type { AgentFileOutcome } from "@ui/pages/agents/files.ts";
import { gatewayRequestError } from "@ui/test-helpers/gateway-errors.test-support.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentsPageView } from "../state/agents-page-state";
import {
  type Adjust,
  eventually,
  openAgentsPage,
  type OpenPage,
  prepareDom,
  settle,
  texts,
} from "../testing/open-page";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

type Data = ReturnType<AgentsPageView["readData"]>;
type FilesView = AgentsPageView["agentFiles"];

const PATH = "/settings/agents/main/files";
const list = (...files: { name: string; missing: boolean; expectedAbsent?: boolean }[]) => ({
  agentId: "main",
  workspace: "/work/garden",
  files: files.map((file) => ({ ...file, path: `/work/garden/${file.name}` })),
});
const withFiles =
  (data: Partial<Data>, files: Partial<FilesView> = {}): Adjust =>
  (page) => ({
    ...page,
    agentFiles: { ...page.agentFiles, ...files },
    readData: () => ({
      ...page.readData(),
      agentFilesList: list({ name: "AGENTS.md", missing: false }),
      agentFileActive: "AGENTS.md",
      agentFileEditors: { "AGENTS.md": { content: "Original", draft: "Edited" } },
      ...data,
    }),
  });

const editor = (page: OpenPage) => page.get<HTMLTextAreaElement>("#agent-file-content");
const tab = (page: OpenPage, name: string) =>
  page.get<HTMLElementTagNameMap["cds-tab"]>(`[id='agent-files-tab-${name}']`);
/** Its accessible name changes while it saves. */
const save = (page: OpenPage) => page.all<HTMLButtonElement>(".agent-file-actions button").at(-1)!;
/** Files that do not exist yet, by name. */
const missingFiles = (page: OpenPage) =>
  page.get<HTMLElementTagNameMap["cds-select"]>(".agent-tab-add cds-select");
const add = (page: OpenPage, label: string) =>
  missingFiles(page).dispatchEvent(
    new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: label } }),
  );
const write = (page: OpenPage, text: string) => {
  editor(page).value = text;
  editor(page).dispatchEvent(new Event("input", { bubbles: true }));
};

describe("the files", () => {
  it("open one at a time", async () => {
    const onSelectFile = vi.fn();
    const files = {
      agentFilesList: list(
        { name: "AGENTS.md", missing: false },
        { name: "SOUL.md", missing: false },
      ),
    };
    const page = await openAgentsPage({
      path: PATH,
      adjust: withFiles({ ...files, agentFilesLoading: true }, { onSelectFile }),
    });
    expect(tab(page, "SOUL.md").disabled).toBe(true);
    tab(page, "SOUL.md").click();
    expect(onSelectFile).not.toHaveBeenCalled();
    page.adjust(withFiles(files, { onSelectFile }));
    await settle();
    expect(tab(page, "SOUL.md").disabled).toBe(false);
    tab(page, "SOUL.md").click();
    await eventually(() => expect(onSelectFile).toHaveBeenCalledExactlyOnceWith("SOUL.md"));
    expect(page.get("#agent-file-panel").getAttribute("aria-labelledby")).toBe(
      "agent-files-tab-AGENTS.md",
    );
  });

  it("that are usually absent can be added, and only a real gap is marked", async () => {
    const onSelectFile = vi.fn();
    const page = await openAgentsPage({
      path: PATH,
      adjust: withFiles(
        {
          agentFilesList: list(
            { name: "AGENTS.md", missing: true },
            { name: "SOUL.md", missing: true, expectedAbsent: true },
            { name: "MEMORY.md", missing: true, expectedAbsent: true },
          ),
          agentFileEditors: { "AGENTS.md": { content: "", draft: "" } },
        },
        { onSelectFile },
      ),
    });
    expect(texts(page.all(".agent-file-tabs cds-tab"))).toEqual([
      expect.stringMatching(/^AGENTS\s*Missing$/u),
    ]);
    expect(texts(missingFiles(page).querySelectorAll("cds-select-item"))).toEqual([
      "Add file…",
      "SOUL",
      "MEMORY",
    ]);
    add(page, "SOUL");
    expect(onSelectFile).toHaveBeenCalledExactlyOnceWith("SOUL.md");
    expect(missingFiles(page).value).toBe("Add file…");
  });

  it("say what is missing when nothing could be listed", async () => {
    const page = await openAgentsPage({
      path: PATH,
      adjust: withFiles({ agentFilesList: null, agentFileActive: null, agentFileEditors: {} }),
    });
    expect(page.query("app-agent-files app-settings-empty")).not.toBeNull();
    page.adjust(
      withFiles(
        { agentFilesList: null, agentFileActive: null, agentFileEditors: {} },
        { listLoading: true },
      ),
    );
    expect(page.query("app-agent-files app-settings-skeleton")).not.toBeNull();
    page.adjust(withFiles({ agentFilesList: list(), agentFileActive: null, agentFileEditors: {} }));
    expect(page.text(page.get("app-agent-files"))).toContain("No files yet.");
  });

  it("can be read but not written by a reader", async () => {
    const page = await openAgentsPage({
      path: PATH,
      scopes: ["operator.read"],
      adjust: withFiles({}),
    });
    expect(editor(page).disabled).toBe(true);
    expect(save(page).disabled).toBe(true);
    expect(page.button("Preview").disabled).toBe(false);
    expect(page.gateway.calls("templates.scripts.list")).toEqual([]);
  });
});

describe("the editor", () => {
  it("shows a failed read and stays in place while it is tried again", async () => {
    const reads = [
      Promise.withResolvers<AgentFileOutcome>(),
      Promise.withResolvers<AgentFileOutcome>(),
    ];
    const reading = (index: number) =>
      withFiles({
        agentFileRead: reads[index]!.promise,
        agentFileOutcome: reads[index]!.promise,
      });
    const page = await openAgentsPage({ path: PATH, adjust: reading(0) });
    const field = editor(page);
    const refresh = () => page.get("app-agent-files app-refresh-button").querySelector("button")!;
    expect(refresh().getAttribute("aria-busy")).toBe("true");
    reads[0]!.resolve({ error: "Synthetic file unavailable" });
    await eventually(() =>
      expect(texts(page.all("[role='alert']"))).toEqual(["Synthetic file unavailable"]),
    );
    page.adjust(reading(1));
    expect(page.all("[role='alert']")).toEqual([]);
    reads[1]!.resolve({ result: true });
    await eventually(() => expect(refresh().getAttribute("aria-busy")).not.toBe("true"));
    expect(editor(page)).toBe(field);
    expect(field.value).toBe("Edited");
  });

  it("shows a write at once, takes edits meanwhile, and says why it failed", async () => {
    const outcome = Promise.withResolvers<AgentFileOutcome>();
    const done = Promise.withResolvers<boolean>();
    const onFileSave = vi.fn(() => done.promise);
    const page = await openAgentsPage({ path: PATH, adjust: withFiles({}, { onFileSave }) });
    const field = editor(page);
    save(page).focus();
    save(page).click();
    page.adjust(
      withFiles({ agentFileSaving: true, agentFileOutcome: outcome.promise }, { onFileSave }),
    );
    expect(save(page).getAttribute("aria-label")).toMatch(/^Saving/u);
    expect(save(page).getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(save(page));
    save(page).click();
    expect(onFileSave).toHaveBeenCalledExactlyOnceWith("AGENTS.md");
    expect(field.disabled).toBe(false);
    outcome.resolve({ error: "Synthetic write rejected" });
    done.resolve(false);
    page.adjust(
      withFiles({
        agentFileOutcome: outcome.promise,
        agentFileEditors: { "AGENTS.md": { content: "Original", draft: "A newer edit" } },
      }),
    );
    await eventually(() =>
      expect(texts(page.all("[role='alert']"))).toEqual(["Synthetic write rejected"]),
    );
    expect(save(page).hasAttribute("aria-label")).toBe(false);
    expect(save(page).disabled).toBe(false);
    expect(editor(page)).toBe(field);
    expect(field.value).toBe("A newer edit");
  });

  it.each([
    ["Reload", "#agent-file-content"],
    ["Overwrite", ".agent-file-actions button:last-child"],
  ] as const)("gives the focus on when %s solved a conflict", async (name, target) => {
    const conflict = withFiles({
      agentFileConflict: "AGENTS.md",
      agentFileOutcome: Promise.resolve({ error: "File changed on disk" }),
    });
    let solved = () => {};
    const solve = async (_name: string, onResolved?: () => void) => {
      solved = () => onResolved?.();
      return true;
    };
    const page = await openAgentsPage({
      path: PATH,
      adjust: (view) => {
        const next = conflict(view);
        return {
          ...next,
          agentFiles: { ...next.agentFiles, onFileReload: solve, onFileOverwrite: solve },
        };
      },
    });
    await eventually(() => page.button(name));
    page.button(name).focus();
    page.button(name).click();
    solved();
    expect(document.activeElement).toBe(page.get(target));
    page.get("#agents-tab-files").focus();
    solved();
    expect(document.activeElement).not.toBe(page.get(target));
  });

  it("keeps the ways out of a conflict after the file was read again", async () => {
    const page = await openAgentsPage({
      path: PATH,
      adjust: withFiles({
        agentFileConflict: "AGENTS.md",
        agentFileOutcome: Promise.resolve({ error: "Synthetic file conflict" }),
      }),
    });
    await eventually(() => expect(page.text()).toContain("Synthetic file conflict"));
    page.adjust(
      withFiles({
        agentFileConflict: "AGENTS.md",
        agentFileOutcome: Promise.resolve({ result: true }),
      }),
    );
    await settle();
    expect(page.text()).not.toContain("Synthetic file conflict");
    expect(page.button("Reload").getAttribute("aria-disabled")).not.toBe("true");
    expect(page.button("Overwrite").disabled).toBe(false);
    expect(editor(page).value).toBe("Edited");
  });
});

/** A gateway with two agents and two files each, whose first file can change behind the page. */
async function openWorkspaces(options: { missing?: boolean } = {}) {
  const disk = {
    missing: options.missing ?? false,
    content: options.missing ? "" : "main AGENTS.md saved",
    hash: "a".repeat(64),
  };
  const watched = ({ agentId, name }: { agentId: string; name: string }) =>
    agentId === "main" && name === "AGENTS.md";
  const describeFile = (params: { agentId: string; name: string }) => ({
    agentId: params.agentId,
    workspace: `/work/${params.agentId}`,
    file: {
      name: params.name,
      path: `/work/${params.agentId}/${params.name}`,
      ...(watched(params)
        ? {
            missing: disk.missing,
            content: disk.content,
            hash: disk.missing ? undefined : disk.hash,
          }
        : {
            missing: false,
            content: `${params.agentId} ${params.name} saved`,
            hash: "d".repeat(64),
          }),
    },
  });
  type Write = {
    agentId: string;
    name: string;
    content: string;
    expectedHash?: string;
    expectedMissing?: true;
  };
  const page = await openAgentsPage({
    path: PATH,
    handlers: {
      "agents.files.list": (params) => {
        const { agentId } = params as { agentId: string };
        return {
          agentId,
          workspace: `/work/${agentId}`,
          files: ["AGENTS.md", "SOUL.md"].map((name) => ({
            name,
            path: `/work/${agentId}/${name}`,
            missing: watched({ agentId, name }) && disk.missing,
            expectedAbsent: true,
          })),
        };
      },
      "agents.files.get": (params) => describeFile(params as Write),
      "agents.files.set": (params) => {
        const request = params as Write;
        if (request.expectedMissing ? !disk.missing : request.expectedHash !== disk.hash) {
          throw gatewayRequestError("INVALID_REQUEST", "File changed on disk", {
            details: { type: "agent_file_conflict" },
          });
        }
        Object.assign(disk, { content: request.content, missing: false });
        return describeFile(request);
      },
    },
  });
  const shows = (value: string) => eventually(() => expect(editor(page).value).toBe(value));
  return { page, disk, shows };
}
const visitWriterAndBack = async (page: OpenPage) => {
  await page.visit("/settings/agents/writer/files");
  await eventually(() => expect(editor(page).value).toBe("writer AGENTS.md saved"));
  await page.visit(PATH);
};

describe("an unsaved edit", () => {
  it.each(["unsaved local instructions", ""])(
    "survives another file, another agent and a reconnect (%j)",
    async (draft) => {
      const { page, disk, shows } = await openWorkspaces();
      await shows(disk.content);
      write(page, draft);
      await eventually(() => expect(save(page).disabled).toBe(false));
      tab(page, "SOUL.md").click();
      await shows("main SOUL.md saved");
      tab(page, "AGENTS.md").click();
      await shows(draft);
      await visitWriterAndBack(page);
      await shows(draft);
      page.gateway.publish({ phase: "reconnecting" });
      page.gateway.publish({ phase: "connected" });
      await settle();
      await shows(draft);
      expect(page.gateway.calls("agents.files.set")).toEqual([]);
    },
  );

  it.each([false, true])(
    "never overwrites a newer file without being asked (missing before: %s)",
    async (missing) => {
      const { page, disk, shows } = await openWorkspaces({ missing });
      await shows(disk.content);
      await eventually(() => expect(editor(page).disabled).toBe(false));
      write(page, "my draft");
      await page.visit("/settings/agents/writer/files");
      Object.assign(disk, { content: "changed on disk", hash: "b".repeat(64), missing: false });
      await page.visit(PATH);
      await shows("my draft");
      await eventually(() => expect(save(page).disabled).toBe(false));
      save(page).click();
      await eventually(() => expect(page.text()).toContain("File changed on disk"));
      expect(page.gateway.calls("agents.files.set")).toEqual([
        {
          agentId: "main",
          name: "AGENTS.md",
          content: "my draft",
          expectedWorkspace: "/work/main",
          ...(missing ? { expectedMissing: true } : { expectedHash: "a".repeat(64) }),
        },
      ]);
      await visitWriterAndBack(page);
      await shows("my draft");
      page.button("Overwrite").click();
      await eventually(() => expect(disk.content).toBe("my draft"));
      await eventually(() => expect(page.findButton("Overwrite")).toBeNull());
      await eventually(() => expect(save(page).disabled).toBe(true));
    },
  );

  it("is no edit any more when the file already says the same", async () => {
    const { page, disk, shows } = await openWorkspaces();
    await shows(disk.content);
    write(page, "the same words");
    await page.visit("/settings/agents/writer/files");
    Object.assign(disk, { content: "the same words", hash: "b".repeat(64) });
    await page.visit(PATH);
    await shows("the same words");
    await eventually(() => expect(save(page).disabled).toBe(true));
    write(page, "next edit");
    await eventually(() => expect(save(page).disabled).toBe(false));
    save(page).click();
    await eventually(() => expect(disk.content).toBe("next edit"));
    expect(page.gateway.calls("agents.files.set").at(-1)).toMatchObject({
      content: "next edit",
      expectedHash: "b".repeat(64),
    });
  });

  it("belongs to the gateway it was read from", async () => {
    const { page, disk, shows } = await openWorkspaces();
    await shows(disk.content);
    write(page, "for the old gateway");
    disk.content = "instructions of the new gateway";
    page.gateway.replaceClient();
    await shows("instructions of the new gateway");
  });
});
