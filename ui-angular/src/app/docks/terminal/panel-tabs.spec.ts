import { terminalPanelHostedTabs, terminalPanelTabIcon, type TerminalPanelTab } from "./panel-tabs";

const tab = (more: Partial<TerminalPanelTab> = {}): TerminalPanelTab => ({
  id: "tab-1",
  sequence: 1,
  shellName: "zsh",
  agentId: "main",
  cwd: "/work",
  status: "live",
  ...more,
});

it("draws the icon of its tabs from data, for the header of the chat panel too", () => {
  const icon = terminalPanelTabIcon();
  expect(icon).not.toBeInstanceOf(Element);
  expect(icon.attributes.viewBox).toBe("0 0 16 16");
  expect(icon.children).toHaveLength(1);
});

it.each([
  [{ status: "connecting" }, "Connecting to session…"],
  [{ status: "live" }, null],
  [{ status: "exited" }, "exited"],
  [{ status: "exited", exitReason: "detached" }, "detached"],
  [{ status: "exited", exitReason: "process_exit", exitCode: 17 }, "exited (17)"],
  [{ status: "exited", exitReason: "process_exit", exitSignal: 9 }, "exited (signal 9)"],
] as const)("says of a tab with %o: %s", (state, expected) => {
  expect(terminalPanelHostedTabs([tab(state)], true)[0]?.statusLabel).toBe(expected);
});

it("closes a running shell only with a connection, and one that ended at any time", () => {
  const tabs = [tab(), tab({ id: "tab-2", status: "exited", shellName: null, sequence: 2 })];
  expect(terminalPanelHostedTabs(tabs, false).map((entry) => entry.closeDisabled)).toEqual([
    true,
    false,
  ]);
  expect(terminalPanelHostedTabs(tabs, true).map((entry) => entry.label)).toEqual([
    "zsh",
    "shell 2",
  ]);
});
