import { InjectionToken } from "@angular/core";
import type {
  CreateGhosttyTerminalOptions,
  GhosttyTerminalController,
} from "@openclaw/libterminal/browser";
import { registerTerminalEnglish } from "@ui/i18n/locales/en-terminal.ts";
import type { TerminalPanelTab } from "./panel-tabs";

registerTerminalEnglish();

export type TerminalController = GhosttyTerminalController;
export type TerminalEmulator = TerminalController["terminal"];
export type TerminalControllerOptions = CreateGhosttyTerminalOptions;

/** Answers the programs that ask for the colours of the terminal (OSC 10, 11 and 12). */
export type TerminalColorQueries = {
  observe(data: string): void;
  primeFromReplay(data: string): void;
};

export type TerminalColorQueryOptions = {
  getColors: () => { background: string; cursor: string; foreground: string };
  reply: (data: string) => void;
};

/** One tab of the panel, as the session controller of ui/src keeps it. */
export type TerminalSessionTab = TerminalPanelTab & {
  gatewaySessionId: string;
  controller: TerminalController;
  shell: string;
  host: HTMLDivElement;
  stagedInput?: { text: string; attachments: TerminalStagedAttachment[] };
};

export type TerminalStagedAttachment = { name: string; path: string };

/** The emulator behind the panel. A test provides its own. */
export type TerminalRenderer = {
  /** With `shouldFocusOnOpen`, opening takes the focus only when that returns true. */
  createTerminal(
    options: TerminalControllerOptions,
    shouldFocusOnOpen?: () => boolean,
  ): Promise<TerminalController>;
  createColorQueries(options: TerminalColorQueryOptions): Promise<TerminalColorQueries>;
};

/** Loads ghostty-web with the first terminal. */
const ghosttyRenderer: TerminalRenderer = {
  async createTerminal(options, shouldFocusOnOpen) {
    const { createIsolatedGhosttyTerminal } =
      await import("@ui/components/terminal/terminal-runtime.ts");
    return createIsolatedGhosttyTerminal(options, shouldFocusOnOpen);
  },
  async createColorQueries(options) {
    const { createTerminalDefaultColorQueryResponder } =
      await import("@openclaw/libterminal/browser");
    return createTerminalDefaultColorQueryResponder(options);
  },
};

export const TERMINAL_RENDERER = new InjectionToken<TerminalRenderer>("TerminalRenderer", {
  providedIn: "root",
  factory: () => ghosttyRenderer,
});

const renderers = new WeakMap<HTMLElement, TerminalRenderer>();

/** ui/src creates the terminals of a panel, and knows the panel only by its element. */
export function bindTerminalRenderer(element: HTMLElement, renderer: TerminalRenderer): void {
  renderers.set(element, renderer);
}

export function terminalRendererOf(element: HTMLElement): TerminalRenderer {
  return renderers.get(element) ?? ghosttyRenderer;
}
