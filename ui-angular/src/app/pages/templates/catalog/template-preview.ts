import { computed, linkedSignal, signal } from "@angular/core";
import type { IconName } from "@ui/components/icon-data.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  createTemplateAutomationView,
  templateIntegrationRow,
  type TemplateAutomation,
  type TemplateContents,
  type TemplatePluginRow,
} from "./template-detail";
import { isPluginRelease, type TemplatePluginRelease } from "./template-plugin-presentation";
import { createTemplatePluginView } from "./template-plugin";
import { templateWorkspaceFiles } from "./template-workspace-files";
import type { TemplatesCatalog } from "./templates-catalog";

registerEnglishCatalog(registerTemplatesEnglish);

export type TemplatePreviewCategory = "instructions" | "skills" | "integrations" | "automations";

const CATEGORIES: readonly { key: TemplatePreviewCategory; labelKey: string; icon: IconName }[] = [
  { key: "instructions", labelKey: "templatesCatalog.workspaceFiles", icon: "fileText" },
  { key: "skills", labelKey: "templatesCatalog.skillsSection", icon: "sparkles" },
  { key: "integrations", labelKey: "templatesCatalog.integrations", icon: "plug" },
  { key: "automations", labelKey: "templatesCatalog.automations", icon: "clock" },
];

type Place = {
  readonly category: TemplatePreviewCategory | null;
  readonly item: string | null;
  /** Every workspace file, not only the documents with a role. */
  readonly allFiles: boolean;
};
const START: Place = { category: null, item: null, allFiles: false };

export type TemplatePreviewRow = {
  readonly name: string;
  readonly description: string;
  /** Set for a plugin, whose icon and name come from its listing. */
  readonly plugin: TemplatePluginRow | null;
  open(this: void): void;
};

