import type { BoardTab, BoardWidget } from "@ui/lib/board/types.ts";

export function orderedBoardTabs(tabs: readonly BoardTab[]): BoardTab[] {
  return tabs.toSorted(
    (left, right) => left.position - right.position || left.tabId.localeCompare(right.tabId),
  );
}

/** The tab with this id, or the first one when it is gone. */
export function resolveBoardTab(tabs: readonly BoardTab[], tabId: string): BoardTab | undefined {
  return tabs.find((tab) => tab.tabId === tabId) ?? tabs[0];
}

export function orderedWidgets(widgets: readonly BoardWidget[], tabId: string): BoardWidget[] {
  return widgets
    .filter((widget) => widget.tabId === tabId)
    .toSorted(
      (left, right) => left.position - right.position || left.name.localeCompare(right.name),
    );
}
