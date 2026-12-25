import { BUILTIN_THEME_IDS } from "@openclaw/gateway-protocol/theme-ids";
import { BUILTIN_THEME_CHIPS, themeChipStyle } from "./theme-chips";

it("has a pair of colours for each built-in theme", () => {
  expect(Object.keys(BUILTIN_THEME_CHIPS)).toEqual([...BUILTIN_THEME_IDS]);
  expect(themeChipStyle("claw")).toEqual({
    "--theme-chip-bg": "light-dark(#f4f4f4, #111318)",
    "--theme-chip-accent": "light-dark(#bd4531, #ff5c5c)",
    "--theme-chip-accent-2": "light-dark(#0d9488, #14b8a6)",
  });
});

it("stays neutral until the palette of a plugin is there", () => {
  expect(themeChipStyle("space-pack/xenovessel")["--theme-chip-accent"]).toBe("var(--muted)");
  expect(themeChipStyle("custom")["--theme-chip-accent"]).toBe("var(--accent)");
});
