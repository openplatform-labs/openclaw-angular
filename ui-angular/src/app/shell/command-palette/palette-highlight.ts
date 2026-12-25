import MarkdownIt, { type Token } from "markdown-it";
import { matchQuery } from "@ui/lib/text-match.ts";

/** A text with the part that the search found, or an element around such texts. */
export type PaletteTextPart =
  | { readonly tag: null; readonly text: string; readonly match: boolean }
  | {
      readonly tag: "strong" | "em" | "s" | "code";
      readonly parts: readonly PaletteTextPart[];
    };

const plain = (text: string, match = false): PaletteTextPart => ({ tag: null, text, match });

/** Marks the first place where the search is found. */
export function highlightMatch(text: string, query: string): readonly PaletteTextPart[] {
  const match = matchQuery(text, query);
  if (!match) {
    return text ? [plain(text)] : [];
  }
  const end = match.index + match[0].length;
  return [plain(text.slice(0, match.index)), plain(match[0], true), plain(text.slice(end))].filter(
    (part) => part.tag !== null || part.text !== "",
  );
}

const parser = new MarkdownIt({ html: false, linkify: false });
// Links are shown as text, and the search has to find what was written.
parser.normalizeLink = (url) => url;
parser.normalizeLinkText = (url) => url;

const TAGS = { strong_open: "strong", em_open: "em", s_open: "s" } as const;
const isFormatting = (type: string): type is keyof typeof TAGS => Object.hasOwn(TAGS, type);

/** A part of a message: its formatting without its links, but with a target that was found. */
export function highlightSnippet(text: string, query: string): readonly PaletteTextPart[] {
  const read = (
    tokens: IterableIterator<Token>,
  ): { parts: PaletteTextPart[]; matched: boolean } => {
    const parts: PaletteTextPart[] = [];
    let matched = false;
    const add = (content: string) => {
      parts.push(...highlightMatch(content, query));
      matched ||= matchQuery(content, query) !== null;
    };
    for (const token of tokens) {
      const { type, nesting } = token;
      if (nesting === -1) {
        break;
      }
      if (nesting === 1 || type === "image") {
        const image = type === "image";
        const content = read(image ? (token.children ?? []).values() : tokens);
        matched ||= content.matched;
        if (isFormatting(type)) {
          parts.push({ tag: TAGS[type], parts: content.parts });
          continue;
        }
        parts.push(...content.parts);
        const target =
          image || type === "link_open" ? String(token.attrGet(image ? "src" : "href") ?? "") : "";
        if (target && !content.matched && matchQuery(target, query)) {
          add(` (${target})`);
        }
      } else if (type === "code_inline") {
        parts.push({ tag: "code", parts: highlightMatch(token.content, query) });
        matched ||= matchQuery(token.content, query) !== null;
      } else if (type === "softbreak" || type === "hardbreak") {
        parts.push(plain(" "));
      } else {
        add(token.content);
      }
    }
    return { parts, matched };
  };
  return read((parser.parseInline(text, {})[0]?.children ?? []).values()).parts;
}
