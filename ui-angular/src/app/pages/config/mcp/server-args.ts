/**
 * The arguments after someone edited them as lines of text. An argument that spans several lines,
 * has spaces around it or is empty stays as it was saved while its own lines are untouched. Changed
 * lines become one argument each.
 */
export function editArgs(saved: readonly unknown[], text: string): unknown[] {
  const spans = saved.map((arg) => String(arg).split("\n").length);
  const before = saved.join("\n").split("\n");
  const after = text.split("\n");
  const shorter = Math.min(before.length, after.length);
  let head = 0;
  while (head < shorter && before[head] === after[head]) {
    head += 1;
  }
  let tail = 0;
  while (tail < shorter - head && before.at(-1 - tail) === after.at(-1 - tail)) {
    tail += 1;
  }
  const first = wholeArgs(spans, head);
  const last = wholeArgs(spans.slice(first.args).toReversed(), tail);
  const changed = after
    .slice(first.lines, after.length - last.lines)
    .map((line) => line.trim())
    .filter(Boolean);
  return [...saved.slice(0, first.args), ...changed, ...saved.slice(saved.length - last.args)];
}

/** How many arguments fit completely into this many lines. */
function wholeArgs(spans: readonly number[], limit: number): { args: number; lines: number } {
  let args = 0;
  let lines = 0;
  for (const span of spans) {
    if (lines + span > limit) break;
    lines += span;
    args += 1;
  }
  return { args, lines };
}
