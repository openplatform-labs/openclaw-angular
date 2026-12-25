import type { IconData } from "@ui/components/icon-data-types.ts";
import type { PanelHostedTab } from "@ui/components/panel-hosted-tabs.ts";
import { registerTerminalEnglish } from "@ui/i18n/locales/en-terminal.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerTerminalEnglish);

/** The tabs of ui/src/components/terminal/terminal-panel-tabs.tsx. */
export type TerminalPanelTab = {
  id: string;
  sequence: number;
  shellName: string | null;
  agentId: string | null;
  cwd: string | null;
  status: "connecting" | "live" | "exited";
  exitReason?: string;
  exitCode?: number | null;
  exitSignal?: number | null;
  agentOwned?: boolean;
};

/** The header of the chat panel draws the tabs too, so it is data and not an element. */
const TAB_ICON: IconData = {
  attributes: {
    viewBox: "0 0 16 16",
    width: 13,
    height: 13,
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 1.4,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  },
  children: [["path", { d: "M3 4l3 3-3 3M8 11h5" }]],
};

export function terminalPanelTabIcon(): IconData {
  return TAB_ICON;
}

function terminalTabStatusLabel(tab: TerminalPanelTab): string | null {
  if (tab.status === "connecting") {
    return t("terminal.connecting");
  }
  if (tab.status !== "exited") {
    return null;
  }
  if (tab.exitReason === "detached") {
    return t("terminal.detached");
  }
  if (typeof tab.exitSignal === "number" && tab.exitSignal > 0) {
    return t("terminal.exitedSignal", { signal: String(tab.exitSignal) });
  }
  return tab.exitReason === "process_exit" && typeof tab.exitCode === "number"
    ? t("terminal.exitedCode", { code: String(tab.exitCode) })
    : t("terminal.exited");
}

export type TerminalHostedTab = Pick<PanelHostedTab, "id" | "label"> & {
  title: string | null;
  statusLabel: string | null;
  badge: string | null;
  className: string;
  closeDisabled: boolean;
};

export function terminalPanelHostedTabs(
  tabs: readonly TerminalPanelTab[],
  connected: boolean,
): TerminalHostedTab[] {
  return tabs.map((tab) => ({
    id: tab.id,
    label: tab.shellName ?? t("terminal.tabLabel", { n: String(tab.sequence) }),
    title:
      tab.agentId === null || tab.cwd === null
        ? null
        : t("terminal.tabHint", { agent: tab.agentId, cwd: tab.cwd }),
    statusLabel: terminalTabStatusLabel(tab),
    badge: tab.agentOwned ? t("terminal.agentOwnedBadge") : null,
    className: `is-${tab.status}`,
    closeDisabled: !connected && tab.status !== "exited",
  }));
}
