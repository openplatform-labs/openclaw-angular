import { createApplicationTheme } from "@ui/app/bootstrap-theme.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import type { ThemeMode, ThemeName } from "@ui/app/theme.ts";

const settings = loadSettings();

// The gallery uses the application's own theme store. Built-in themes need no gateway.
const gateway = {
  connection: { gatewayUrl: settings.gatewayUrl },
  snapshot: { phase: "stopped", selfUser: undefined },
  subscribe: () => () => undefined,
} as unknown as ApplicationContext["gateway"];

export const galleryTheme = createApplicationTheme(settings, gateway);

export const themeNames = [
  "claw",
  "knot",
  "dash",
  "absolutely",
  "tide",
  "beacon",
  "phosphor",
  "crt",
  "manuscript",
  "rose",
  "miami",
] as const satisfies readonly ThemeName[];

export const themeModes = ["system", "light", "dark"] as const satisfies readonly ThemeMode[];

export function setGalleryTheme(patch: { theme?: ThemeName; themeMode?: ThemeMode }): void {
  patchSettings(patch);
}
