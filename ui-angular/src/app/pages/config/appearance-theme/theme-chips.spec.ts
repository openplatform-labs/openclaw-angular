import { BUILTIN_THEME_IDS } from "@openclaw/gateway-protocol/theme-ids";
import { BUILTIN_THEME_CHIPS, themeChipStyle } from "./theme-chips";

it("has a pair of colours for each built-in theme", () => {
  expect(Object.keys(BUILTIN_THEME_CHIPS)).toEqual([...BUILTIN_THEME_IDS]);
  expect(themeChipStyle("claw")).toEqual({
    "--theme-chip-bg": "light-dark(#f4f4f4, #161616)",
    "--theme-chip-accent": "light-dark(#0043ce, #78a9ff)",
    "--theme-chip-accent-2": "light-dark(#005d5d, #9ef0f0)",
  });
});

it("stays neutral until the palette of a plugin is there", () => {
  expect(themeChipStyle("space-pack/xenovessel")["--theme-chip-accent"]).toBe("var(--muted)");
  expect(themeChipStyle("custom")["--theme-chip-accent"]).toBe("var(--accent)");
});
