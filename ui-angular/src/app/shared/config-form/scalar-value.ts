import { isSupportedConfigValueValid } from "@ui/components/config-form.constraints.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import {
  coerceConfigFormNumberString,
  isConfigFormDecimalNumberString,
  isConfigFormUnsafeIntegerString,
} from "@ui/components/config-form.numeric.ts";
import type { ScalarEditHint } from "@ui/components/config-form.scalar-edit.ts";
import { type JsonSchema, schemaType } from "@ui/components/config-form.shared.ts";
import { t } from "@ui/lib/reactive/i18n.ts";

/**
 * The value that a typed text stands for. In a union the kind of the value before the edit decides
 * whether "1" and "true" stay text.
 */
export function coerceTextInputValue(
  value: string,
  schema: JsonSchema,
  editHint: ScalarEditHint,
): string | number | boolean | undefined {
  const trimmed = value.trim();
  const variants = schema.anyOf ?? schema.oneOf ?? [];
  const stringCandidateValid = isSupportedConfigValueValid(schema, value);
  const currentBranch = editHint.branch;
  const booleanCandidate = trimmed === "true" ? true : trimmed === "false" ? false : undefined;
  if (booleanCandidate !== undefined && isSupportedConfigValueValid(schema, booleanCandidate)) {
    let booleanBranchValid = false;
    let explicitBooleanBranchValid = false;
    for (const variant of variants) {
      const booleanBranch =
        schemaType(variant) === "boolean" ||
        typeof variant.const === "boolean" ||
        variant.enum?.some((entry) => typeof entry === "boolean");
      if (!booleanBranch || !isSupportedConfigValueValid(variant, booleanCandidate)) continue;
      booleanBranchValid = true;
      explicitBooleanBranchValid ||=
        Object.is(variant.const, booleanCandidate) ||
        Boolean(variant.enum?.some((entry) => Object.is(entry, booleanCandidate)));
    }
    if (
      booleanBranchValid &&
      (currentBranch !== "string" || explicitBooleanBranchValid || !stringCandidateValid)
    ) {
      return booleanCandidate;
    }
  }
  let numberCandidate: number | undefined;
  for (const variant of variants) {
    const type = schemaType(variant);
    if (type !== "number" && type !== "integer") continue;
    const candidate = coerceConfigFormNumberString(value, type === "integer");
    if (typeof candidate === "number" && isSupportedConfigValueValid(schema, candidate)) {
      numberCandidate = candidate;
      break;
    }
  }
  if (currentBranch === "number") {
    if (numberCandidate !== undefined) return numberCandidate;
    if (isConfigFormDecimalNumberString(value)) {
      return stringCandidateValid && isConfigFormUnsafeIntegerString(trimmed) ? value : undefined;
    }
  }
  if (currentBranch === "string" && stringCandidateValid) return value;
  return numberCandidate ?? value;
}

export function resolveNumericInput(
  target: HTMLInputElement,
  { schema, isRequired }: Pick<ConfigNodeRenderParams, "schema" | "isRequired">,
  invalidMessage = t("configForm.invalidNumber"),
): { parsed?: number; message: string } {
  const raw = target.value;
  if (raw.trim() === "") {
    // The browser hides text that is no number: the value is empty, but the input is bad.
    return { message: target.validity.badInput || isRequired === true ? invalidMessage : "" };
  }
  const parsed = coerceConfigFormNumberString(raw, schemaType(schema) === "integer");
  return typeof parsed === "number"
    ? { parsed, message: isSupportedConfigValueValid(schema, parsed) ? "" : invalidMessage }
    : { message: invalidMessage };
}
