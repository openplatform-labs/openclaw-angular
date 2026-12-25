import { isKernelOwnedChannelConfigKey } from "@openclaw-src/config/channel-config-keys.js";
import type { ConfigUiHints } from "@ui/api/types.ts";
import {
  humanize,
  localizedHintForPath,
  type JsonSchema,
} from "@ui/components/config-form.shared.ts";
import { t } from "@ui/lib/reactive/i18n.ts";

export type ChannelConfigGroup = {
  /** Null for the settings that all channels share. */
  readonly key: string | null;
  readonly label: string;
  readonly keys: readonly string[];
};

/** The channels of the `channels` section by name, then what they share. */
export function getChannelConfigGroups(
  schema: JsonSchema,
  hints: ConfigUiHints,
): ChannelConfigGroup[] {
  const entries = Object.entries(schema.properties ?? {});
  const channels = entries
    .filter(([key]) => !isKernelOwnedChannelConfigKey(key))
    .map(([key, node]) => ({
      key,
      label: localizedHintForPath(["channels", key], hints)?.label ?? node.title ?? humanize(key),
      keys: [key],
    }))
    .toSorted((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
  const sharedKeys = entries
    .filter(([key]) => isKernelOwnedChannelConfigKey(key))
    .map(([key]) => key);
  return [
    ...channels,
    ...(sharedKeys.length > 0
      ? [{ key: null, label: t("configView.categories.other"), keys: sharedKeys }]
      : []),
  ];
}

export type SectionCategory = {
  readonly id: string;
  readonly label: string;
  readonly sections: readonly { readonly key: string; readonly label: string }[];
};

export const SECTION_CATEGORIES: readonly {
  readonly id: string;
  readonly sections: readonly string[];
}[] = [
  {
    id: "core",
    sections: [
      "env",
      "auth",
      "update",
      "meta",
      "logging",
      "diagnostics",
      "cli",
      "secrets",
      "wizard",
    ],
  },
  { id: "ai", sections: ["agents", "models", "skills", "tools", "memory", "session"] },
  {
    id: "communication",
    sections: [
      "channels",
      "messages",
      "broadcast",
      "__notifications__",
      "talk",
      "tts",
      "transcripts",
    ],
  },
  { id: "security", sections: ["security", "approvals"] },
  { id: "automation", sections: ["commands", "hooks", "bindings", "cron", "plugins"] },
  {
    id: "infrastructure",
    sections: ["gateway", "browser", "nodeHost", "discovery", "acp", "mcp"],
  },
  { id: "appearance", sections: ["__appearance__", "ui"] },
];

export const CATEGORISED_KEYS: ReadonlySet<string> = new Set(
  SECTION_CATEGORIES.flatMap((category) => category.sections),
);

export type AccordionGroup = SectionCategory & {
  readonly expanded: boolean;
  /** Id of the panel, for aria-controls of the header. */
  readonly panelId: string;
  /** What a click on the header selects: nothing when it was open, else its first section. */
  readonly headerSection: string | null;
};

export function configAccordion(
  categories: readonly SectionCategory[],
  activeSection: string | null,
): AccordionGroup[] {
  return categories.map((category) => {
    const expanded = category.sections.some((section) => section.key === activeSection);
    return {
      ...category,
      expanded,
      panelId: `config-accordion-panel-${category.id}`,
      headerSection: expanded ? null : (category.sections[0]?.key ?? null),
    };
  });
}