/** What a template contains, in steps: contents, one category, one item. Needs an injection context. */
export function createTemplatePreview(catalog: TemplatesCatalog) {
  const automation = createTemplateAutomationView(catalog);
  const plugin = createTemplatePluginView(catalog);
  // Another template starts at its contents.
  const place = linkedSignal<string | undefined, Place>({
    source: () => catalog.selected()?.packageName,
    computation: () => START,
  });
  const navigation = signal(0);
  const contents = computed(() => catalog.detail()?.contents ?? null);
  const items = (key: TemplatePreviewCategory): readonly TemplateContents[typeof key][number][] =>
    contents()?.[key] ?? [];
  const categoryLabel = () => {
    const key = place().category;
    const labelKey = CATEGORIES.find((category) => category.key === key)?.labelKey;
    return labelKey ? t(labelKey) : "";
  };
  const go = (next: Partial<Place>) => {
    place.update((current) => ({ ...current, ...next }));
    navigation.update((count) => count + 1);
  };

  function openItem(name: string): void {
    const { category } = place();
    go({ item: name });
    if (category === "instructions" || category === "skills") {
      void catalog.openPreview(category === "instructions" ? "instruction" : "skill", name);
    }
  }

  function row(item: TemplateContents[TemplatePreviewCategory][number]): TemplatePreviewRow {
    if ("schedule" in item) {
      const entry: TemplateAutomation = item;
      return {
        name: item.name,
        description: automation.summary(entry),
        plugin: null,
        open: () => automation.open(entry),
      };
    }
    if ("kind" in item && item.kind === "plugin") {
      const release: TemplatePluginRelease | null = isPluginRelease(item) ? item : null;
      const shown = templateIntegrationRow(item, catalog.pluginPresentation(item));
      return {
        name: shown.name,
        description: "",
        plugin: shown.kind === "plugin" ? shown : null,
        open: () => (release ? plugin.open(release) : openItem(item.name)),
      };
    }
    return {
      name: item.name,
      description: "excerpt" in item ? (item.excerpt ?? "") : "",
      plugin: null,
      open: () => openItem(item.name),
    };
  }

  const selected = computed(() => {
    const { category, item } = place();
    return category && item !== null
      ? items(category).find((candidate) => candidate.name === item)
      : undefined;
  });

  return {
    /** Changes with every step: move focus to the title and scroll the body to its start. */
    navigation: navigation.asReadonly(),
    category: computed(() => place().category),
    title: computed(() => {
      const { category, item } = place();
      const detail = catalog.detail();
      return (
        item ??
        (category
          ? categoryLabel()
          : (detail?.agentName ??
            (detail ?? catalog.selected())?.displayName ??
            t("templatesCatalog.review")))
      );
    }),
    /** Shown under the title of the contents. */
    creator: computed(() => {
      const entry = catalog.detail() ?? catalog.selected();
      return entry && !place().category
        ? t("templatesCatalog.byCreator", { creator: `@${entry.ownerHandle}` })
        : null;
    }),
    iconUrl: computed(() => (catalog.detail() ?? catalog.selected())?.iconUrl),
    summary: computed(
      () => catalog.detail()?.agentDescription ?? (catalog.detail() ?? catalog.selected())?.summary,
    ),
    /** Null on the first step, which has no way back. */
    backLabel: computed(() => {
      const { category, item, allFiles } = place();
      if (!category) {
        return null;
      }
      return item !== null || allFiles
        ? t("templatesCatalog.backToCategory", { category: categoryLabel() })
        : t("templatesCatalog.backToTemplate");
    }),
    categories: computed(() =>
      CATEGORIES.filter(({ key }) => items(key).length > 0).map(({ key, labelKey, icon }) => ({
        key,
        icon,
        label: t(labelKey),
        names: items(key)
          .map((entry) => entry.name)
          .join(", "),
        count: items(key).length,
        open: () => go({ category: key }),
      })),
    ),
    /** Workspace documents with their role. Null on every other step. */
    workspaceFiles: computed(() => {
      const { category, item, allFiles } = place();
      return category === "instructions" && item === null && !allFiles
        ? templateWorkspaceFiles(contents()?.instructions ?? [])
        : null;
    }),
    openWorkspaceFile: (name?: string) => (name ? openItem(name) : go({ allFiles: true })),
    /** Null unless the step is a list. */
    rows: computed(() => {
      const { category, item, allFiles } = place();
      return category && item === null && (category !== "instructions" || allFiles)
        ? items(category).map(row)
        : null;
    }),
    /** The open item. Its text is `document`; `note` replaces it when the item has none. */
    item: computed(() => {
      const { category, item: name } = place();
      if (name === null) {
        return null;
      }
      const current = selected();
      const document = catalog.preview()?.document;
      return {
        name,
        description: (current && "excerpt" in current ? current.excerpt : undefined) || "—",
        document: document ?? null,
        /** Decides how the document is drawn. */
        path: category === "skills" ? "SKILL.md" : name,
        /** Its links to other files of this package lead there, through followLink(). */
        linksFiles: category === "instructions",
        note: itemNote(current) || t("templatesCatalog.noneIncluded"),
      };
    }),
    retryItem: () => {
      const name = place().item;
      if (name !== null) {
        openItem(name);
      }
    },
    /** For links in the document. Only those to other files of this package open. */
    followLink: (path: string) => {
      if (
        place().category === "instructions" &&
        items("instructions").some((file) => file.name === path)
      ) {
        openItem(path);
      }
    },
    back: () => {
      const { item, allFiles } = place();
      if (item !== null) {
        catalog.closePreview();
        go({ item: null });
      } else if (allFiles) {
        go({ allFiles: false });
      } else {
        go({ category: null });
      }
    },
    automation,
    plugin,
  };
}

export type TemplatePreview = ReturnType<typeof createTemplatePreview>;

function itemNote(item: TemplateContents[TemplatePreviewCategory][number] | undefined): string {
  if (!item) {
    return "";
  }
  if ("source" in item && item.source === "bundled") {
    return t("templatesCatalog.dependencyBundled");
  }
  if ("ref" in item) {
    return t("templatesCatalog.dependencyClawHub", { version: item.version });
  }
  return "kind" in item ? t("tabs.mcp") : "";
}
