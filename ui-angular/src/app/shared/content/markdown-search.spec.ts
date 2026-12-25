import { rememberRenderedMarkdownMathSource } from "@ui/components/markdown-math-element.ts";
import { markdownVisibleTexts } from "@ui/components/markdown-visible-text.ts";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { createSearchHighlightMatcher } from "@ui/pages/chat/components/chat-search-highlight-matcher.ts";
import { expect, it } from "vitest";

const source =
  "Find **the needle** here.\n\n```ts\nconst needle = 1;\n```\n\n| Name |\n| --- |\n| needle |";

function render(markdown: string) {
  const element = document.createElement("div");
  element.innerHTML = toSanitizedMarkdownHtml(markdown, {
    codeBlockInteraction: "interactive",
    tableInteractions: "enabled",
  });
  return element;
}

it("finds the same words in the source text and in the rendered markdown", () => {
  const { nodes } = createSearchHighlightMatcher(/needle/giu).matchBlock(render(source));
  const found = nodes.flatMap(({ node, matches, clip }) =>
    matches.map(({ from, to }) => ({
      text: node.textContent?.slice(from, to),
      clip: clip?.className,
    })),
  );
  expect(found).toEqual([
    { text: "needle", clip: undefined },
    { text: "needle", clip: "code-block-viewport" },
    { text: "needle", clip: "markdown-table__viewport" },
  ]);
  const texts = markdownVisibleTexts(undefined, source).texts.join("\n");
  expect(texts.match(/needle/gu)).toHaveLength(3);
  expect(texts).not.toContain("**");
});

it("does not match the labels of code and table buttons", () => {
  const { nodes } = createSearchHighlightMatcher(/copy|expand/giu).matchBlock(render(source));
  expect(nodes).toEqual([]);
});

it("matches the source of typeset math", () => {
  const element = render("Energy");
  const math = document.createElement("openclaw-markdown-math");
  math.innerHTML = "<span>E</span>";
  rememberRenderedMarkdownMathSource(math, { source: "E=mc^2", literal: "\\(E=mc^2\\)" });
  element.append(math);
  const { nodes } = createSearchHighlightMatcher(/mc\^2/gu).matchBlock(element);
  expect(nodes.map(({ node }) => node)).toEqual([math]);
});
