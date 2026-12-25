import { computed, signal, type Signal } from "@angular/core";
import type {
  TemplateDraftReviewItem,
  TemplatesDraftsReviewResult,
} from "@openclaw/gateway-protocol";
import { TEMPLATE_SCRIPTS } from "@openclaw-src/templates/manifest-contract.js";
import type { IconName } from "@ui/components/icon-data.ts";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { agentDocuments, fileRole } from "@ui/pages/agents-home/template-workspace-file-roles.ts";
import { createSessionAutomationSchedule } from "../catalog/automation-schedule";
import {
  createTemplateItemDetails,
  templateServerConfig,
  type TemplateItemDetails,
  type TemplatePackagePreviewReader,
  type TemplateReviewEntry,
} from "./template-item-details";

registerEnglishCatalog(registerTemplateCreatorEnglish);

export type TemplateReviewData = Pick<
  TemplatesDraftsReviewResult,
  "displayName" | "description" | "items"
> & {
  files: readonly { path: string; content?: string; workspacePaths?: string[] }[];
  iconUrl?: string;
};

export type TemplateReviewCategory = TemplateDraftReviewItem["kind"] | "script";

const SECTIONS: readonly {
  kind: TemplateReviewCategory;
  titleKey: string;
  hintKey: string;
  icon: IconName;
}[] = [
  {
    kind: "file",
    titleKey: "templatesDraft.workspaceFiles",
    hintKey: "templatesDraft.workspaceFilesHint",
    icon: "fileText",
  },
  {
    kind: "script",
    titleKey: "templatesDraft.scripts",
    hintKey: "templatesDraft.scriptsHint",
    icon: "terminal",
  },
  {
    kind: "skill",
    titleKey: "templatesDraft.skills",
    hintKey: "templatesDraft.skillsHint",
    icon: "sparkles",
  },
  {
    kind: "plugin",
    titleKey: "templatesDraft.plugins",
    hintKey: "templatesDraft.pluginsHint",
    icon: "plug",
  },
  {
    kind: "mcp",
    titleKey: "templatesDraft.mcpServers",
    hintKey: "templatesDraft.mcpServersHint",
    icon: "server",
  },
  {
    kind: "automation",
    titleKey: "templatesDraft.automations",
    hintKey: "templatesDraft.automationsHint",
    icon: "clock",
  },
];

export type TemplateReviewSection = {
  readonly kind: TemplateReviewCategory;
  readonly title: string;
  readonly icon: IconName;
  /** Names of the items, separated by commas. */
  readonly names: string;
  readonly count: number;
  open(this: void): void;
};

export type TemplateReviewRow = {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  /** Only files have an icon of their own. */
  readonly icon: IconName | null;
  open(this: void): void;
};

export type TemplateReviewContents = {
  readonly icon: IconName;
  readonly hint: string;
  readonly rows: readonly TemplateReviewRow[];
  /** Lists all files of the package. Null in other lists. */
  readonly viewAll: (() => void) | null;
};

export type TemplateReviewCard = {
  /** Changes with every step: move focus to the title and scroll the body to its start. */
  readonly navigation: Signal<number>;
  readonly title: Signal<string>;
  /** Shown on the first step only, with the description, artwork, creator and status. */
  readonly overview: Signal<{
    readonly description: string;
    readonly iconUrl: string | undefined;
    readonly sections: readonly TemplateReviewSection[];
  } | null>;
  readonly contents: Signal<TemplateReviewContents | null>;
  readonly item: Signal<TemplateReviewEntry | null>;
  readonly details: Signal<TemplateItemDetails | null>;
  retryDetails(this: void): void;
  /** Null on the first step, which has no way back. */
  readonly backLabel: Signal<string | null>;
  back(this: void): void;
};

type Place = {
  readonly category: TemplateReviewCategory | null;
  readonly item: string | null;
  readonly allFiles: boolean;
};

function reviewFiles(
  review: TemplateReviewData,
  kind: "file" | "script" | "workspace",
): TemplateReviewEntry[] {
  const prefix = `${TEMPLATE_SCRIPTS}/`;
  return review.files.flatMap((file) => {
    const archive = kind !== "workspace";
    // Only a draft of this gateway knows its optional scripts.
    const script =
      "publisher" in review && !file.workspacePaths?.length && file.path.startsWith(prefix);
    if (archive && script !== (kind === "script")) {
      return [];
    }
    const archiveName = kind === "script" ? file.path.slice(prefix.length) : file.path;
    return (archive ? [archiveName] : (file.workspacePaths ?? [])).map((label) => ({
      id: label,
      kind: "file" as const,
      included: true,
      label,
      detail: file.content ?? "",
      contentUnavailable: file.content === undefined,
      fileIcon: fileRole(
        archive ? (file.workspacePaths?.find((name) => agentDocuments.has(name)) ?? "") : label,
      )[0],
    }));
  });
}

