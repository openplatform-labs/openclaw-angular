import { isSupportedConfigValueValid } from "@ui/components/config-form.constraints.ts";
import { coerceConfigFormNumberString } from "@ui/components/config-form.numeric.ts";
import {
  type JsonSchema,
  schemaMayAcceptString,
  schemaType,
} from "@ui/components/config-form.shared.ts";
import { t } from "@ui/lib/reactive/i18n.ts";

type ParsedDraft =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly message: string };

const isNumeric = (schema: JsonSchema) => ["number", "integer"].includes(schemaType(schema) ?? "");

/** Reads the text for a new entry: plain for texts and numbers, JSON for everything else. */
export function parseCollectionDraft(
  schema: JsonSchema,
  text: string,
  isNull: boolean,
): ParsedDraft {
  if (isNull) return { ok: true, value: null };
  const type = schemaType(schema);
  if (type === "string") return { ok: true, value: text };
  if (isNumeric(schema)) {
    const coerced = coerceConfigFormNumberString(text, type === "integer");
    return typeof coerced === "number"
      ? { ok: true, value: coerced }
      : { ok: false, message: t("configForm.invalidNumber") };
  }
  const variants = schema.anyOf ?? schema.oneOf ?? [];
  const staysText =
    variants.some(schemaMayAcceptString) &&
    variants.some(isNumeric) &&
    isSupportedConfigValueValid(schema, text);
  const plain = (message: string): ParsedDraft =>
    staysText ? { ok: true, value: text } : { ok: false, message };
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "number") return { ok: true, value: parsed };
    const coerced = coerceConfigFormNumberString(text, false);
    // A number that JavaScript would round stays text, or is refused.
    return typeof coerced === "number"
      ? { ok: true, value: coerced }
      : plain(t("configForm.invalidNumber"));
  } catch {
    return plain(t("configForm.invalidJson"));
  }
}

export function invalidValueMessage(schema: JsonSchema): string {
  return t(isNumeric(schema) ? "configForm.invalidNumber" : "configForm.invalidString");
}
