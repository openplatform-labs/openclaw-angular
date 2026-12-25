import type { CommandPaletteState } from "@ui/components/command-palette-state.ts";

/** What the palette shows, and what its view calls. */
export type PaletteProps = ReturnType<CommandPaletteState["readProps"]>;
