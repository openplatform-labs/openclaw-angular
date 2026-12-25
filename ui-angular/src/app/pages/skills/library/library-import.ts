import type {
  SkillLibraryFile,
  SkillsLibraryReceipt,
  SkillsLibraryUploadResult,
} from "@openclaw/gateway-protocol";
import {
  SKILL_LIBRARY_MAX_BUNDLE_BYTES,
  SKILL_LIBRARY_MAX_FILE_BYTES,
  SKILL_LIBRARY_MAX_FILES,
} from "@openclaw/gateway-protocol/skill-library-limits";
import { bytesToBase64 } from "@ui/lib/bytes-base64.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { SKILL_FILE } from "./library-draft";

export function isSkillArchive(files: readonly File[]): boolean {
  return files.length === 1 && files[0]!.name.toLowerCase().endsWith(".zip");
}

/** Sends a ZIP in the pieces that the gateway asks for. `request` checks the connection each time. */
export async function uploadSkillArchive(
  archive: File,
  slug: string,
  request: (params: unknown) => Promise<SkillsLibraryUploadResult>,
): Promise<SkillsLibraryReceipt> {
  if (archive.size < 1 || archive.size > SKILL_LIBRARY_MAX_BUNDLE_BYTES) {
    throw new Error(t("skillLibrary.bundleLimit"));
  }
  const bytes = new Uint8Array(await archive.arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const begin = await request({ action: "begin", slug, sizeBytes: bytes.length, sha256 });
  if (!("uploadId" in begin)) {
    throw new Error(t("skillLibrary.uploadFailed"));
  }
  const { uploadId, maxChunkBytes } = begin;
  let offset = begin.offset;
  while (offset < bytes.length) {
    const end = Math.min(offset + maxChunkBytes, bytes.length);
    const result = await request({
      action: "chunk",
      uploadId,
      offset,
      data: bytesToBase64(bytes.subarray(offset, end)),
    });
    if (!("offset" in result) || result.offset !== end) {
      throw new Error(t("skillLibrary.uploadFailed"));
    }
    offset = result.offset;
  }
  const receipt = await request({ action: "commit", uploadId });
  if (!("state" in receipt)) {
    throw new Error(t("skillLibrary.uploadFailed"));
  }
  return receipt;
}

/** Reads the chosen files, or the files of a chosen folder without the folder's own name. */
export async function readSkillBundle(
  files: readonly File[],
  assertAllowed: () => void,
): Promise<{ content: string; files: SkillLibraryFile[] }> {
  if (
    files.length > SKILL_LIBRARY_MAX_FILES ||
    files.some((file) => file.size > SKILL_LIBRARY_MAX_FILE_BYTES) ||
    files.reduce((sum, file) => sum + file.size, 0) > SKILL_LIBRARY_MAX_BUNDLE_BYTES
  ) {
    throw new Error(t("skillLibrary.bundleLimit"));
  }
  let content: string | undefined;
  const support: SkillLibraryFile[] = [];
  for (const file of files) {
    assertAllowed();
    const path = file.webkitRelativePath
      ? file.webkitRelativePath.split("/").slice(1).join("/")
      : file.name;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (path === SKILL_FILE) {
      content = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    } else {
      support.push({ path, content: bytesToBase64(bytes), encoding: "base64" });
    }
  }
  if (content === undefined) {
    throw new Error(t("skillLibrary.missingSkill"));
  }
  return { content, files: support };
}