function reviewEntries(
  review: TemplateReviewData,
  kind: TemplateReviewCategory,
): TemplateReviewEntry[] {
  return kind === "file" || kind === "script"
    ? reviewFiles(review, kind)
    : review.items.filter((item) => item.kind === kind && item.included);
}

/** Documents with a role in the workspace, instructions first. */
function workspaceDocuments(review: TemplateReviewData): TemplateReviewEntry[] {
  const files = reviewFiles(review, "workspace").filter((file) => agentDocuments.has(file.label));
  const rank = (name: string) => (name === "SOUL.md" ? 0 : name === "AGENTS.md" ? 1 : 2);
  return files.toSorted((left, right) => rank(left.label) - rank(right.label));
}

/** The contents of a reviewed template, step by step. Needs an injection context. */
export function createTemplateReviewCard(options: {
  review: () => TemplateReviewData;
  readPackagePreview: TemplatePackagePreviewReader;
}): TemplateReviewCard {
  const { review } = options;
  const schedule = createSessionAutomationSchedule();
  const place = signal<Place>({ category: null, item: null, allFiles: false });
  const navigation = signal(0);
  const go = (next: Partial<Place>) => {
    place.update((current) => ({ ...current, ...next }));
    navigation.update((count) => count + 1);
  };
  const section = computed(() => SECTIONS.find((entry) => entry.kind === place().category));
  const entries = computed(() => {
    const { category, allFiles } = place();
    if (!category) {
      return [];
    }
    return category === "file" && !allFiles
      ? workspaceDocuments(review())
      : reviewEntries(review(), category);
  });
  const item = computed(() => entries().find((entry) => entry.id === place().item));
  const details = createTemplateItemDetails({
    item,
    readPackagePreview: options.readPackagePreview,
  });

  function summary(entry: TemplateReviewEntry): string {
    if (entry.automation) {
      const { cron, timezone } = entry.automation.schedule;
      return `${schedule({ kind: "cron", expr: cron, tz: timezone })} · ${timezone}`;
    }
    if (entry.kind === "mcp") {
      const { url, command } = templateServerConfig(entry);
      const address = url ?? command;
      return typeof address === "string" ? address : "";
    }
    const line = entry.detail
      .trim()
      .split("\n")
      .find((text) => text && text !== "---");
    return line?.replace(/^#+\s*/u, "") ?? "";
  }

  return {
    navigation: navigation.asReadonly(),
    title: computed(() => {
      const current = section();
      return (
        item()?.label ??
        (current
          ? t(place().allFiles ? "templatesDraft.fileNavigation" : current.titleKey)
          : review().displayName)
      );
    }),
    overview: computed(() => {
      if (section()) {
        return null;
      }
      const { description, iconUrl } = review();
      return {
        description,
        iconUrl,
        sections: SECTIONS.flatMap(({ kind, titleKey, icon }) => {
          const items = reviewEntries(review(), kind);
          return items.length > 0
            ? [
                {
                  kind,
                  icon,
                  title: t(titleKey),
                  names: items.map((entry) => entry.label).join(", "),
                  count: items.length,
                  open: () => go({ category: kind }),
                },
              ]
            : [];
        }),
      };
    }),
    contents: computed(() => {
      const current = section();
      if (!current || item()) {
        return null;
      }
      const files = current.kind === "file";
      return {
        icon: current.icon,
        hint: t(current.hintKey),
        rows: entries().map((entry) => ({
          id: entry.id,
          label: entry.label,
          summary: summary(entry),
          icon: files ? (entry.fileIcon ?? null) : null,
          open: () => go({ item: entry.id }),
        })),
        viewAll: files && !place().allFiles ? () => go({ allFiles: true }) : null,
      };
    }),
    item: computed(() => item() ?? null),
    details: details.details,
    retryDetails: details.retry,
    backLabel: computed(() => {
      const { category, item: id, allFiles } = place();
      return category
        ? t(
            id !== null || allFiles
              ? "templatesDraft.backToContents"
              : "templatesDraft.backToTemplate",
          )
        : null;
    }),
    back: () => {
      const { item: id, allFiles } = place();
      go(id !== null ? { item: null } : allFiles ? { allFiles: false } : { category: null });
    },
  };
}
