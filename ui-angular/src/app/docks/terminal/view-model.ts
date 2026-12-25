import type { IconData } from "@ui/components/icon-data-types.ts";
import type { TerminalSessionInfo } from "@ui/components/terminal/terminal-connection.ts";
import { registerTerminalEnglish } from "@ui/i18n/locales/en-terminal.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  terminalPanelHostedTabs,
  terminalPanelTabIcon,
  type TerminalHostedTab,
} from "./panel-tabs";
import type { TerminalUploadProgress } from "./panel-upload";
import type { TerminalPanelView } from "./terminal-panel";

registerEnglishCatalog(registerTerminalEnglish);

/** The ids that tie the tabs, the terminals and the list of sessions together. */
export function terminalPanelIds(uuid: string) {
  const prefix = `terminal-${uuid}`;
  return {
    viewport: `${prefix}-panel`,
    sessions: `${prefix}-session-picker-dialog`,
    tab: (tabId: string) => `${prefix}-tab-${tabId}`,
  };
}

export type TerminalPanelIds = ReturnType<typeof terminalPanelIds>;

export type TerminalStripTab = TerminalHostedTab & {
  domId: string;
  closeLabel: string;
  icon: IconData;
  /** A click on the tab that is active already moves the focus into its terminal. */
  onActivate: () => void;
};

export function terminalStripTabs(
  view: Pick<TerminalPanelView, "connected" | "onSelect" | "tabs">,
  ids: TerminalPanelIds,
): TerminalStripTab[] {
  return terminalPanelHostedTabs(view.tabs, view.connected).map((tab) => ({
    ...tab,
    domId: ids.tab(tab.id),
    closeLabel: `${t("terminal.closeSession")}: ${tab.label}`,
    icon: terminalPanelTabIcon(),
    onActivate: () => view.onSelect(tab.id),
  }));
}

export type TerminalUploadCard = {
  /** An alert with the actions, instead of a status with the progress. */
  failed: boolean;
  label: string;
  fileName: string;
  completed: number;
  total: number;
  error: string | null;
  canRetry: boolean;
  canInsert: boolean;
};

export function terminalUploadCard(
  progress: TerminalUploadProgress | null,
): TerminalUploadCard | null {
  if (!progress) {
    return null;
  }
  const failed = progress.state === "failed";
  return {
    failed,
    label: failed
      ? t("terminal.uploadFailed")
      : t("terminal.uploadProgress", {
          current: String(progress.current),
          total: String(progress.total),
        }),
    fileName: progress.fileName,
    completed: progress.completed,
    total: progress.total,
    error: progress.error,
    canRetry: failed && progress.retryable,
    canInsert: failed && progress.canInsert,
  };
}

type DockDestination = {
  dock: "bottom" | "right" | "main";
  label: string;
};

/** Where the dock can move to. At the bottom of a wide screen that is only the right side. */
export function terminalDockDestinations(
  view: Pick<TerminalPanelView, "dockLayout" | "embedded" | "fullscreen" | "mobile">,
): DockDestination[] {
  if (view.embedded || view.fullscreen) {
    return [];
  }
  const current = view.dockLayout.dock;
  const all: DockDestination[] = [
    { dock: "bottom", label: t("terminal.dockBottom") },
    { dock: "right", label: t("terminal.dockRight") },
    { dock: "main", label: t("terminal.dockMain") },
  ];
  return all.filter(
    ({ dock }) => dock !== current && (view.mobile || current !== "bottom" || dock === "right"),
  );
}

export type TerminalActionsView = {
  upload: boolean;
  uploadDisabled: boolean;
  sessions: boolean;
  destinations: readonly DockDestination[];
  dockDisabled: boolean;
  openWindow: boolean;
  hide: boolean;
  dockBottom: boolean;
};

/** The buttons beside the tabs of a dock or a window. An embedded panel has a rail instead. */
export function terminalActions(view: TerminalPanelView): TerminalActionsView {
  const docked = !view.embedded && !view.fullscreen;
  return {
    upload: !view.embedded && view.upload.uploadsEnabled(),
    uploadDisabled: uploadDisabled(view),
    sessions: docked && !view.picker.hidden(),
    destinations: terminalDockDestinations(view),
    dockDisabled: view.dockDisabled,
    openWindow: docked && (view.mobile || view.dockLayout.dock !== "bottom"),
    hide: docked,
    /** An embedded panel on a phone can only move to the bottom dock. */
    dockBottom: view.embedded && !view.fullscreen && view.mobile,
  };
}

function uploadDisabled(view: Pick<TerminalPanelView, "connected" | "upload">): boolean {
  return !view.connected || view.upload.hasPendingBatch() || !view.upload.hasActiveTab();
}

export type TerminalRailView = {
  name: string;
  cwd: string | null;
  dockBottom: boolean;
  dockDisabled: boolean;
  upload: boolean;
  uploadDisabled: boolean;
};

