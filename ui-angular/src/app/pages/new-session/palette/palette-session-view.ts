import type { PaletteSessionDraft } from "@ui/pages/new-session/palette-session-draft.ts";
import type { resolvePaletteSessionSettings } from "@ui/pages/new-session/palette-session-settings.ts";

/** What `PaletteSessionDraft.settingsView()` returns: a new object after each change. */
export type PaletteSessionView = NonNullable<ReturnType<PaletteSessionDraft["settingsView"]>>;

export type PalettePlaceGroup = ReturnType<typeof resolvePaletteSessionSettings>["groups"][number];
export type PalettePlace = {
  readonly machine: PalettePlaceGroup["machine"];
  /** Empty for the folder of the agent, or for a new workspace. */
  readonly projectId: string;
};
