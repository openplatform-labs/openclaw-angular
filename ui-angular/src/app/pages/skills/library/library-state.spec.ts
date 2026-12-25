import type {
  SkillLibraryFile,
  SkillsLibraryListResult,
  SkillsLibraryReadResult,
  SkillsLibraryReceipt,
} from "@openclaw/gateway-protocol";
import { i18n } from "@ui/i18n/index.ts";
import { uploadsDisabledMessage } from "@ui/lib/uploads.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmDialogOptions } from "../../../core/dialogs/ui-dialogs";
import { installDialogs } from "../../agents/state/testing/page-root";
import {
  fileWithReader,
  libraryEntry,
  libraryList,
  librarySkill,
  mountLibrary,
  openLibrarySkill,
  savedReceipt,
} from "./testing/library-fixture";

const confirm = vi.fn<(options: ConfirmDialogOptions) => Promise<boolean>>();
const bytes = (text: string) => new TextEncoder().encode(text).buffer;

beforeEach(async () => {
  await i18n.setLocale("en");
  confirm.mockReset().mockResolvedValue(false);
  installDialogs({ confirm });
});

describe("unsaved changes", () => {
  it("come from the whole skill, not from the history of edits", async () => {
    const { library, read, request } = await openLibrarySkill();
    const file = read.files[0]!;
    const edit = library.editDraft;
    expect(library.isDirty()).toBe(false);
    edit((draft) => (draft.content += " changed"));
    expect(library.isDirty()).toBe(true);
    await library.close();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(library.state.draft).not.toBeNull();
    edit((draft) => (draft.content = read.content));
    expect(library.isDirty()).toBe(false);
    edit((draft) => (draft.slug += "-renamed"));
    expect(library.isDirty()).toBe(true);
    edit((draft) => {
      draft.slug = read.entry.slug;
      draft.files = [{ ...file, encoding: "utf8", content: "picture" }];
    });
    expect(library.isDirty()).toBe(false);
    for (const files of [
      [{ ...file, executable: true }],
      [{ ...file, encoding: "utf8" as const, content: "changed" }],
      [...read.files, { path: "empty.txt", content: "", encoding: "utf8" as const }],
      [],
    ]) {
      edit((draft) => (draft.files = files));
      expect(library.isDirty()).toBe(true);
    }
    edit((draft) => {
      draft.files = read.files;
      draft.selectedFile = file.path;
      draft.rollbackRevision = "not-an-edit";
    });
    expect(library.isDirty()).toBe(false);
    await library.save();
    expect(request).toHaveBeenCalledTimes(1);
    await library.close();
    expect(library.state.draft).toBeNull();
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("are asked about before another skill opens", async () => {
    const { library, request } = await openLibrarySkill();
    library.editDraft((draft) => (draft.content = "Mine"));
    await library.open("other");
    expect(confirm).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(1);
    expect(library.state.draft?.content).toBe("Mine");
  });
});

it("asks before a skill is removed, and shows no change until then", async () => {
  const { library, request } = await openLibrarySkill();
  const answer = Promise.withResolvers<boolean>();
  confirm.mockReturnValueOnce(answer.promise);
  const removal = library.mutate("remove");
  expect(confirm).toHaveBeenCalledOnce();
  expect(confirm.mock.calls[0]![0].danger).toBe(true);
  expect(library.saving()).toBe(false);
  expect(library.state.busy).toBe(false);
  answer.resolve(false);
  await removal;
  expect(request).toHaveBeenCalledTimes(1);
  expect(library.state.draft).not.toBeNull();
});

it("removes a skill and closes it", async () => {
  const { library, request, read } = await openLibrarySkill();
  confirm.mockResolvedValue(true);
  request
    .mockResolvedValueOnce({ ...savedReceipt(read), state: "removed" })
    .mockResolvedValueOnce(libraryList());
  await library.mutate("remove");
  expect(request).toHaveBeenNthCalledWith(2, "skills.library.mutate", {
    action: "remove",
    skillId: read.entry.skillId,
    expectedRevision: read.entry.revision,
  });
  expect(library.state).toMatchObject({ draft: null, error: null, busy: false });
});

it.each([
  { action: "disable", outcome: "error", change: { enabled: false } },
  { action: "share", outcome: "success", change: { shared: true } },
] as const)("shows a running $action until its $outcome", async ({ action, outcome, change }) => {
  const { library, next, read } = await openLibrarySkill();
  library.edit((state) => (state.list = libraryList({ entries: [read.entry] })));
  const mutation = next<SkillsLibraryReceipt>();
  const reload = next<SkillsLibraryListResult>();
  const running = library.mutate(action);
  expect(library.entry()).toMatchObject(change);
  expect(library.entries()[0]).toMatchObject(change);
  expect(library.saving()).toBe(true);
  if (outcome === "error") {
    mutation.reject(new Error("Synthetic rejected library update"));
    await running;
    expect(library.entry()).toEqual(read.entry);
    expect(library.state.error).toContain("Synthetic rejected library update");
  } else {
    const receipt = savedReceipt(read, { shared: true });
    mutation.resolve(receipt);
    await vi.waitFor(() => expect(library.state.loading).toBe(true));
    expect(library.saving()).toBe(true);
    reload.resolve(libraryList({ entries: [receipt.entry] }));
    await running;
    expect(library.state.draft?.entry?.revision).toBe(receipt.entry.revision);
    expect(library.state.notice).toContain("Use in a new session.");
  }
  expect(library.saving()).toBe(false);
});

it("restores an older revision into the editor", async () => {
  const { library, request, read } = await openLibrarySkill();
  const receipt = savedReceipt(read);
  library.editDraft((draft) => (draft.rollbackRevision = "0".repeat(64)));
  request
    .mockResolvedValueOnce(receipt)
    .mockResolvedValueOnce(libraryList({ entries: [receipt.entry] }))
    .mockResolvedValueOnce({ ...read, entry: receipt.entry, content: "# Older", files: [] });
  await library.mutate("rollback");
  expect(request).toHaveBeenNthCalledWith(
    2,
    "skills.library.mutate",
    expect.objectContaining({ action: "rollback", revision: "0".repeat(64) }),
  );
  expect(library.state.draft).toMatchObject({
    content: "# Older",
    files: [],
    rollbackRevision: "",
    entry: receipt.entry,
  });
  expect(library.isDirty()).toBe(false);
});

it.each([
  { operation: "list", outcome: "error" },
  { operation: "read", outcome: "error" },
  { operation: "save", outcome: "error" },
  { operation: "save", outcome: "success" },
] as const)("ignores a late $operation $outcome of an earlier connection", async (test) => {
  const { operation, outcome } = test;
  const { library, next, request, reconnect } = mountLibrary();
  const read = librarySkill();
  const flag = operation === "list" ? "loading" : "busy";
  async function begin(content: string) {
    if (operation === "save") {
      request.mockResolvedValueOnce(read);
      await library.open(read.entry.skillId);
      library.editDraft((draft) => (draft.content = content));
    }
    const answer = next<unknown>();
    const running =
      operation === "list"
        ? library.load()
        : operation === "read"
          ? library.open(read.entry.skillId)
          : library.save();
    return { answer, running };
  }
  const old = await begin("Old edit");
  if (operation === "save") {
    expect(library.saving()).toBe(true);
  }
  reconnect();
  expect(library.saving()).toBe(false);
  const current = await begin("Current edit");
  if (outcome === "error") {
    old.answer.reject(new Error("Previous connection failed"));
  } else {
    old.answer.resolve(savedReceipt(read));
  }
  await old.running;
  expect(library.state).toMatchObject({ [flag]: true, error: null });
  if (operation === "save") {
    expect(library.state.draft).toMatchObject({ content: "Current edit", entry: read.entry });
    request.mockResolvedValueOnce(libraryList());
  }
  current.answer.resolve(
    operation === "list"
      ? libraryList({ profileId: "bob" })
      : operation === "read"
        ? { ...read, content: "Current edit" }
        : savedReceipt(read),
  );
  await current.running;
  expect(library.state).toMatchObject({ [flag]: false, error: null });
  if (operation === "list") {
    expect(library.state.list?.profileId).toBe("bob");
  } else {
    expect(library.state.draft?.content).toBe("Current edit");
    expect(library.state.draft?.entry?.revision).toBe(
      operation === "read" ? read.entry.revision : "b".repeat(64),
    );
  }
});

describe("files beside SKILL.md", () => {
  it.each([
    { content: "changed" },
    { encoding: "utf8" },
    { executable: true },
    { path: "assets/renamed.png" },
  ] satisfies Partial<SkillLibraryFile>[])(
    "are not changed, nor dropped, without uploads: %j",
    async (change) => {
      const { library, request, read, uploadsEnabled } = await openLibrarySkill();
      const changed = { ...read.files[0]!, ...change };
      library.editDraft((draft) => (draft.files = [changed]));
      uploadsEnabled.set(false);
      await library.save();
      expect(request).toHaveBeenCalledTimes(1);
      expect(library.state.error).toBe(uploadsDisabledMessage());
      expect(library.state.draft?.files).toEqual([changed]);
      expect(library.state.draft?.baseFiles).toEqual(read.files);
    },
  );

  it("are saved after the page is left, and kept by name on the next save", async () => {
    const { library, request, read, next, uploadsEnabled } = await openLibrarySkill([
      { path: "notes.txt", content: "Original notes", encoding: "utf8" },
    ]);
    const notes = { path: "notes.txt", content: "Updated notes", encoding: "utf8" as const };
    const added = { path: "new.txt", content: "New notes", encoding: "utf8" as const };
    library.editDraft((draft) => (draft.files = [draft.files[0]!, notes, added]));
    const answer = next<SkillsLibraryReceipt>();
    request.mockResolvedValueOnce(libraryList());
    const saving = library.save();
    library.retire();
    answer.resolve(savedReceipt(read));
    await saving;
    expect(library.state).toMatchObject({ busy: false, error: null });
    expect(request).toHaveBeenNthCalledWith(
      2,
      "skills.library.save",
      expect.objectContaining({ retainFiles: ["assets/image.png"], files: [notes, added] }),
    );
    expect(library.isDirty()).toBe(false);

    uploadsEnabled.set(false);
    library.editDraft((draft) => (draft.content = "# Next edit"));
    request.mockResolvedValueOnce(savedReceipt(read)).mockResolvedValueOnce(libraryList());
    await library.save();
    expect(library.state.error).toBeNull();
    expect(request).toHaveBeenNthCalledWith(4, "skills.library.save", {
      skillId: read.entry.skillId,
      slug: read.entry.slug,
      expectedRevision: "b".repeat(64),
      content: "# Next edit",
      retainFiles: ["assets/image.png", "notes.txt", "new.txt"],
      files: [],
    });
    expect(library.isDirty()).toBe(false);
    library.editDraft((draft) => (draft.content = read.content));
    expect(library.isDirty()).toBe(true);
  });
});

describe("import", () => {
  it("reads no file while uploads are off, and still lets a skill be written", async () => {
    const { library, request, uploadsEnabled } = mountLibrary();
    const read = vi.fn(async () => new ArrayBuffer(1));
    uploadsEnabled.set(false);
    library.setImportOpen(true);
    await library.importFiles([fileWithReader("SKILL.md", read)]);
    expect(read).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
    expect(library.state.error).toBe(uploadsDisabledMessage());
    library.create();
    library.editDraft((draft) => {
      draft.content = "# Manual skill";
      draft.slug = "manual";
    });
    await library.save();
    expect(request).toHaveBeenCalledWith(
      "skills.library.save",
      expect.objectContaining({ content: "# Manual skill" }),
    );
  });

  it.each([
    { name: "SKILL.md", phase: "read" },
    { name: "skill.zip", phase: "read" },
    { name: "SKILL.md", phase: "save" },
  ])("stops $name when uploads are turned off during $phase", async ({ name, phase }) => {
    const { library, request, uploadsEnabled } = mountLibrary();
    const read = Promise.withResolvers<ArrayBuffer>();
    const reading = library.importFiles([fileWithReader(name, () => read.promise)]);
    if (phase === "read") {
      uploadsEnabled.set(false);
    }
    read.resolve(bytes("# Skill"));
    await reading;
    if (phase === "save") {
      expect(library.state.draft?.content).toBe("# Skill");
      uploadsEnabled.set(false);
      await library.save();
    } else {
      expect(library.state.draft).toBeNull();
    }
    expect(request).not.toHaveBeenCalled();
    expect(library.state.error).toBe(uploadsDisabledMessage());
  });

  it("opens files in the editor, without the name of their folder", async () => {
    const { library } = mountLibrary();
    library.setImportOpen(true);
    library.edit((state) => (state.importSlug = "calendar"));
    const inFolder = (path: string, text: string) => {
      const file = fileWithReader(path.split("/").at(-1)!, async () => bytes(text));
      Object.defineProperty(file, "webkitRelativePath", { value: path });
      return file;
    };
    await library.importFiles([
      inFolder("folder/SKILL.md", "# Calendar"),
      inFolder("folder/scripts/run.sh", "echo"),
    ]);
    expect(library.local().importOpen).toBe(false);
    expect(library.state.draft).toMatchObject({
      entry: null,
      slug: "calendar",
      content: "# Calendar",
      importedFiles: true,
      files: [{ path: "scripts/run.sh", encoding: "base64" }],
    });
    expect(library.isDirty()).toBe(true);
  });

  it("needs a SKILL.md", async () => {
    const { library } = mountLibrary();
    await library.importFiles([fileWithReader("README.md", async () => bytes("# Read me"))]);
    expect(library.state.draft).toBeNull();
    expect(library.state.error).toBeTruthy();
  });

  it("sends an archive in the pieces that the gateway asks for", async () => {
    const { library, request, calls } = mountLibrary();
    vi.stubGlobal("crypto", {
      subtle: { digest: async () => new Uint8Array(32).fill(171).buffer },
    });
    library.setImportOpen(true);
    library.edit((state) => (state.importSlug = "zipped"));
    request
      .mockResolvedValueOnce({ uploadId: "up", offset: 0, maxChunkBytes: 4 })
      .mockResolvedValueOnce({ uploadId: "up", offset: 4 })
      .mockResolvedValueOnce({ uploadId: "up", offset: 5 })
      .mockResolvedValueOnce(savedReceipt(librarySkill()))
      .mockResolvedValueOnce(libraryList({ entries: [libraryEntry()] }));
    try {
      await library.importFiles([fileWithReader("skill.ZIP", async () => bytes("12345"))]);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(calls("skills.library.upload")).toEqual([
      { action: "begin", slug: "zipped", sizeBytes: 5, sha256: "ab".repeat(32) },
      { action: "chunk", uploadId: "up", offset: 0, data: btoa("1234") },
      { action: "chunk", uploadId: "up", offset: 4, data: btoa("5") },
      { action: "commit", uploadId: "up" },
    ]);
    expect(library.local().importOpen).toBe(false);
    expect(library.state).toMatchObject({ error: null, busy: false });
    expect(library.entries()).toHaveLength(1);
  });
});

it("opens a skill once while it is being read, and keeps the open one when a read fails", async () => {
  const { library, next, request } = mountLibrary();
  const read = librarySkill();
  const answer = next<SkillsLibraryReadResult>();
  const opening = library.open(read.entry.skillId);
  await library.open(read.entry.skillId);
  expect(request).toHaveBeenCalledTimes(1);
  answer.resolve(read);
  await opening;
  request.mockRejectedValueOnce(new Error("Library unavailable"));
  await library.open("another");
  expect(library.state.draft?.content).toBe(read.content);
  expect(library.state.error).toContain("Library unavailable");
});