/** The bar above an embedded terminal. It gives way to the list of sessions. */
export function terminalRail(view: TerminalPanelView): TerminalRailView | null {
  if (!view.embedded || view.picker.open()) {
    return null;
  }
  return {
    name: view.activeTab?.shellName ?? t("terminal.title"),
    cwd: view.activeTab?.cwd ?? null,
    dockBottom: !view.mobile && !view.fullscreen,
    dockDisabled: view.dockDisabled,
    upload: view.mobile && view.upload.uploadsEnabled(),
    uploadDisabled: uploadDisabled(view),
  };
}

export function terminalNotices(view: TerminalPanelView) {
  return {
    /** Shown above the terminal while the connection is away. */
    inputPaused: view.connected ? null : t("terminal.inputPaused"),
    error: view.error && {
      text: view.error.text,
      retry: view.error.retry,
      retryDisabled: !view.connected,
    },
    connecting: view.connecting ? t("terminal.connecting") : null,
    empty:
      view.activeId || view.connecting || view.error
        ? null
        : {
            heading: t("chat.sidePanel.terminal"),
            description: t("chat.sidePanel.terminalEmpty"),
          },
  };
}

export function terminalViewport(view: TerminalPanelView, ids: TerminalPanelIds) {
  /** The list of sessions lies over the terminal, which nobody can reach then. */
  const covered = view.embedded && view.picker.open();
  return {
    id: ids.viewport,
    covered,
    /** The output of a shell that ended: a touch scrolls it. */
    replay: view.activeTab?.status === "exited",
    disabled: !view.connected,
    labelledBy: view.activeId && !view.hosted ? ids.tab(view.activeId) : null,
    label: view.hosted ? t("terminal.title") : null,
    acceptsFiles: view.upload.uploadsEnabled(),
  };
}

export type TerminalComposerView = {
  draft: string;
  attachments: readonly { name: string; removeLabel: string }[];
  attach: boolean;
  attachDisabled: boolean;
  sendDisabled: boolean;
};

/** The input field of an embedded panel, null while there is no running shell to send to. */
export function terminalComposer(view: TerminalPanelView): TerminalComposerView | null {
  if (!view.embedded || view.picker.open() || view.activeTab?.status !== "live") {
    return null;
  }
  return {
    draft: view.draft,
    attachments: view.attachments.map(({ name }) => ({
      name,
      removeLabel: `${t("common.remove")}: ${name}`,
    })),
    attach: !view.mobile && view.upload.uploadsEnabled(),
    attachDisabled: uploadDisabled(view),
    sendDisabled: !view.connected || (!view.draft.trim() && view.attachments.length === 0),
  };
}

export type TerminalSessionRow = {
  session: TerminalSessionInfo;
  name: string;
  agent: string;
  cwd: string;
  state: string;
  /** What the row does, or for a terminal that is open here its state. */
  title: string;
  current: boolean;
};

/** The list of the terminals that run on the Gateway. */
export type TerminalSessionListView = {
  open: boolean;
  loading: boolean;
  disabled: boolean;
  /** Beside an embedded terminal the list is a part of the page, which Escape leaves open. */
  closesOnEscape: boolean;
  dockBottom: boolean;
  dockDisabled: boolean;
  rows: readonly TerminalSessionRow[];
};

export function terminalSessionRows(
  sessions: readonly TerminalSessionInfo[],
  currentSessionIds: ReadonlySet<string>,
  agentLabel: (agentId: string) => string,
): TerminalSessionRow[] {
  const labels = distinctAgentLabels(
    sessions.map((session) => session.agentId),
    agentLabel,
  );
  return sessions.map((session) => {
    const current = currentSessionIds.has(session.sessionId);
    const agentOwned = session.owner?.startsWith("agent:");
    const presence = current
      ? t("terminal.currentSession")
      : session.attached
        ? t("terminal.sessionAttached")
        : t("terminal.detached");
    const state = agentOwned ? `${t("terminal.agentOwnedBadge")} · ${presence}` : presence;
    return {
      session,
      name: session.title ?? session.shell.split(/[\\/]/u).pop() ?? "",
      agent: labels.get(session.agentId) ?? session.agentId,
      cwd: session.cwd,
      state,
      title: current ? state : t("terminal.attachSession"),
      current,
    };
  });
}

/** Two agents with the same name get their ids behind it. */
function distinctAgentLabels(
  agentIds: readonly string[],
  agentLabel: (agentId: string) => string,
): Map<string, string> {
  const labels = new Map(agentIds.map((id) => [id, agentLabel(id)]));
  const uses = new Map<string, number>();
  for (const label of labels.values()) {
    uses.set(label, (uses.get(label) ?? 0) + 1);
  }
  return new Map(
    [...labels].map(([id, label]) => [
      id,
      (uses.get(label) ?? 0) > 1 && id !== label ? `${label} (${id})` : label,
    ]),
  );
}
