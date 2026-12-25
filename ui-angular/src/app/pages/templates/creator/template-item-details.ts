import { computed, signal, untracked, type Signal } from "@angular/core";
import type { TemplateDraftReviewItem } from "@openclaw/gateway-protocol";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { IconName } from "@ui/components/icon-data.ts";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { TemplatePackagePreview } from "@ui/pages/templates/creator-publication.ts";
import { createSettledRead } from "../../agents/state/settled-read";
import { createSessionAutomationSchedule } from "../catalog/automation-schedule";

registerEnglishCatalog(registerTemplateCreatorEnglish);

export type TemplateReviewEntry = TemplateDraftReviewItem & {
  readonly fileIcon?: IconName;
  /** The package has the file, but its text did not come with the review. */
  readonly contentUnavailable?: boolean;
};

export type TemplatePackagePreviewReader = (
  item: TemplateDraftReviewItem,
) => Promise<TemplatePackagePreview | null>;

export type TemplateProperty = { readonly label: string; readonly value: string };

export type TemplateItemDetails =
  /** `content` is null when the preview is not available: show `note` then. */
  | {
      readonly kind: "file";
      readonly path: string;
      readonly content: string | null;
      readonly note: string | null;
    }
  | {
      readonly kind: "package";
      readonly status: "loading" | "ready" | "error";
      /** "Loading…", or why the preview is missing. An error offers retry(). */
      readonly message: string | null;
      readonly description: string | null;
      /** SKILL.md of a skill, once the read ended. */
      readonly skill: {
        readonly title: string;
        readonly content: string | null;
        readonly note: string | null;
      } | null;
      /** What a plugin requires. Shown at once, without the read. */
      readonly properties: readonly TemplateProperty[] | null;
    }
  | { readonly kind: "connection"; readonly properties: readonly TemplateProperty[] }
  | {
      readonly kind: "automation";
      readonly schedule: string;
      readonly name: string;
      /** Session and whether it starts paused. */
      readonly installation: string;
      readonly message: string;
    }
  | { readonly kind: "text"; readonly text: string };

const TRANSLATED_VALUES = ["streamable-http", "sse", "stdio", "oauth"];

function propertyValue(key: string, value: unknown): string {
  if ((key === "transport" || key === "auth") && TRANSLATED_VALUES.includes(String(value))) {
    return t(`templatesDraft.serverValues.${String(value)}`);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => propertyValue("", entry)).join(", ");
  }
  if (value && typeof value === "object") {
    return Object.entries(value)
      .map(([name, entry]) => `${name}: ${propertyValue("", entry)}`)
      .join("\n");
  }
  return String(value);
}

/** The server entry of a review item, which its owner sends as JSON. Empty for any other text. */
export function templateServerConfig(item: TemplateDraftReviewItem): Record<string, unknown> {
  try {
    const config: unknown = JSON.parse(item.detail);
    return isRecord(config) ? config : {};
  } catch {
    return {};
  }
}

function packageProperties(
  requirement: NonNullable<TemplateDraftReviewItem["requirement"]>,
): TemplateProperty[] {
  const source =
    requirement.source === "bundled"
      ? [
          { label: t("templatesDraft.package"), value: requirement.path },
          { label: t("templatesDraft.source"), value: t("templatesDraft.bundled") },
        ]
      : [
          { label: t("templatesDraft.package"), value: requirement.ref },
          { label: t("templatesDraft.version"), value: requirement.version },
          { label: t("templatesDraft.source"), value: "ClawHub" },
        ];
  return [
    ...source,
    { label: t("templatesDraft.installation"), value: t("templatesDraft.pluginInstallation") },
  ];
}

export type TemplateItemDetailsView = {
  /** Null without an open item. */
  readonly details: Signal<TemplateItemDetails | null>;
  /** Reads the package preview again. */
  retry(this: void): void;
};

/** What one item of a reviewed template contains. Needs an injection context. */
export function createTemplateItemDetails(options: {
  item: () => TemplateReviewEntry | undefined;
  readPackagePreview: TemplatePackagePreviewReader;
}): TemplateItemDetailsView {
  const schedule = createSessionAutomationSchedule();
  const attempt = signal(0);
  const read = createSettledRead(() => {
    attempt();
    const item = options.item();
    return item?.requirement && item.kind !== "file"
      ? untracked(() => options.readPackagePreview(item))
      : null;
  });

  function packageDetails(
    item: TemplateReviewEntry,
    requirement: NonNullable<TemplateReviewEntry["requirement"]>,
  ): TemplateItemDetails {
    const { pending, value, error } = read();
    const status = pending ? "loading" : error === undefined ? "ready" : "error";
    const content = value?.content;
    return {
      kind: "package",
      status,
      message:
        status === "loading"
          ? t("common.loading")
          : status === "error"
            ? t("templatesDraft.contentUnavailable")
            : null,
      description: value?.description || null,
      skill:
        status === "ready" && item.kind === "skill"
          ? {
              title:
                requirement.source === "bundled"
                  ? `${requirement.path}/SKILL.md`
                  : t("templatesDraft.skillDocument", {
                      ref: requirement.ref,
                      version: requirement.version,
                    }),
              content: content || null,
              note: content ? null : t("templatesDraft.contentUnavailable"),
            }
          : null,
      properties: item.kind === "plugin" ? packageProperties(requirement) : null,
    };
  }

  return {
    details: computed(() => {
      const item = options.item();
      if (!item) {
        return null;
      }
      if (item.kind === "file") {
        return {
          kind: "file",
          path: item.label,
          content: item.contentUnavailable ? null : item.detail,
          note: item.contentUnavailable ? t("templatesDraft.contentUnavailable") : null,
        };
      }
      if (item.requirement) {
        return packageDetails(item, item.requirement);
      }
      if (item.kind === "mcp") {
        return {
          kind: "connection",
          properties: [
            { label: t("templatesDraft.serverFields.server"), value: item.label },
            ...Object.entries(templateServerConfig(item)).map(([key, value]) => ({
              label: t(`templatesDraft.serverFields.${key}`),
              value: propertyValue(key, value),
            })),
          ],
        };
      }
      const { automation } = item;
      if (automation) {
        const { cron, timezone } = automation.schedule;
        const paused = automation.enabled ? "enabledInstallation" : "pausedInstallation";
        return {
          kind: "automation",
          schedule: `${schedule({ kind: "cron", expr: cron, tz: timezone })} · ${timezone}`,
          name: item.label,
          installation: `${t(`templatesDraft.${automation.session}Session`)} · ${t(`templatesDraft.${paused}`)}`,
          message: automation.message,
        };
      }
      return { kind: "text", text: item.detail };
    }),
    retry: () => attempt.update((count) => count + 1),
  };
}
