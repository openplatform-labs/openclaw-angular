import type {
  SkillLibraryEntry,
  SkillLibraryFile,
  SkillsLibraryReadResult,
} from "@openclaw/gateway-protocol";
import { bytesToBase64 } from "@ui/lib/bytes-base64.ts";
import { libraryFileText } from "@ui/pages/skills/library-file-text.ts";

type DraftFile = Readonly<SkillLibraryFile>;

/** A skill of the library that is being written. `base…` is what the gateway has. */
export type LibraryDraft = {
  importedFiles?: boolean;
  entry: SkillLibraryEntry | null;
  slug: string;
  content: string;
  baseContent: string;
  files: readonly DraftFile[];
  baseFiles: readonly DraftFile[];
  revisions: SkillsLibraryReadResult["revisions"];
  selectedFile: string;
  removedFile?: { file: DraftFile; index: number };
  rollbackRevision: string;
};

export const SKILL_FILE = "SKILL.md";

export function createLibraryDraft(read?: SkillsLibraryReadResult): LibraryDraft {
  return {
    entry: read?.entry ?? null,
    slug: read?.entry.slug ?? "",
    content: read?.content ?? "",
    baseContent: read?.content ?? "",
    files: read?.files ?? [],
    baseFiles: read?.files ?? [],
    revisions: read?.revisions ?? [],
    selectedFile: SKILL_FILE,
    rollbackRevision: "",
  };
}

const base64Of = (file: DraftFile): string =>
  file.encoding === "base64" ? file.content : bytesToBase64(new TextEncoder().encode(file.content));

/** Editing a file changes its encoding to text. That alone is no change. */
function sameLibraryFile(left: DraftFile, right: DraftFile): boolean {
  if (Boolean(left.executable) !== Boolean(right.executable)) {
    return false;
  }
  return left.encoding === right.encoding
    ? left.content === right.content
    : base64Of(left) === base64Of(right);
}

export function libraryDraftChanged(draft: LibraryDraft): boolean {
  if (draft.slug !== (draft.entry?.slug ?? "") || draft.content !== draft.baseContent) {
    return true;
  }
  if (draft.files === draft.baseFiles) {
    return false;
  }
  if (draft.files.length !== draft.baseFiles.length) {
    return true;
  }
  const base = new Map(draft.baseFiles.map((file) => [file.path, file]));
  return draft.files.some((file) => {
    const original = base.get(file.path);
    return !original || !sameLibraryFile(file, original);
  });
}

/** Files that the gateway has already are named instead of sent again. */
export function libraryDraftUpload(draft: LibraryDraft): {
  files: DraftFile[];
  retainFiles: string[];
} {
  const base = new Map(
    draft.entry ? draft.baseFiles.map((file) => [file.path, file] as const) : [],
  );
  const retainFiles: string[] = [];
  const files = draft.files.filter((file) => {
    const original = base.get(file.path);
    if (original && sameLibraryFile(file, original)) {
      retainFiles.push(file.path);
      return false;
    }
    return true;
  });
  return { files, retainFiles };
}

/** The selected file besides SKILL.md. */
export function selectedSupportFile(draft: LibraryDraft): DraftFile | undefined {
  return draft.files.find((file) => file.path === draft.selectedFile);
}

/** The text in the editor, or null for a file that is not text. */
export function libraryDraftText(draft: LibraryDraft): string | null {
  if (draft.selectedFile === SKILL_FILE) {
    return draft.content;
  }
  const file = selectedSupportFile(draft);
  return file ? libraryFileText(file) : null;
}

export function writeSelectedFile(draft: LibraryDraft, content: string): void {
  if (draft.selectedFile === SKILL_FILE) {
    draft.content = content;
  } else {
    changeSelectedFile(draft, { content, encoding: "utf8" });
  }
}

export function changeSelectedFile(draft: LibraryDraft, change: Partial<SkillLibraryFile>): void {
  draft.files = draft.files.map((file) =>
    file.path === draft.selectedFile ? { ...file, ...change } : file,
  );
}

export function removeSelectedFile(draft: LibraryDraft): void {
  const index = draft.files.findIndex((file) => file.path === draft.selectedFile);
  const file = draft.files[index];
  if (file) {
    draft.removedFile = { file, index };
    draft.files = draft.files.toSpliced(index, 1);
    draft.selectedFile = SKILL_FILE;
  }
}

export function restoreRemovedFile(draft: LibraryDraft): void {
  const removed = draft.removedFile;
  if (!removed) {
    return;
  }
  draft.files = draft.files.toSpliced(removed.index, 0, removed.file);
  if (draft.selectedFile === SKILL_FILE) {
    draft.selectedFile = removed.file.path;
  }
  delete draft.removedFile;
}

/** Adds an empty text file and opens it. False when a file has that name already. */
export function addTextFile(draft: LibraryDraft, path: string): boolean {
  if (path === SKILL_FILE || draft.files.some((file) => file.path === path)) {
    return false;
  }
  if (draft.removedFile?.file.path.toLowerCase() === path.toLowerCase()) {
    delete draft.removedFile;
  }
  draft.files = [...draft.files, { path, content: "", encoding: "utf8" }];
  draft.selectedFile = path;
  return true;
}
