import { visitTextDiff } from "@ui/lib/text-diff.ts";

/**
 * Splits the block with the facts of a skill from its text, as extractFrontmatterBlock() of
 * packages/markdown-core/src/frontmatter.ts does. That module cannot be imported: it also parses the
 * block and needs the package "yaml".
 */
function frontmatter(content: string): { block: string; body: string } | null {
  const text = content.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
  const opening = /^---[^\S\n]*\n/u.exec(text);
  const rest = opening ? text.slice(opening[0].length) : "";
  const closing = opening && /(?:^|\n)---[^\S\n]*(?:\n|(?![\s\S]))/u.exec(rest);
  return closing
    ? { block: rest.slice(0, closing.index), body: rest.slice(closing.index + closing[0].length) }
    : null;
}

/** The text of a skill without its facts. */
export function instructionsBody(content: string): string {
  return frontmatter(content)?.body ?? content;
}

/** Lines of a YAML text that go on below each other: a break is a space, an empty line a break. */
function fold(lines: readonly string[]): string {
  let text = "";
  let breaks = 0;
  for (const line of lines) {
    if (line === "") {
      breaks += 1;
      continue;
    }
    text += (text && (breaks > 0 ? "\n".repeat(breaks) : " ")) + line;
    breaks = 0;
  }
  return text;
}

/**
 * The description in the facts of a skill: a YAML text on one line, in quotes, or as a block. Other
 * kinds of value give nothing.
 */
export function instructionsDescription(content: string): string | undefined {
  const lines = frontmatter(content)?.block.split("\n") ?? [];
  const start = lines.findIndex((line) => /^(["']?)description\1:(?:\s|$)/u.test(line));
  if (start === -1) {
    return undefined;
  }
  const after = lines.slice(start + 1);
  const end = after.findIndex((line) => /^\S/u.test(line));
  const more = end === -1 ? after : after.slice(0, end);
  const first = lines[start]!.slice(lines[start]!.indexOf(":") + 1).trim();
  const block = /^([|>])[-+\d]*(?:\s+#.*)?$/u.exec(first);
  let text: string;
  if (block) {
    const indent = /^\s*/u.exec(more.find((line) => line.trim()) ?? "")![0].length;
    const inner = more.map((line) => line.slice(indent).trimEnd());
    text = block[1] === ">" ? fold(inner) : inner.join("\n");
  } else {
    text = fold([first, ...more.map((line) => line.trim())]);
    const quote = text[0];
    if (quote === '"' || quote === "'") {
      const quoted = quote === '"' ? /^"(?:[^"\\]|\\.)*"/su : /^'(?:[^']|'')*'/su;
      const value = quoted.exec(text)?.[0].slice(1, -1);
      text =
        value === undefined
          ? text
          : quote === "'"
            ? value.replaceAll("''", "'")
            : value.replace(/\\(["\\/nt])/gu, (_match, escape: string) =>
                escape === "n" ? "\n" : escape === "t" ? "\t" : escape,
              );
    } else {
      text = text.replace(/(?:^|\s)#.*$/su, "");
      if (/^(?:~|null|[[{&*!].*)$/su.test(text)) {
        return undefined;
      }
    }
  }
  return text.trim() || undefined;
}

export type DiffLine = { readonly kind: "same" | "add" | "remove"; readonly text: string };

const MAX_DIFF_CELLS = 2_000_000;

/** Null when the texts are too long to compare line by line. */
export function diffLines(before: string, after: string): DiffLine[] | null {
  const a = before.split("\n");
  const b = after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  if ((midA.length + 1) * (midB.length + 1) > MAX_DIFF_CELLS) {
    return null;
  }
  const lines: DiffLine[] = a.slice(0, start).map((text) => ({ kind: "same", text }));
  visitTextDiff(midA, midB, (kind, text) => {
    lines.push({ kind: kind === "ctx" ? "same" : kind === "del" ? "remove" : "add", text });
  });
  for (const text of a.slice(endA)) {
    lines.push({ kind: "same", text });
  }
  return lines;
}

/** How many lines are new and how many are gone. */
export function diffCounts(before: string, after: string): { add: number; remove: number } | null {
  const lines = diffLines(before, after);
  if (!lines) {
    return null;
  }
  const count = (kind: DiffLine["kind"]) => lines.filter((line) => line.kind === kind).length;
  return { add: count("add"), remove: count("remove") };
}
