/**
 * Substitute for ui/src/pages/chat/chat-transcript-query.ts. Only the import of the KaTeX symbol
 * table differs, because the source uses Vite's import.meta.glob. Keep the rest identical to the
 * source.
 */
import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import { escapeRegExp } from "@openclaw-src/shared/regexp.ts";
import { messageSubagentCompletions } from "@openclaw-src/shared/subagent-completion.ts";
import { markdownVisibleTexts } from "@ui/components/markdown-visible-text.ts";
import { prepareChatMessageRender } from "@ui/lib/chat/message-display.ts";
import { extractTextCached } from "@ui/lib/chat/message-extract.ts";
import { normalizeMessage, normalizeRoleForGrouping } from "@ui/lib/chat/message-normalizer.ts";
import { stripThinkingTags } from "@ui/lib/strip-thinking-tags.ts";
import { phraseQueryPattern } from "@ui/lib/text-match.ts";
import {
  messageRecoveryKey,
  resolveFullMessageRecovery,
} from "@ui/pages/chat/chat-message-recovery.ts";
import { subagentCompletionText } from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { TranscriptSearchQuery } from "@ui/pages/chat/chat-transcript-query.ts";
import { createSearchHighlightMatcher } from "@ui/pages/chat/components/chat-search-highlight-matcher.ts";
import katexSymbols from "katex/src/symbols.ts";

export type { TranscriptSearchQuery };

const mathSymbols: [string, { replace: string | null | undefined }][] = [
  ...Object.entries(katexSymbols.math),
  ["\\implies", { replace: "⟹" }],
  ["\\neq", { replace: "≠" }],
  ["\\ne", { replace: "≠" }],
];

export function compileTranscriptSearch(
  query: string,
  readSessionTitle?: (sessionKey: string, href: string) => string | undefined,
): TranscriptSearchQuery {
  const normalizedQuery = normalizeLowercaseStringOrEmpty(query).normalize("NFC");
  const literal = normalizedQuery && phraseQueryPattern(query);
  if (!literal) {
    return { query };
  }
  const phrase = new RegExp(
    literal.source.replace(/\P{ASCII}/gu, (symbol) => {
      const commands = mathSymbols
        .filter(([name, info]) => name.startsWith("\\") && info.replace === symbol)
        .map(([name]) => escapeRegExp(name).replace(/[A-Za-z@]$/u, "$&(?![A-Za-z@])"));
      return commands.length ? `(?:${symbol}|(?-i:${commands.join("|")}))` : symbol;
    }),
    literal.flags,
  );
  const phraseMatches = (text: string) => text.search(phrase) >= 0;
  const titleContext = /\P{ASCII}/u.test(normalizedQuery)
    ? Infinity
    : normalizedQuery.replace(/\s+/gu, " ").length - 1;
  const visibleMatches = ({
    texts,
    readSessionProjections,
  }: ReturnType<typeof markdownVisibleTexts>) => {
    if (texts.some(phraseMatches)) {
      return true;
    }
    if (!readSessionTitle || !readSessionProjections) {
      return false;
    }
    for (const { text, start, end } of readSessionProjections(readSessionTitle)) {
      if (phraseMatches(text.slice(Math.max(0, start - titleContext), end + titleContext))) {
        return true;
      }
    }
    return false;
  };
  const sourceMatches = (markdown: string | null) =>
    normalizeLowercaseStringOrEmpty(markdown).normalize("NFC").includes(normalizedQuery);
  const matches: NonNullable<TranscriptSearchQuery["matches"]> = (
    message,
    recovery,
    skillCommands,
  ) => {
    const completions = messageSubagentCompletions(message);
    if (
      completions.length &&
      (sourceMatches(completions.map((entry) => entry.label ?? "").join("\n")) ||
        sourceMatches(subagentCompletionText(completions)))
    ) {
      return true;
    }
    const role = recovery ? normalizeRoleForGrouping(normalizeMessage(message).role) : "";
    const expansion = recovery
      ? resolveFullMessageRecovery(message, role, {
          displayFacts: recovery.displayFacts,
          canFetchFullMessage: recovery.canFetchFullMessage ?? true,
          getAssistantMessageExpansion: (id) =>
            recovery.messages.get(messageRecoveryKey(recovery.agentId, id)),
        })?.state
      : undefined;
    if (expansion?.status === "loaded") {
      const markdown =
        role === "assistant" ? stripThinkingTags(expansion.markdown) : expansion.markdown;
      return (
        sourceMatches(markdown) ||
        visibleMatches(
          markdownVisibleTexts(expansion, markdown, {
            mode: "document",
            prepared: expansion.message ? prepareChatMessageRender(expansion.message) : undefined,
            assistant: role === "assistant",
            userSkillCommands: role === "user" ? skillCommands : undefined,
          }),
        )
      );
    }
    if (sourceMatches(extractTextCached(message))) {
      return true;
    }
    const prepared = prepareChatMessageRender(message);
    return visibleMatches(
      markdownVisibleTexts(message, prepared.displayMarkdown, {
        prepared,
        assistant: prepared.normalizedMessage.role === "assistant",
        userSkillCommands: prepared.normalizedMessage.role === "user" ? skillCommands : undefined,
      }),
    );
  };
  return {
    query,
    highlightMatcher: createSearchHighlightMatcher(phrase),
    matches,
    matchesStreams: (items, prepare) =>
      items.some((item) => item.kind === "stream" && matches(prepare(item).message)),
  };
}
