import type {
  CommandPaletteElement as Contract,
  CommandPaletteInputHandoff,
  CommandPaletteOpenInput,
} from "@ui/components/command-palette-contract.ts";

export const COMMAND_PALETTE_TAG = "openclaw-command-palette";

type OpenInput = CommandPaletteOpenInput | CommandPaletteInputHandoff;

export type CommandPaletteController = {
  readonly custodianAvailable: boolean;
  readonly desktopAvailable: boolean;
  readonly isOpen: boolean;
  openPalette(input?: OpenInput): void;
  togglePalette(): void;
};

/** The element behind CommandPalette: ui/src finds it by its tag, and opens it. */
export class CommandPaletteElement extends HTMLElement implements Contract {
  controller: CommandPaletteController | undefined;

  get custodianAvailable(): boolean {
    return this.controller?.custodianAvailable ?? false;
  }

  get desktopAvailable(): boolean {
    return this.controller?.desktopAvailable ?? false;
  }

  get isOpen(): boolean {
    return this.controller?.isOpen ?? false;
  }

  readonly openPalette = (input?: OpenInput): void => this.controller?.openPalette(input);

  readonly togglePalette = (): void => this.controller?.togglePalette();
}

if (!customElements.get(COMMAND_PALETTE_TAG)) {
  customElements.define(COMMAND_PALETTE_TAG, CommandPaletteElement);
}
