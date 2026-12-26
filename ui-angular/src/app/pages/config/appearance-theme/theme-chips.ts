import type { BuiltinThemeId } from "@openclaw/gateway-protocol/theme-ids";
import type { CatalogTheme } from "@ui/app/theme-catalog.ts";

type Chip = { readonly bg: string; readonly accent: string; readonly accent2: string };

/**
 * The colours of the built-in themes: light, then dark. Claw has the Carbon colours that
 * styles/_bridge.scss gives it here, the others those of ui/src/styles/config.css.
 */
export const BUILTIN_THEME_CHIPS: Record<BuiltinThemeId, readonly [light: Chip, dark: Chip]> = {
  claw: [
    { bg: "#f4f4f4", accent: "#0043ce", accent2: "#005d5d" },
    { bg: "#161616", accent: "#78a9ff", accent2: "#9ef0f0" },
  ],
  knot: [
    { bg: "#f0f0f3", accent: "#c41e30", accent2: "#5a626e" },
    { bg: "#0c0c0c", accent: "#e5243b", accent2: "#b8bdc4" },
  ],
  dash: [
    { bg: "#e8e2dc", accent: "#8a512c", accent2: "#7d6027" },
    { bg: "#1e1613", accent: "#cf8b4d", accent2: "#dcb878" },
  ],
  absolutely: [
    { bg: "#f3f2f1", accent: "#cc7d5d", accent2: "#8a6a44" },
    { bg: "#1f1f1e", accent: "#d97757", accent2: "#b8926a" },
  ],
  tide: [
    { bg: "#edeff1", accent: "#1f6f8f", accent2: "#3d6d88" },
    { bg: "#14191f", accent: "#5ab6d8", accent2: "#7f9bb5" },
  ],
  beacon: [
    { bg: "#f3f3f3", accent: "#6e4a00", accent2: "#09428d" },
    { bg: "#050505", accent: "#ffc233", accent2: "#8ecdff" },
  ],
  phosphor: [
    { bg: "#edf0ed", accent: "#10693a", accent2: "#2f6b47" },
    { bg: "#0e130e", accent: "#4ade80", accent2: "#8fd6a5" },
  ],
  crt: [
    { bg: "#f0f0f0", accent: "#1f1f1f", accent2: "#7a5d10" },
    { bg: "#0d0e0d", accent: "#e8e8e8", accent2: "#ffcf5c" },
  ],
  manuscript: [
    { bg: "#edece6", accent: "#31549b", accent2: "#7d6118" },
    { bg: "#25221b", accent: "#8fa8e0", accent2: "#cfa85e" },
  ],
  rose: [
    { bg: "#edeae7", accent: "#9c4f66", accent2: "#286983" },
    { bg: "#1d1b28", accent: "#ebbcba", accent2: "#f6c177" },
  ],
  miami: [
    { bg: "#f2eef1", accent: "#b0246f", accent2: "#0f6f7d" },
    { bg: "#181322", accent: "#f472b6", accent2: "#5fd7e8" },
  ],
};

const pair = (light: string, dark: string) => `light-dark(${light}, ${dark})`;
const own = (id: string): id is BuiltinThemeId => Object.hasOwn(BUILTIN_THEME_CHIPS, id);

/** The variables that a picture of a theme is drawn with. */
export function themeChipStyle(
  id: string,
  palette?: CatalogTheme["palette"],
): Record<string, string> {
  if (palette) {
    const { light, dark } = palette;
    return {
      "--theme-chip-bg": pair(light.bg, dark.bg),
      "--theme-chip-ink": pair(light.text, dark.text),
      "--theme-chip-accent": pair(light.accent, dark.accent),
      "--theme-chip-accent-2": pair(light["accent-2"], dark["accent-2"]),
    };
  }
  if (own(id)) {
    const [light, dark] = BUILTIN_THEME_CHIPS[id];
    return {
      "--theme-chip-bg": pair(light.bg, dark.bg),
      "--theme-chip-accent": pair(light.accent, dark.accent),
      "--theme-chip-accent-2": pair(light.accent2, dark.accent2),
    };
  }
  // The palette of a theme from a plugin is not here yet.
  return id.includes("/")
    ? {
        "--theme-chip-bg": "var(--bg-hover)",
        "--theme-chip-accent": "var(--muted)",
        "--theme-chip-accent-2": "var(--muted)",
      }
    : {
        "--theme-chip-bg": "var(--bg)",
        "--theme-chip-accent": "var(--accent)",
        "--theme-chip-accent-2": "var(--accent-2)",
      };
}
