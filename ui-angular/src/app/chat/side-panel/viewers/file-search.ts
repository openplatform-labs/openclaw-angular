import { foldSearchCase } from "@openclaw-src/shared/search-case.ts";
import { getSafeLocalStorage } from "@ui/local-storage.ts";

const FILE_WRAP_PREFERENCE_KEY = "openclaw.control.fileView.wrap.v1";

/** The phone reader remembers its wrap setting. The desktop decides for each file. */
export function loadFileWrapPreference(): boolean {
  try {
    return getSafeLocalStorage()?.getItem(FILE_WRAP_PREFERENCE_KEY) === "true";
  } catch {
    return false;
  }
}

export function saveFileWrapPreference(wrap: boolean): void {
  try {
    getSafeLocalStorage()?.setItem(FILE_WRAP_PREFERENCE_KEY, String(wrap));
  } catch {
    // The setting still applies to the open file.
  }
}

const foldText = (text: string) => foldSearchCase(text.toLocaleLowerCase()).normalize("NFC");

/** The 1-based lines that contain the query, without regard to case or composed accents. */
export function computeFileMatches(content: string, query: string): number[] {
  const wanted = foldText(query);
  if (!wanted) {
    return [];
  }
  return content
    .split(/\r\n?|\n/)
    .flatMap((line, index) => (foldText(line).includes(wanted) ? [index + 1] : []));
}
