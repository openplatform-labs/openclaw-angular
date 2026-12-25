import { charsToTokens, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import type { UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";

type ContextWeight = NonNullable<UsageSessionEntry["contextWeight"]>;

export type ContextEntry = {
  readonly name: string;
  /** Null when nobody measured how much of a file reached the model. */
  readonly chars: number | null;
};

export type ContextPart = {
  readonly id: "system" | "skills" | "tools" | "files";
  readonly labelKey: string;
  readonly shortLabelKey: string;
  readonly tokens: number;
  readonly entries: readonly ContextEntry[];
};

/** The largest first, unknown sizes last. */
function bySize(entries: readonly ContextEntry[]): ContextEntry[] {
  return entries.toSorted((a, b) => (b.chars ?? -1) - (a.chars ?? -1));
}

/** What the system prompt consists of. Text that is part of it counts once, in its own part. */
export function contextParts(weight: ContextWeight): ContextPart[] {
  const { skills, tools, injectedWorkspaceFiles: files, systemPrompt } = weight;
  const fileChars = files.reduce(
    (sum, file) =>
      file.injectionStatus === "native_unverified" ? sum : sum + (file.injectedChars ?? 0),
    0,
  );
  const part = (
    id: ContextPart["id"],
    chars: number,
    entries: readonly ContextEntry[] = [],
  ): ContextPart => ({
    id,
    labelKey: `usage.details.${id}`,
    shortLabelKey: id === "system" ? "usage.details.systemShort" : `usage.details.${id}`,
    tokens: charsToTokens(chars),
    entries: bySize(entries),
  });
  return [
    part(
      "system",
      Math.max(0, systemPrompt.chars - fileChars - skills.promptChars - tools.listChars),
    ),
    part(
      "skills",
      skills.promptChars,
      skills.entries.map(({ name, blockChars }) => ({ name, chars: blockChars })),
    ),
    part(
      "tools",
      tools.listChars + tools.schemaChars,
      tools.entries.map(({ name, summaryChars, schemaChars }) => ({
        name,
        chars: summaryChars + schemaChars,
      })),
    ),
    part(
      "files",
      fileChars,
      files.map(({ name, injectedChars }) => ({ name, chars: injectedChars })),
    ),
  ];
}

export function formatContextTokens(tokens: number): string {
  return `~${formatUsageTokens(tokens)}`;
}
