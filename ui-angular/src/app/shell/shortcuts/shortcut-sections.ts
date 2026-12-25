import type { ChatSendShortcut } from "@ui/app/settings.ts";
import { isMobileBrowserPlatform } from "@ui/lib/browser-platform.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS as COMBOS,
  resolveNewSessionShortcut,
  type KeyboardShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";

/** One row: the name is `shortcutsOverlay.labels.<id>`. */
export type ShortcutEntry = {
  readonly id: string;
  readonly combos: readonly KeyboardShortcutCombo[];
};
/** One group: the name is `shortcutsOverlay.sections.<id>`. */
export type ShortcutSection = { readonly id: string; readonly entries: readonly ShortcutEntry[] };

const entry = (id: string, ...combos: readonly KeyboardShortcutCombo[]): ShortcutEntry => ({
  id,
  combos,
});

const SECTIONS: readonly ShortcutSection[] = [
  {
    id: "general",
    entries: [
      entry("commandPalette", COMBOS.commandPalette),
      entry("newSession", COMBOS.newSession),
      entry("paletteStartSession", COMBOS.modifiedEnter),
      entry("keyboardShortcuts", COMBOS.keyboardShortcuts),
      entry("toggleSidebar", COMBOS.toggleSidebar),
      entry("debugOverlay", COMBOS.debugOverlay),
      entry("appearanceSettings", COMBOS.appearanceSettings),
      entry("startNewSession", COMBOS.sendMessage),
      entry("startNewSessionBackground", COMBOS.modifiedEnter),
      entry("closeDialog", COMBOS.escape),
    ],
  },
  {
    id: "chat",
    entries: [
      entry("archiveSession", COMBOS.archiveSession),
      entry("sendMessage", COMBOS.sendMessage),
      entry("newline", COMBOS.newline),
      entry("steerImmediately", COMBOS.modifiedEnter),
      entry("historyRecall", COMBOS.historyPrevious, COMBOS.historyNext),
      entry("transcriptSearch", COMBOS.transcriptSearch),
      entry("clearReply", COMBOS.escape),
      entry("stopResponse", COMBOS.escape),
      entry("cancelDictation", COMBOS.escape),
      entry("saveQueuedMessage", COMBOS.modifiedEnter),
    ],
  },
  {
    id: "panels",
    entries: [
      entry("terminalPanel", COMBOS.terminalPanel),
      entry("homePanel", COMBOS.homePanel),
      entry("workspaceFiles", COMBOS.workspaceFiles),
      entry("sideChat", COMBOS.sideChat),
      entry("browserPanel", COMBOS.browserPanel),
      entry("desktopPanel", COMBOS.desktopPanel),
      entry("discussionPanel", COMBOS.discussionPanel),
      entry("dashboardPanel", COMBOS.dashboardPanel),
      entry("reviewPanel", COMBOS.reviewPanel),
    ],
  },
  {
    id: "sidebar",
    entries: [
      entry("toggleSessionSelect", COMBOS.toggleSessionSelect),
      entry("extendSessionSelect", COMBOS.extendSessionSelect),
    ],
  },
  {
    id: "imageViewer",
    entries: [
      entry("zoomIn", COMBOS.zoomIn),
      entry("zoomOut", COMBOS.zoomOut),
      entry("zoomReset", COMBOS.zoomReset),
      entry("panImageHorizontal", COMBOS.imagePanLeft, COMBOS.imagePanRight),
      entry("panImageVertical", COMBOS.imagePanUp, COMBOS.imagePanDown),
    ],
  },
  {
    id: "approvals",
    entries: [
      entry("approveOnce", COMBOS.modifiedEnter),
      entry("approveAlways", COMBOS.approveAlways),
      entry("denyApproval", COMBOS.denyApproval),
    ],
  },
];

/** On a phone Return writes a new line, and nothing is sent with keys. */
const NOT_ON_MOBILE: ReadonlySet<string> = new Set([
  "sendMessage",
  "startNewSession",
  "paletteStartSession",
  "startNewSessionBackground",
  "steerImmediately",
  "saveQueuedMessage",
]);

const WITH_MODIFIER = new Map<string, KeyboardShortcutCombo>([
  ["sendMessage", COMBOS.modifiedEnter],
  ["startNewSession", COMBOS.modifiedEnter],
  ["startNewSessionBackground", COMBOS.approveAlways],
]);

/** The shortcuts as they are on this platform, with the person's choice of how to send. */
export function resolveShortcutSections(sendShortcut: ChatSendShortcut): ShortcutSection[] {
  const mobile = isMobileBrowserPlatform();
  const combo = (id: string): KeyboardShortcutCombo | undefined => {
    if (id === "newSession") {
      return resolveNewSessionShortcut();
    }
    if (mobile) {
      return id === "newline" ? COMBOS.sendMessage : undefined;
    }
    return sendShortcut === "modifier-enter" ? WITH_MODIFIER.get(id) : undefined;
  };
  return SECTIONS.map(({ id, entries }) => ({
    id,
    entries: entries
      .filter((candidate) => !mobile || !NOT_ON_MOBILE.has(candidate.id))
      .map((candidate) => {
        const other = combo(candidate.id);
        return other ? entry(candidate.id, other) : candidate;
      }),
  }));
}
