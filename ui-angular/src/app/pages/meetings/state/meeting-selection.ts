import { TRANSCRIPT_QUERY_LIMIT } from "@ui/pages/meetings/route-state.ts";

export type ReaderTab = "text" | "summary";

/** The meeting that is open, and what is searched in its transcript. */
export function meetingSelection(search: string): { selector: string; find: string } {
  const query = new URLSearchParams(search);
  return {
    selector: query.get("selector") ?? "",
    find: (query.get("find") ?? "").slice(0, TRANSCRIPT_QUERY_LIMIT),
  };
}

export function readerTab(search: string): ReaderTab {
  const tab = new URLSearchParams(search).get("tab");
  if (tab !== null) return tab === "transcript" ? "text" : "summary";
  return meetingSelection(search).find ? "text" : "summary";
}
