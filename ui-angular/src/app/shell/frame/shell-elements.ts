import { SHELL_COMPONENT_TAGS, type ShellOwnedElements } from "@ui/app/app-shell-components.ts";
import type { ControlUiReadinessOutlet } from "@ui/app/control-ui-readiness.ts";
import type { ShellNavigationElements } from "@ui/app/navigation-surface.ts";

export type TerminalPanelElement = HTMLElement & { readonly available?: boolean };

/** The parts of the shell's template that ui/src measures, focuses and animates. */
export type ShellLayoutElements = ShellNavigationElements;

/** Elements that shell components register once they are rendered. */
export type ShellComponentElements = ShellOwnedElements & { terminalPanel?: TerminalPanelElement };

export type ShellElements = ShellLayoutElements &
  ShellComponentElements & { routeOutlet?: ControlUiReadinessOutlet };

export type ShellElementName = keyof ShellElements;

/** What the shell asks of the sidebar element, beside its inputs. */
export type ShellSidebarElement = HTMLElement & {
  /** Closes its menus. True when one was open. */
  dismissTransientMenus?(): boolean;
  /** The selected view in the rail, which gets focus when the navigation collapses. */
  activeNavigationViewElement?(): HTMLElement | undefined;
  readonly updateComplete?: Promise<unknown>;
};

/** ui/src finds a loaded component by the tag of its element. */
const REQUIRED_TAGS: Partial<Record<ShellElementName, string>> = {
  commandPalette: SHELL_COMPONENT_TAGS.palette,
  debugOverlay: SHELL_COMPONENT_TAGS.debug,
  keyboardShortcuts: SHELL_COMPONENT_TAGS.shortcuts,
  approvalOverlay: SHELL_COMPONENT_TAGS.approvals,
  terminalPanel: SHELL_COMPONENT_TAGS.terminal,
  browserPanel: SHELL_COMPONENT_TAGS.browser,
  desktopPanel: SHELL_COMPONENT_TAGS.desktop,
  linkReaderPanel: SHELL_COMPONENT_TAGS["link-reader"],
  assistantPanel: "openclaw-assistant-panel",
};

export function requireElementTag(name: ShellElementName, element: HTMLElement): void {
  const tag = REQUIRED_TAGS[name];
  if (tag && element.localName !== tag) {
    throw new Error(`The ${name} of the shell must be <${tag}>, not <${element.localName}>.`);
  }
}
