import { expect, it } from "vitest";
import { limitEmoji } from "./limit-emoji";

it.each([
  ["", ""],
  ["🦞", "🦞"],
  ["🦞🦞🦞🦞🦞", "🦞🦞🦞🦞"],
  // One symbol made of several characters is never cut.
  ["👨‍👩‍👧‍👦👍", "👨‍👩‍👧‍👦"],
  ["👍👨‍👩‍👧‍👦", "👍"],
])("limits %j to %j", (value, limited) => {
  expect(limitEmoji(value)).toBe(limited);
});
