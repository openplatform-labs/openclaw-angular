import { expectDefined } from "@openclaw/normalization-core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { readDeletedSessionStartup } from "@ui/app/deleted-session-startup.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import type { BoardFace } from "@ui/lib/board/settings.ts";
import type { PaneSessionChangeOptions } from "@ui/pages/chat/chat-pane-shared.ts";
import type { RouteDraftComposerFocus } from "@ui/pages/chat/route-draft-focus-handoff.ts";
import type { ChatMessageCache } from "@ui/pages/chat/session-message-cache.ts";
import type { SessionChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import type { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";
import type { ChatSplitLayout, ChatSplitPane } from "@ui/pages/chat/split-layout-types.ts";
import { splitRatio } from "@ui/pages/chat/split-layout.ts";

/** Session keys by slot. A retained session keeps its slot, so its element is not moved. */
export type SessionSlots = readonly (string | undefined)[];
type RetainedSessions = ReadonlyMap<string, SessionSlots>;

/** What all panes of the page share. */
export type ChatPagePanes = {
  readonly context: ApplicationContext;
  /** The route's session. Undefined until the route has one. */
  readonly data: SessionChatRouteData | undefined;
  /** The route data whose draft a pane has taken over. */
  readonly consumedDraftData: SessionChatRouteData | null;
  readonly draftFocus: RouteDraftComposerFocus;
  readonly presented: boolean;
  /** One pane at a time: the others stay mounted and hidden. */
  readonly narrow: boolean;
  /** More than one pane. Panes have their own close and split actions then. */
  readonly splitMode: boolean;
  readonly mergedChrome: boolean;
  readonly onboarding: boolean;
  readonly navDrawerOpen: boolean;
  readonly gatewayStatus: GatewayStatusProps | null;
  readonly chatMessagesBySession: ChatMessageCache;
  readonly sessionSnapshotStore: SessionSnapshotStore;
  readonly onFocusPane: (paneId: string, intent?: "review-edit") => void;
  readonly onFaceChange: (paneId: string, sessionKey: string, face: BoardFace) => void;
  /** False when the page refuses, for example because the address changed meanwhile. */
  readonly onPaneSessionChange: (
    paneId: string,
    sourceSessionKey: string,
    sessionKey: string,
    options?: PaneSessionChangeOptions,
  ) => boolean;
  readonly onSessionDeleted: (
    paneId: string,
    sessionKey: string,
    replacementSessionKey: string,
    preserveDraft?: boolean,
  ) => void;
  readonly onOpenSplitView?: () => void;
  readonly onClosePane?: (paneId: string) => void;
  readonly onSplitDown?: (paneId: string) => void;
  readonly onSplitRight?: (paneId: string) => void;
};

export type ChatPagePane = ChatPagePanes & {
  readonly pane: ChatSplitPane;
  readonly active: boolean;
  readonly ownerKey: string;
  /** Counted from 1. */
  readonly position: { readonly column: number; readonly row: number };
  readonly sessionSlots: SessionSlots;
  /**
   * The saved session is "global" without an agent: the pane asks for a session. Its element needs
   * `data-unbound-pane-id` and `registerUnboundPane` (@ui/pages/chat/chat-pane-elements.ts).
   */
  readonly unbound: boolean;
  readonly weight: number;
};

export type ChatPageCell = {
  readonly options: ChatPagePane;
  /** Share of this pane in the space of it and the next one. Undefined for the last one. */
  readonly dividerRatio: number | undefined;
};

export type ChatPageColumn = {
  readonly id: string;
  readonly weight: number;
  readonly holdsActivePane: boolean;
  readonly dividerRatio: number | undefined;
  readonly cells: readonly ChatPageCell[];
};

export type ChatPageSnapshotOptions = {
  readonly pane: ChatPagePanes;
  readonly retainedSessions: RetainedSessions;
  readonly unboundPaneIds: ReadonlySet<string> | undefined;
  readonly onResizePanes: (columnId: string, paneIndex: number, ratio: number) => void;
  readonly onResizeColumns: (columnIndex: number, ratio: number) => void;
  /** Saves the new sizes. */
  readonly onResizeEnd: () => void;
};

export type ChatPageSnapshot = {
  readonly layout: ChatSplitLayout;
  readonly options: ChatPageSnapshotOptions;
  readonly columns: readonly ChatPageColumn[];
};

const paneOwnerKey = (columnId: string, paneId: string) => JSON.stringify([columnId, paneId]);

/** `data-mcp-app-owner-key` of a mounted pane. The apps of one that disappears shut down first. */
export const sessionOwnerKey = (ownerKey: string, sessionKey: string) =>
  JSON.stringify([ownerKey, sessionKey]);

export function chatPagePaneOwnerKeys(
  context: Pick<ApplicationContext, "placementStartup" | "sessions">,
  layout: ChatSplitLayout,
  retainedSessions: RetainedSessions,
): Set<string> {
  return new Set(
    layout.columns.flatMap((column) =>
      column.panes.flatMap((pane) =>
        (retainedSessions.get(pane.id) ?? []).flatMap((sessionKey) =>
          sessionKey !== undefined && !readDeletedSessionStartup(context, sessionKey)
            ? [sessionOwnerKey(paneOwnerKey(column.id, pane.id), sessionKey)]
            : [],
        ),
      ),
    ),
  );
}

export function createChatPageSnapshot(
  layout: ChatSplitLayout,
  options: ChatPageSnapshotOptions,
): ChatPageSnapshot {
  const columns = layout.columns.map((column, columnIndex) => ({
    id: column.id,
    weight: expectDefined(layout.columnWeights[columnIndex], "split column weight"),
    holdsActivePane: column.panes.some((pane) => pane.id === layout.activePaneId),
    dividerRatio:
      columnIndex < layout.columns.length - 1
        ? splitRatio(layout.columnWeights, columnIndex, "split column weight")
        : undefined,
    cells: column.panes.map((pane, paneIndex) => ({
      options: {
        ...options.pane,
        pane,
        active: options.pane.presented && pane.id === layout.activePaneId,
        ownerKey: paneOwnerKey(column.id, pane.id),
        position: { column: columnIndex + 1, row: paneIndex + 1 },
        sessionSlots: options.retainedSessions.get(pane.id) ?? [],
        unbound: options.unboundPaneIds?.has(pane.id) ?? false,
        weight: expectDefined(column.paneWeights[paneIndex], "split pane weight"),
      },
      dividerRatio:
        paneIndex < column.panes.length - 1
          ? splitRatio(column.paneWeights, paneIndex, "split pane weight")
          : undefined,
    })),
  }));
  return { layout, options, columns };
}
