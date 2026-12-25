import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { messageRecoveryKey } from "@ui/pages/chat/chat-message-recovery.ts";
import { describe, expect, it, vi } from "vitest";
import { compileTranscriptSearch } from "./chat-transcript-query";

const message = (role: string, content: unknown, extra: object = {}) => ({
  role,
  content,
  timestamp: 1,
  ...extra,
});
const finds = (query: string, content: string) =>
  compileTranscriptSearch(query).matches!(message("assistant", content));

// chat-thread-search.test.ts of ui/src runs in transcript-source.spec.ts.
describe("transcript search", () => {
  it("has no matcher for a blank query", () => {
    expect(compileTranscriptSearch("   ")).toEqual({ query: "   " });
  });

  it.each([
    ["≤", "\\(a \\le b\\)", true],
    ["≤", "\\[x \\leq y\\]", true],
    ["≤", "\\(a \\leqslant b\\)", false],
    ["→", "\\(a \\rightarrow b\\)", true],
    ["α", "\\(\\alpha + 1\\)", true],
    ["α", "\\(\\alphabet\\)", false],
    ["⟹", "\\(P \\implies Q\\)", true],
    ["≠", "\\(a \\neq b\\)", true],
    ["≠", "\\(a \\ne b\\)", true],
  ])("finds the symbol %s that KaTeX draws for %s: %s", (symbol, source, found) => {
    expect(finds(symbol, source)).toBe(found);
  });

  it("finds a text label inside an equation, but not one it draws without the space", () => {
    expect(finds("25 ms", "\\(\\frac{25\\text{ ms}}{2}\\)")).toBe(true);
    expect(finds("25 ms", "\\(25 \\text{ms}\\)")).toBe(false);
  });

  it("highlights in the rendered reply what it found in the source", () => {
    const { matches, highlightMatcher } = compileTranscriptSearch("ready for review");
    const markdown = "It is **Ready** for _review_.\n\n```\nready for review\n```";
    expect(matches!(message("assistant", markdown))).toBe(true);
    const element = document.createElement("div");
    element.innerHTML = toSanitizedMarkdownHtml(markdown);
    const { nodes } = highlightMatcher!.matchBlock(element);
    const marked = nodes.flatMap(({ node, matches: found }) =>
      found.map(({ from, to }) => node.textContent?.slice(from, to)),
    );
    expect(marked).toEqual(["Ready", " for ", "review", "ready for review"]);
  });

  it("searches the recovered text of a shortened message of the same agent", () => {
    const capped = message("assistant", "Preview", { __openclaw: { id: "full", truncated: true } });
    const recovery = {
      revision: 1,
      messages: new Map([
        [
          messageRecoveryKey("main", "full"),
          { status: "loaded" as const, markdown: "The **whole** reply", revision: 1 },
        ],
      ]),
      agentId: "main",
    };
    const { matches } = compileTranscriptSearch("whole reply");
    expect(matches!(capped)).toBe(false);
    expect(matches!(capped, recovery)).toBe(true);
    expect(matches!(capped, { ...recovery, agentId: "other" })).toBe(false);
  });

  it("checks live replies through the caller's stream preparation", () => {
    const { matchesStreams } = compileTranscriptSearch("hello world");
    const stream = {
      kind: "stream" as const,
      key: "live",
      text: "**hello** world",
      startedAt: 1,
      isStreaming: true,
    };
    const prepare = vi.fn((part: { text: string }) => ({
      message: message("assistant", part.text),
    }));
    expect(matchesStreams!([stream], prepare)).toBe(true);
    expect(matchesStreams!([], prepare)).toBe(false);
    expect(prepare).toHaveBeenCalledOnce();
  });
});
