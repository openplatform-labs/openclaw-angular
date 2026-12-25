import { computed, type Signal } from "@angular/core";
import { subtitleForRoute, titleForRoute } from "@ui/app-navigation.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { hasNativeBrowserBridge } from "@ui/app/native-browser-host.ts";
import { isBrowserPanelAvailable } from "@ui/app/panel-availability.ts";
import { localizedHintForPath } from "@ui/components/config-form.shared.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ConfigPageId } from "@ui/pages/config/config-sections.ts";
import { mcpSettingsSchema, readMcpAppsEnabled } from "@ui/pages/config/mcp-schema.ts";
import { memorySettingsSchema } from "@ui/pages/config/memory-schema.ts";
import { talkSettingsSchema } from "@ui/pages/config/talk-schema.ts";
import type { SettingIdentifier } from "../../../shared/settings-kit/row-inputs";
import type { ConfigEditorInput } from "../editor/config-editor";
import { readToolWorkflows, type ToolWorkflows } from "../editor/tool-workflows";
import type { ConfigPageRoute, ConfigPageState } from "./config-page-state";

registerEnglishCatalog(registerRouteSubtitlesEnglish);

export type ConfigPageHeader = {
  readonly title: string;
  readonly subtitle: string;
  /** Address of the documentation behind "Learn more". */
  readonly learnMoreUrl: string | null;
};

const DOCS: Partial<Record<ConfigPageId, string>> = {
  appearance: "https://docs.openclaw.ai/web/control-ui",
  mcp: "https://docs.openclaw.ai/tools/mcp",
  security: "https://docs.openclaw.ai/gateway/security",
  talk: "https://docs.openclaw.ai/nodes/talk",
};

function pageHeader(pageId: ConfigPageId): ConfigPageHeader | null {
  if (pageId === "memory") {
    return null;
  }
  return {
    title: titleForRoute(pageId, t),
    subtitle:
      pageId === "talk"
        ? ""
        : pageId === "appearance"
          ? t("configView.appearance.intro")
          : pageId === "mcp" || pageId === "security"
            ? t(`subtitles.${pageId}`)
            : subtitleForRoute(pageId, t),
    learnMoreUrl: DOCS[pageId] ?? null,
  };
}

/** Pages with their own view. The others show the config editor alone. */
const OWN_VIEWS = ["updates", "memory", "talk", "mcp", "security"] as const;
export type ConfigPageKind = (typeof OWN_VIEWS)[number] | "editor";

export type ToggleRow = {
  /** Id for deep links to the row. */
  readonly setting: SettingIdentifier;
  readonly title: string;
  readonly description?: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly change: (enabled: boolean) => void;
};

/** A curated page part around the generated form of a section. */
export type ConfigSectionFrame = {
  readonly kind: "session-storage" | "meeting-capture";
  /** The generated form below it starts open. */
  readonly advancedExpanded: boolean;
};

export type ConfigPageView = {
  /** Null when the page brings its own header. */
  readonly header: Signal<ConfigPageHeader | null>;
  readonly kind: Signal<ConfigPageKind>;
  /** The configuration editor of the page, scoped to what the page shows of it. */
  readonly editor: Signal<ConfigEditorInput>;
  readonly frame: Signal<ConfigSectionFrame | null>;
  /** Rows above the generated form. */
  readonly toolWorkflows: Signal<ToolWorkflows | null>;
  readonly browserLinks: Signal<ToggleRow | null>;
  readonly mcpApps: Signal<ToggleRow>;
  /** The updates page starts with its whole history. */
  readonly fullHistory: Signal<boolean>;
  /** The setting that the address points to. */
  readonly linkedSetting: Signal<string | null>;
  readonly links: { readonly memoryPlugins: string; readonly memoryImport: string };
};

