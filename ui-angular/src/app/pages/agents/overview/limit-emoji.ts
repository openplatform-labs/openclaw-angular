const LIMIT = 8;

/** The whole symbols that fit into the emoji of an agent. A single longer one is kept. */
export function limitEmoji(value: string): string {
  let result = "";
  const symbols = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  for (const { segment } of symbols.segment(value)) {
    if (result && result.length + segment.length > LIMIT) {
      break;
    }
    if (!result && segment.length > LIMIT) {
      return segment;
    }
    result += segment;
  }
  return result;
}
