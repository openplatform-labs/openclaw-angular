import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { ConfigUiHints } from "@ui/api/types.ts";
import {
  humanize,
  localizedHintForPath,
  type JsonSchema,
} from "@ui/components/config-form.shared.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { SETUP_CONSENT_DEFAULTS, SETUP_HISTORY_KEYS } from "@ui/pages/config/setup-schema.ts";

export type SetupSection = {
  /** Id of the element, which section links point to. */
  readonly id: "config-section-wizard";
  readonly setting: string;
  readonly title: string;
  readonly description: string;
  readonly open: boolean;
  readonly disabled: boolean;
  /** Choices of the setup, as fields of the generated form. */
  readonly fields: readonly {
    readonly path: readonly ["wizard", string];
    readonly schema: JsonSchema;
    readonly value: unknown;
  }[];
  /** What the last setup run left behind, read-only. */
  readonly history: readonly { readonly title: string; readonly value: string }[];
};

export function readSetupSection(input: {
  schema: JsonSchema;
  formValue: Record<string, unknown> | null;
  uiHints: ConfigUiHints;
  forceAdvancedSection?: string | null;
  disabled: boolean;
}): SetupSection {
  const saved = input.formValue?.["wizard"];
  const wizard = isRecord(saved) ? saved : {};
  const properties = input.schema.properties ?? {};
  return {
    id: "config-section-wizard",
    setting: "advanced.setupWizard",
    title: t("configForm.sections.wizard.label"),
    description: t("configForm.sections.wizard.description"),
    open: input.forceAdvancedSection === "wizard",
    disabled: input.disabled,
    fields: Object.entries(SETUP_CONSENT_DEFAULTS).flatMap(([key, initial]) => {
      const field = properties[key];
      return field
        ? [
            {
              path: ["wizard", key] as const,
              schema: { ...field, default: initial },
              value: wizard[key],
            },
          ]
        : [];
    }),
    history: SETUP_HISTORY_KEYS.flatMap((key) => {
      const value = wizard[key];
      return typeof value === "string" && value
        ? [
            {
              title:
                localizedHintForPath(["wizard", key], input.uiHints)?.label ??
                properties[key]?.title ??
                humanize(key),
              value,
            },
          ]
        : [];
    }),
  };
}
