import { summarizeConfigHelp } from "@ui/components/config-form.help.ts";
import {
  configEnumOptionLabel,
  formatConfigValueText,
} from "@ui/components/config-form.node.shared.ts";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";

/** One line for the row. `hasHelp` says that there is more, for the popover. */
export function configRowCopy(row: {
  label?: string;
  help?: string;
  context?: readonly string[];
  defaultValue?: string;
  width?: "beside" | "full";
}): { readonly summary: string; readonly hasHelp: boolean } {
  const { summary, clipped } = summarizeConfigHelp(row.help, row.width, row.label);
  return {
    summary,
    hasHelp: clipped || Boolean(row.context?.length) || row.defaultValue !== undefined,
  };
}

export function schemaDefaultValueText(schema: JsonSchema): string | undefined {
  return schema.default === undefined
    ? undefined
    : schema.enum
      ? configEnumOptionLabel(schema.default, schema.enum)
      : formatConfigValueText(schema.default);
}
