import type { ThemeCritterId } from "@openclaw/gateway-protocol/theme";

/** Size and direction of a theme's visitor, for the lobster styles. */
export function themeCritterStyle(kind: ThemeCritterId, direction: 1 | -1): string {
  return kind === "penguin"
    ? `--lob-scale:2;--lob-w:0.85;--lob-h:1.1;--lob-face:${direction}`
    : "--lob-scale:1.6;--lob-w:1;--lob-h:0.72;--lob-face:1";
}
