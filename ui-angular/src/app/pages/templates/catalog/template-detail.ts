import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createTemplateAutomationSummary } from "@ui/pages/agents-home/template-automation-summary.ts";
import type {
  TemplateCatalogDetail,
  TemplateCatalogEntry,
} from "@ui/pages/agents-home/templates-catalog-client.ts";
import {
  isPluginRelease,
  type TemplatePluginPresentation,
  type TemplatePluginRelease,
} from "./template-plugin-presentation";
import type { TemplatesCatalog, TemplateReadState } from "./templates-catalog";

registerEnglishCatalog(registerTemplatesEnglish);

export type TemplateContents = TemplateCatalogDetail["contents"];
export type TemplateAutomation = TemplateContents["automations"][number];

export type TemplatePersonality = {
  readonly name: string;
  readonly excerpt: string;
  /** Null until it was opened once, and while it loads or failed: show the excerpt then. */
  readonly markdown: Signal<string | null>;
  readonly loading: Signal<boolean>;
  readonly error: Signal<string | null>;
  /** The reader opened or closed the text. Opening reads the full file once. */
  toggle(this: void, open: boolean): void;
  retry(this: void): void;
};

/** SOUL.md of the template: an excerpt, and the whole text on demand. Null when it has none. */
export function createTemplatePersonality(
  catalog: Pick<TemplatesCatalog, "detail" | "readInstruction">,
): Signal<TemplatePersonality | null> {
  const file = computed(() => {
    const contents = catalog.detail()?.contents;
    const soul = contents?.instructions.find((item) => item.name === "SOUL.md" && item.excerpt);
    return contents && soul ? { contents, soul } : null;
  });
  return computed(() => {
    const current = file();
    return current
      ? untracked(() =>
          personality(current.soul.name, current.soul.excerpt ?? "", (name) =>
            current.contents.personalityMarkdown === undefined
              ? catalog.readInstruction(name)
              : current.contents.personalityMarkdown,
          ),
        )
      : null;
  });
}

function personality(
  name: string,
  excerpt: string,
  read: (name: string) => string | Promise<string>,
): TemplatePersonality {
  type Read =
    | { status: "loading" }
    | { status: "ready"; markdown: string }
    | { status: "error"; error: unknown };
  const expanded = signal(false);
  const result = signal<Read | undefined>(undefined);
  let attempt = 0;
  const load = () => {
    const text = read(name);
    if (typeof text === "string") {
      result.set({ status: "ready", markdown: text });
      return;
    }
    const current = ++attempt;
    const settle = (next: Read) => {
      if (current === attempt) {
        result.set(next);
      }
    };
    result.set({ status: "loading" });
    text.then(
      (markdown) => settle({ status: "ready", markdown }),
      (error: unknown) => settle({ status: "error", error }),
    );
  };
  const shown = computed(() => (expanded() ? result() : undefined));
  return {
    name,
    excerpt,
    markdown: computed(() => {
      const current = shown();
      return current?.status === "ready" ? current.markdown : null;
    }),
    loading: computed(() => shown()?.status === "loading"),
    error: computed(() => {
      const current = shown();
      return current?.status === "error"
        ? formatUiError(current.error, t("templatesCatalog.unavailable"))
        : null;
    }),
    toggle: (open) => {
      expanded.set(open);
      const current = result();
      if (open && (!current || current.status === "error")) {
        load();
      }
    },
    retry: load,
  };
}

export type TemplatePluginRow = {
  readonly kind: "plugin";
  /** What the row shows until a listing is known. */
  readonly packageName: string;
  readonly name: string;
  /** Show a placeholder, and `packageName` to screen readers only. */
  readonly loading: boolean;
  readonly presentation: TemplatePluginPresentation | undefined;
  readonly installed: boolean;
  /** Null for a plugin inside the package, which has no listing: `details` says what it is. */
  readonly release: TemplatePluginRelease | null;
  readonly details: string | null;
};
export type TemplateIntegrationRow =
  | TemplatePluginRow
  | { readonly kind: "mcpServer"; readonly name: string; readonly details: string };