/** Which parts a config page shows. Port of the page component of ui/src/pages/config. */
export function createConfigPageView(
  context: ApplicationContext,
  state: ConfigPageState,
  route: () => ConfigPageRoute,
): ConfigPageView {
  const pageId = computed(() => route().pageId);
  const routeData = computed(() => route().routeData);
  const config = state.configProps;
  const kind = computed<ConfigPageKind>(
    () => OWN_VIEWS.find((view) => view === pageId()) ?? "editor",
  );
  const schema = computed(() => config().schema);
  const scopedSchema = computed(() => {
    switch (pageId()) {
      case "memory":
        return memorySettingsSchema(schema());
      case "talk":
        return talkSettingsSchema(schema());
      case "mcp":
        return mcpSettingsSchema(schema());
      default:
        return schema();
    }
  });

  const embedded = (section: "memory" | "talk"): ConfigEditorInput => {
    const props = config();
    const voice = "talk.realtime.speakerVoiceId";
    return {
      ...props,
      schema: scopedSchema(),
      uiHints:
        section === "talk"
          ? { ...props.uiHints, [voice]: { ...props.uiHints[voice], advanced: false } }
          : props.uiHints,
      activeSection: section,
      activeSubsection: null,
      showModeToggle: false,
      embeddedEditor: true,
      navRootLabel: t(section === "talk" ? "tabs.talk" : "tabs.memory"),
    };
  };

  const editor = computed((): ConfigEditorInput => {
    const props = config();
    const page = pageId();
    switch (page) {
      case "memory":
      case "talk":
        return embedded(page);
      case "mcp":
        return {
          ...props,
          schema: scopedSchema(),
          activeSection: "mcp",
          activeSubsection: null,
          showModeToggle: false,
          showSectionDocs: false,
          embeddedEditor: true,
          navRootLabel: "MCP",
          sectionTitle: t("mcpPage.settings"),
        };
      case "security":
        return {
          ...props,
          activeSection: null,
          activeSubsection: null,
          settingsLayout: "stack",
          embeddedEditor: true,
        };
      default:
        return page === "advanced" || (page === "ai-agents" && props.activeSection === "agents")
          ? { ...props, progressive: !routeData()?.targetBlockId }
          : props;
    }
  });

  const frame = computed((): ConfigSectionFrame | null => {
    const { activeSection, forceAdvancedSection } = config();
    const advancedExpanded = (section: string) =>
      forceAdvancedSection === section ||
      routeData()?.targetBlockId === `config-section-${section}`;
    if (pageId() === "communications" && activeSection === "transcripts") {
      return { kind: "meeting-capture", advancedExpanded: advancedExpanded("transcripts") };
    }
    return pageId() === "ai-agents" && activeSection === "session"
      ? { kind: "session-storage", advancedExpanded: advancedExpanded("session") }
      : null;
  });

  return {
    header: computed(() => pageHeader(pageId())),
    kind,
    editor,
    frame,
    toolWorkflows: computed(() => {
      const { activeSection, formValue, onFormPatch } = config();
      return pageId() === "ai-agents" && activeSection === "tools"
        ? readToolWorkflows({
            config: formValue,
            disabled: state.mutationDisabled() || !formValue,
            patch: onFormPatch,
          })
        : null;
    }),
    browserLinks: computed(() => {
      const { activeSection, openLinksInControlUiBrowser, onAppearanceChange } = config();
      return activeSection === "browser" &&
        isBrowserPanelAvailable(context.gateway.snapshot) &&
        !hasNativeBrowserBridge()
        ? {
            setting: "local.openLinksInControlUiBrowser",
            title: t("browserLinkPreferences.openInControlUi"),
            checked: openLinksInControlUiBrowser,
            disabled: false,
            change: (enabled) => onAppearanceChange({ openLinksInControlUiBrowser: enabled }),
          }
        : null;
    }),
    mcpApps: computed(() => {
      const props = config();
      return {
        setting: "mcp.apps.enabled",
        title: t("mcpPage.apps"),
        description: localizedHintForPath(["mcp", "apps", "enabled"], props.uiHints)?.help,
        checked: readMcpAppsEnabled(props.formValue),
        disabled:
          props.loading ||
          props.saving ||
          props.applying ||
          props.updating ||
          !props.formValue ||
          props.mutationAllowed === false,
        change: (enabled) => props.onFormPatch(["mcp", "apps", "enabled"], enabled),
      };
    }),
    fullHistory: computed(() => routeData()?.tab === "history"),
    linkedSetting: computed(() => routeData()?.targetBlockId ?? null),
    links: {
      memoryPlugins: `${pathForRoute("plugins", context.basePath)}?category=memory`,
      memoryImport: pathForRoute("memory-import", context.basePath),
    },
  };
}
