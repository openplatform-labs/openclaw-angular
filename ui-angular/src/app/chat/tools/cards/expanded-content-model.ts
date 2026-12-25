import { asNullableRecord, isRecord } from "@openclaw/normalization-core/record-coerce";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import type { ToolCard, ToolCardOutcome } from "@ui/lib/chat/chat-types.ts";
import { resolveToolCallView, type ToolCallView } from "@ui/lib/chat/tool-call-view.ts";
import {
  isToolCardError,
  resolveToolCardDisplay,
  resolveToolCardOutcome,
  type ToolCardOutput,
} from "@ui/lib/chat/tool-cards.ts";
import { formatToolDetail, resolveToolDisplay } from "@ui/lib/chat/tool-display.ts";
import { isLegacyToolOutputUnavailable } from "@ui/lib/chat/tool-output-text.ts";
import { formatToolOutput, TOOL_OUTPUT_PREVIEW_CHARS } from "@ui/lib/chat/tool-output.ts";
import { formatCompactTokenCount } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import {
  toolWorkspacePath,
  type ToolRenderOptions,
} from "@ui/pages/chat/components/chat-tool-render-model.ts";

type Entries = readonly (readonly [key: string, value: string])[];

const KV_MAX_KEYS = 12;
const KV_MAX_VALUE_CHARS = 400;

/** The arguments that the text of the row shows already. */
const ROW_SUMMARIZED_ARG_KEYS: Partial<Record<ToolCallView["kind"], ReadonlySet<string>>> = {
  read: new Set(["path", "file_path", "filePath", "notebook_path"]),
  search: new Set(["pattern", "query", "glob", "path"]),
  fetch: new Set(["url"]),
};

function formatKeyValue(value: unknown): string {
  if (typeof value === "string") {
    return truncateUtf16Safe(value, KV_MAX_VALUE_CHARS);
  }
  if (
    value == null ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }
  try {
    return truncateUtf16Safe(JSON.stringify(value), KV_MAX_VALUE_CHARS);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

const formatEntries = (entries: readonly [string, unknown][]): Entries =>
  entries.map(([key, value]) => [key, formatKeyValue(value)]);

export function prepareContent(originalCard: ToolCard) {
  const card = resolveToolCardDisplay(originalCard);
  const view = resolveToolCallView({ name: card.name, args: card.args, details: card.details });
  const display = resolveToolDisplay({ name: card.name, args: card.args });
  const summarizedKind = view.kind === "read" || view.kind === "search" || view.kind === "fetch";
  const variant: "command" | "diff" | "generic" =
    view.kind === "command" && (view.command || view.code) && !card.preview
      ? "command"
      : (view.kind === "edit" || view.kind === "write") && view.diff?.length
        ? "diff"
        : "generic";
  return {
    card,
    view,
    detail: summarizedKind ? display.detail : formatToolDetail(display),
    summarizedKind,
    variant,
    workspaceFilePath: toolWorkspacePath(card, view),
    file: view.fileOperations?.[0] ?? { path: view.target ?? "" },
  };
}
export type ExpandedContent = ReturnType<typeof prepareContent>;

/** Where the source text of a command came from, and the arguments beside it. */
export function commandInput({ view, card }: ExpandedContent) {
  const args = asNullableRecord(card.args);
  const source = view.code ? (args?.code === view.code ? "code" : "input") : "command";
  return {
    source,
    extraArgs: formatEntries(Object.entries(args ?? {}).filter(([key]) => key !== source)),
  };
}

/** The input of any other tool: a short list of arguments, else its whole text. */
export function genericInput({
  view,
  card,
  summarizedKind,
}: ExpandedContent): { args: Entries } | { text: string } | undefined {
  const args = isRecord(card.args)
    ? Object.entries(card.args).filter(([key]) => !ROW_SUMMARIZED_ARG_KEYS[view.kind]?.has(key))
    : null;
  if (!card.inputText?.trim() || (summarizedKind && !args?.length)) {
    return undefined;
  }
  return args && args.length > 0 && args.length <= KV_MAX_KEYS
    ? { args: formatEntries(args) }
    : { text: card.inputText };
}

export function prepareOutput(
  originalCard: ToolCard,
  displayCard: ToolCard,
  output: ToolCardOutput | undefined,
  options: ToolRenderOptions,
) {
  const current = output
    ? { ...originalCard, outputText: output.outputText, liveOutput: output.liveOutput }
    : originalCard;
  const outputDetails: SidebarContent = {
    kind: "tool-output",
    card: current,
    sessionKey: options.sessionKey,
    agentId: options.agentId,
  };
  const unavailable = isLegacyToolOutputUnavailable(current);
  const outputText = formatToolOutput(
    output ? { ...displayCard, outputText: output.outputText } : displayCard,
  );
  const outputIsLong =
    Math.max(outputText?.length ?? 0, current.outputText?.length ?? 0) > TOOL_OUTPUT_PREVIEW_CHARS;
  const text =
    outputIsLong && options.onOpenSidebar && !unavailable
      ? truncateUtf16Safe(outputText ?? "", TOOL_OUTPUT_PREVIEW_CHARS)
      : outputText;
  const displayed = { ...displayCard, outputText: text };
  const preview = displayCard.preview;
  const sidebarActionContent: SidebarContent =
    preview?.kind === "canvas" && preview.render === "url" && preview.viewId && preview.url
      ? {
          kind: "canvas",
          docId: preview.viewId,
          entryUrl: preview.url,
          ...(preview.title ? { title: preview.title } : {}),
          ...(preview.preferredHeight ? { preferredHeight: preview.preferredHeight } : {}),
          ...(preview.sandbox ? { sandbox: preview.sandbox } : {}),
          ...(text ? { rawText: text } : {}),
        }
      : outputDetails;
  const rawText = current.outputText;
  return {
    text,
    /** The output as the tool wrote it, when the text above differs and nothing else shows it. */
    rawDetails:
      outputText !== rawText && !(outputIsLong && options.onOpenSidebar) ? rawText : undefined,
    unavailable,
    showFullOutput:
      !unavailable &&
      Boolean((outputIsLong || displayCard.outputTruncated) && options.onOpenSidebar),
    sidebarActionContent,
    outputDetails,
    isError: isToolCardError(displayed),
    outcome: resolveToolCardOutcome(displayed, options.runActive),
  };
}

const OUTCOME_KEYS: Partial<Record<ToolCardOutcome, string>> = {
  succeeded: "completed",
  unknown: "outcomeUnknown",
  unrecorded: "noResult",
};

export function outcomeLabel(
  outcome: ToolCardOutcome,
  exitCode: number | undefined,
  growth: { tokens: number; shared: boolean } | undefined,
): string {
  const label =
    outcome === "failed" && exitCode !== undefined && exitCode !== 0
      ? t("chat.toolCards.exitCode", { code: String(exitCode) })
      : t(`chat.toolCards.${OUTCOME_KEYS[outcome] ?? outcome}`);
  return growth
    ? `${label} · ${t(
        growth.shared ? "chat.toolCards.contextAddedShared" : "chat.toolCards.contextAdded",
        { tokens: `~${formatCompactTokenCount(growth.tokens)}` },
      )}`
    : label;
}

export function serializeDiff(lines: readonly { kind: string; text: string }[]): string {
  return lines
    .map((line) => `${line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}${line.text}`)
    .join("\n");
}