export function templateIntegrationRow(
  item: TemplateContents["integrations"][number],
  presentation: TemplatePluginPresentation | null | undefined,
): TemplateIntegrationRow {
  if (item.kind === "mcpServer") {
    return { kind: "mcpServer", name: item.name, details: t("tabs.mcp") };
  }
  const packageName = item.source === "clawhub" ? item.ref : item.name;
  return {
    kind: "plugin",
    packageName,
    name: presentation?.name ?? packageName,
    loading: presentation === null,
    presentation: presentation ?? undefined,
    installed: presentation?.installed === true,
    release: isPluginRelease(item) ? item : null,
    details: item.source === "bundled" ? t("tabs.plugin") : null,
  };
}

/** Input of the package metadata column that plugins and templates share. */
export type TemplateMetadata = {
  readonly loading: boolean;
  readonly security: TemplateCatalogDetail["security"] | undefined;
  readonly version: string | undefined;
  readonly updatedAt: number | undefined;
  readonly createdAt: number | undefined;
  readonly downloads: number | undefined;
  readonly categories: readonly string[] | undefined;
};

export type TemplateHeader = {
  readonly name: string;
  readonly summary: string | undefined;
  readonly backHref: string;
  readonly iconUrl: string | undefined;
  readonly packageName: string;
  readonly publisher: {
    /** Set when the publisher is shown by name, with the handle beside it. */
    readonly name: string | undefined;
    readonly handle: string;
    readonly official: boolean;
  };
};

export function templateHeader(
  entry: TemplateCatalogEntry,
  detail: TemplateCatalogDetail | null,
  basePath: string,
): TemplateHeader {
  const publisher = detail ?? entry;
  return {
    name: detail?.agentName ?? entry.displayName,
    summary: detail?.agentDescription ?? entry.summary,
    backHref: pathForRoute("templates", basePath),
    iconUrl: detail ? detail.iconUrl : entry.iconUrl,
    packageName: entry.packageName,
    publisher: {
      name: publisher.ownerHandle === "openclaw" ? "OpenClaw" : undefined,
      handle: `@${publisher.ownerHandle}`,
      official: publisher.official,
    },
  };
}

export function templateMetadata(
  entry: TemplateCatalogEntry,
  detail: TemplateCatalogDetail | null,
  read: TemplateReadState,
): TemplateMetadata {
  return {
    loading: read.status === "loading",
    security: detail?.security,
    version: detail?.version ?? entry.latestVersion,
    updatedAt: entry.updatedAtMs,
    createdAt: detail?.createdAtMs,
    downloads: entry.downloads,
    categories: detail?.categories,
  };
}

/** The page of one template. Needs an injection context. */
export function createTemplateDetail(catalog: TemplatesCatalog) {
  const automation = createTemplateAutomationView(catalog);
  const contents = computed(() => catalog.detail()?.contents ?? null);
  return {
    header: computed(() => {
      const entry = catalog.selected();
      return entry ? templateHeader(entry, catalog.detail(), catalog.basePath) : null;
    }),
    metadata: computed(() => {
      const entry = catalog.selected();
      return entry ? templateMetadata(entry, catalog.detail(), catalog.detailRead()) : null;
    }),
    personality: createTemplatePersonality(catalog),
    skills: computed(() => contents()?.skills ?? []),
    /** Workspace paths of scripts that stay off until the owner enables them. */
    scripts: computed(() => contents()?.scripts ?? []),
    integrations: computed(() =>
      (contents()?.integrations ?? []).map((item) =>
        templateIntegrationRow(item, catalog.pluginPresentation(item)),
      ),
    ),
    automations: computed(() =>
      (contents()?.automations ?? []).map((item) => ({
        item,
        name: item.name,
        description: automation.summary(item),
      })),
    ),
    automation,
  };
}

export type TemplateDetail = ReturnType<typeof createTemplateDetail>;

/** The open automation. It closes when the template shows other contents. */
export function createTemplateAutomationView(catalog: Pick<TemplatesCatalog, "detail">) {
  const summary = createTemplateAutomationSummary();
  const selected = signal<TemplateAutomation | null>(null);
  effect(() => {
    catalog.detail();
    untracked(() => selected.set(null));
  });
  return {
    summary,
    selected: selected.asReadonly(),
    open: (item: TemplateAutomation) => selected.set(item),
    close: () => selected.set(null),
  };
}
