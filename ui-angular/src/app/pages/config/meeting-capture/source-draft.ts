import { computed, signal } from "@angular/core";
import type { TranscriptsStatusResult } from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import { TRANSCRIPT_SOURCE_LOCATOR_FIELDS } from "@openclaw-src/plugins/manifest-contract-keys.ts";

export type CaptureProvider = TranscriptsStatusResult["providers"][number];
type Locator = (typeof TRANSCRIPT_SOURCE_LOCATOR_FIELDS)[number];
export type SourceField = "title" | Locator | "sessionId";
type Requirements = NonNullable<CaptureProvider["autoStart"]>;

export type SourceDraft = ReturnType<typeof createSourceDraft>;

let drafts = 0;

/**
 * A capture source while someone edits it. `index` is null for a new one. Which fields a provider
 * needs stays known when the gateway stops reporting that provider.
 */
export function createSourceDraft(index: number | null, original: unknown) {
  const source = asNullableRecord(original) ?? {};
  const providerId = signal(typeof source["providerId"] === "string" ? source["providerId"] : "");
  const values = signal<Readonly<Record<string, unknown>>>(source);
  const learned = signal<Readonly<Record<string, Requirements>>>({});
  const requirements = computed((): Requirements => learned()[providerId().trim()] ?? {});
  const fields = computed((): readonly SourceField[] => [
    "title",
    ...TRANSCRIPT_SOURCE_LOCATOR_FIELDS.filter(
      (key) => requirements()[key] !== undefined || values()[key] !== undefined,
    ),
    "sessionId",
  ]);
  const ignoresSessionId = source["whenOccupied"] === true;

  return {
    /** Another draft, also of the same source, is another form. */
    key: (drafts += 1),
    index,
    original,
    /** The provider that is configured now, which stays a choice when it is unavailable. */
    configuredProvider: providerId(),
    providerId: providerId.asReadonly(),
    fields,
    /** This source gets its session ids from the gateway. */
    ignoresSessionId,
    error: signal<string | null>(null),
    text: (key: SourceField): string => {
      const value = values()[key];
      return typeof value === "string" ? value : "";
    },
    required: (key: SourceField): boolean =>
      key !== "title" && key !== "sessionId" && requirements()[key] === "required",
    learn(providers: readonly CaptureProvider[]): void {
      learned.update((known) => {
        const next = { ...known };
        for (const { providerId: id, autoStart } of providers) {
          if (autoStart) next[id] = { ...next[id], ...autoStart };
        }
        return next;
      });
    },
    choose: (id: string) => providerId.set(id),
    edit: (key: SourceField, value: string) =>
      values.update((present) => ({ ...present, [key]: value })),
    changesProvider: () => index === null || providerId() !== source["providerId"],
    /** The source to save. Fields that nobody touched stay exactly as they were. */
    merged(): Record<string, unknown> {
      const next: Record<string, unknown> = { ...source };
      const edited: Record<string, unknown> = { ...values(), providerId: providerId() };
      for (const key of ["providerId", ...fields()]) {
        const value = edited[key];
        if (key === "sessionId" && ignoresSessionId) continue;
        if (index !== null && value === source[key]) continue;
        const text = normalizeOptionalString(value);
        if (text) next[key] = text;
        else delete next[key];
      }
      return next;
    },
    missingIn: (saved: Record<string, unknown>): Locator | undefined =>
      TRANSCRIPT_SOURCE_LOCATOR_FIELDS.find(
        (key) => requirements()[key] === "required" && !normalizeOptionalString(saved[key]),
      ),
  };
}
