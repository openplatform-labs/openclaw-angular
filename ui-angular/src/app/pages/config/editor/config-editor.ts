import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import type { ConfigUiHints } from "@ui/api/types.ts";
import { countSensitiveConfigValues, type JsonSchema } from "@ui/components/config-form.shared.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import type { ConfigSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isJson5Warm, warmJson5 } from "@ui/lib/json5-runtime.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { omitEditorOwnedConfigLeaves } from "@ui/pages/config/config-sections.ts";
import { rawSecretsLabel } from "@ui/pages/config/view-raw-secrets.ts";
import {
  configContextKey,
  isSensitivePathRevealed,
  resetConfigEphemeralState,
  toggleSensitivePathReveal,
  type ConfigFormMode,
} from "@ui/pages/config/view-state.ts";
import { createSettledRead } from "../../agents/state/settled-read";
import {
  CATEGORISED_KEYS,
  configAccordion,
  getChannelConfigGroups,
  SECTION_CATEGORIES,
  type AccordionGroup,
  type SectionCategory,
} from "../shell/config-navigation";
import type { ConfigPageProps } from "../shell/config-page-state";
import {
  createConfigReadState,
  type ConfigReadInput,
  type ConfigReadState,
} from "../shell/config-readiness";
import {
  asConfigSchema,
  configValueExistsAtPath,
  getConfigSchemaAnalysis,
  summarizeUnsupportedPaths,
  type UnsupportedPathSummary,
} from "../shell/config-schema";
import { createPageCommands } from "../shell/page-commands";
import { computeRawDiff, formatConfigDiffPath, renderRawDiffValue } from "./raw-diff";
import { readSetupSection, type SetupSection } from "./setup-section";

registerEnglishCatalog(registerSettingsEnglish);

type ConfigPath = Array<string | number>;

type EditorState =
  | "raw"
  | "originalRaw"
  | "rawAvailable"
  | "rawDraftPending"
  | "valid"
  | "issues"
  | "connected"
  | "loading"
  | "saving"
  | "applying"
  | "updating"
  | "mutationAllowed"
  | "openFileAllowed"
  | "schemaLoading"
  | "schemaRead"
  | "uiHints"
  | "formMode"
  | "formValue"
  | "viewState"
  | "secretFields"
  | "configPath"
  | "gatewayUrl"
  | "activeSection"
  | "activeSubsection"
  | "includeSections"
  | "excludeSections"
  | "includeVirtualSections"
  | "showModeToggle"
  | "showRootTab"
  | "showSectionDocs"
  | "navRootLabel"
  | "showAdvancedSettings"
  | "forceShowAdvanced"
  | "forceAdvancedSection";
type EditorCommands =
  | "onRawChange"
  | "onRawDiscard"
  | "onSave"
  | "onOpenFile"
  | "onFormPatch"
  | "onFormRemove"
  | "onFormModeChange"
  | "onSectionChange"
  | "onSubsectionChange"
  | "onAppearanceChange"
  | "onViewStateChange"
  | "onRetrySchema"
  | "presentationRetired";

/** What the editor needs of the page state, which embedded editors narrow or relabel. */
export type ConfigEditorInput = Pick<ConfigPageProps, EditorState | EditorCommands> &
  ConfigReadInput & {
    readonly schema: unknown;
    /** Sections as tabs, as a list that opens in place, or all below each other. */
    readonly settingsLayout?: "tabs" | "accordion" | "stack";
    /** Another view owns the page around this editor. */
    readonly embeddedEditor?: boolean;
    readonly sectionTitle?: string;
    /** Long forms may appear step by step. False when a link points to one setting. */
    readonly progressive?: boolean;
  };

export type SectionTab = {
  /** "root" stands for no section. */
  readonly value: string;
  readonly label: string;
  /** Id of the tab, which labels the panel. */
  readonly tabId: string;
};

export type FormModeOption = {
  readonly value: ConfigFormMode;
  readonly label: string;
  readonly disabled: boolean;
  /** Why the mode is unavailable, or what to know about it. */
  readonly title: string;
};

/** What the generated form needs. The view adds rows and headings of its own page. */
export type ConfigFormModel = {
  readonly schema: JsonSchema | null;
  readonly uiHints: ConfigUiHints;
  readonly value: Record<string, unknown> | null;
  readonly disabled: boolean;
  readonly embedded: boolean;
  readonly progressive: boolean;
  readonly rawAvailable: boolean;
  /** Headings around the form, which it does not repeat. */
  readonly repeatedHeadings: readonly (string | undefined)[];
  readonly unsupportedPaths: readonly string[];
  readonly activeSection: string | null;
  readonly showAdvanced: boolean;
  readonly forceAdvancedSection: string | null;
  /** False: advanced settings are always shown here. */
  readonly canHideAdvanced: boolean;
  readonly showSectionDocs: boolean;
  readonly sectionTitle: string | undefined;
  readonly secretFields: ConfigSecretFields;
  /** Shows the values of all fields. Only for environment variables, on request. */
  readonly revealSensitive: boolean;
};

export type SchemaState =
  | { readonly kind: "loading" }
  /** Without a schema there is no form. The message stays while the read is retried. */
  | { readonly kind: "error"; readonly message: string; readonly retrying: boolean }
  /** `message`: the last refresh failed, and the form still uses the schema before it. */
  | { readonly kind: "ready"; readonly message: string | null; readonly refreshing: boolean };

export type RawDiffRow = { readonly path: string; readonly from: string; readonly to: string };

export type RawEditorCommand = "save" | "discard" | "open";

export type RawEditorState = {
  readonly text: string;
  /** Null while secrets are hidden: the text is not shown then. */
  readonly visibleText: string | null;
  readonly editable: boolean;
  readonly changed: boolean;
  readonly secrets: {
    readonly count: number;
    readonly revealed: boolean;
    readonly label: string;
    /** Set while the secrets hide the text. */
    readonly notice: string | null;
  } | null;
  /** Null without changes. The rows are empty while closed, and when there is nothing to show. */
  readonly diff: { readonly open: boolean; readonly rows: readonly RawDiffRow[] } | null;
  readonly saving: boolean;
  readonly canSave: boolean;
  readonly canDiscard: boolean;
  /** Null when the gateway cannot open its file. */
  readonly open: { readonly enabled: boolean } | null;
};

export type ConfigEditorBody = "appearance" | "notifications" | "form" | "raw" | "none";

const VIRTUAL_SECTIONS: ReadonlySet<string> = new Set(["__appearance__", "__notifications__"]);
const ROOT_TAB = "root";

function sectionLabel(key: string): string {
  const name =
    key === "__appearance__" ? "theme" : key === "__notifications__" ? "notifications" : key;
  return t(`configView.sections.${name}`);
}

/** The form of one channel, or of what the channels share, picked by the subsection. */
function scopeChannels(
  scoped: JsonSchema | null,
  uiHints: ConfigUiHints,
  subsection: string | null,
) {
  const channels = scoped?.properties?.["channels"];
  if (!channels) {
    return { groups: [], group: undefined, schema: scoped };
  }
  const groups = getChannelConfigGroups(channels, uiHints);
  const group = groups.find(({ key }) => key === subsection) ?? groups[0];
  if (!group) {
    return { groups, group, schema: scoped };
  }
  const schema: JsonSchema = {
    ...scoped,
    properties: {
      ...scoped?.properties,
      channels: {
        ...channels,
        properties: Object.fromEntries(
          Object.entries(channels.properties ?? {}).filter(([key]) => group.keys.includes(key)),
        ),
        required: channels.required?.filter((key) => group.keys.includes(key)),
        additionalProperties: false,
      },
    },
  };
  return { groups, group, schema };
}

export type ConfigEditor = ReturnType<typeof createConfigEditor>;

/**
 * The configuration editor of the settings pages: sections, the generated form, and the raw file.
 * Port of ui/src/pages/config/view.tsx without its markup; needs an injection context.
 * `scrollToTop` runs when the contents change so much that the old scroll position means nothing.
 */
export function createConfigEditor(
  input: Signal<ConfigEditorInput>,
  scrollToTop: () => void = () => {},
) {
  const revision = signal(0);
  const refresh = () => {
    revision.update((value) => value + 1);
    untracked(input).onViewStateChange();
  };

  /** Reveals belong to one configuration: another file or gateway starts masked. */
  const view = computed(
    () => {
      revision();
      const props = input();
      const { viewState } = props;
      const contextKey = configContextKey(props);
      if (viewState.lastConfigContextKey !== contextKey) {
        resetConfigEphemeralState(viewState);
        viewState.lastConfigContextKey = contextKey;
      }
      return viewState;
    },
    { equal: () => false },
  );

  const schema = computed(() => asConfigSchema(input().schema));
  const includeKeys = computed(() => input().includeSections);
  const excludeKeys = computed(() => input().excludeSections);
  const included = computed(() => (includeKeys()?.length ? new Set(includeKeys()) : null));
  const excluded = computed(() => (excludeKeys()?.length ? new Set(excludeKeys()) : null));
  const analysis = computed(() => getConfigSchemaAnalysis(schema(), included(), excluded()));
  const activeSection = computed(() => input().activeSection);
  const activeSubsection = computed(() => input().activeSubsection);
  const uiHints = computed(() => input().uiHints);

  /** The schemas of the form, and of the setup, which has a section of its own. */
  const forms = computed(() => {
    const scoped = analysis().schema;
    const channels =
      activeSection() === "channels"
        ? scopeChannels(scoped, uiHints(), activeSubsection())
        : { groups: [], group: undefined, schema: scoped };
    const setup = channels.schema?.properties?.["wizard"];
    const base =
      channels.schema && setup
        ? {
            ...channels.schema,
            properties: Object.fromEntries(
              Object.entries(channels.schema.properties ?? {}).filter(([key]) => key !== "wizard"),
            ),
          }
        : channels.schema;
    return {
      channels,
      setup,
      editor: base && omitEditorOwnedConfigLeaves(base),
      showSetup: Boolean(setup && (!activeSection() || activeSection() === "wizard")),
    };
  });

  const rawAvailable = computed(() => input().rawAvailable);
  const showModeToggle = computed(() => input().showModeToggle);
  /** Edited text cannot be shown as a form until it is saved or discarded. */
  const rawDraftPending = computed(() => input().rawDraftPending && rawAvailable());
  const formMode = computed<ConfigFormMode>(() =>
    rawDraftPending() ? "raw" : showModeToggle() && rawAvailable() ? input().formMode : "form",
  );

  const categories = computed((): SectionCategory[] => {
    const present = analysis().schema?.properties ?? {};
    const only = included();
    const hidden = excluded();
    const { includeVirtualSections } = input();
    const available = (key: string) =>
      VIRTUAL_SECTIONS.has(key)
        ? includeVirtualSections && (key === "__appearance__" || only?.has(key) === true)
        : Object.hasOwn(present, key) || (key === "ui" && only?.has("__appearance__") === true);
    const known = SECTION_CATEGORIES.map((category) => ({
      id: category.id,
      label: t(`configView.categories.${category.id}`),
      sections: category.sections
        .filter((key) => available(key) && only?.has(key) !== false && !hidden?.has(key))
        .map((key) => ({ key, label: sectionLabel(key) })),
    })).filter((category) => category.sections.length > 0);
    const extras = Object.keys(present)
      .filter((key) => !CATEGORISED_KEYS.has(key))
      .map((key) => ({ key, label: key.charAt(0).toUpperCase() + key.slice(1) }));
    return extras.length > 0
      ? [...known, { id: "other", label: t("configView.categories.other"), sections: extras }]
      : known;
  });

  const tabs = computed((): readonly SectionTab[] => {
    const { settingsLayout, showRootTab, navRootLabel } = input();
    if (settingsLayout === "accordion" || settingsLayout === "stack") {
      return [];
    }
    const all = [
      ...(showRootTab ? [{ value: ROOT_TAB, label: navRootLabel ?? t("nav.settings") }] : []),
      ...categories().flatMap((category) =>
        category.sections.map(({ key, label }) => ({ value: key, label })),
      ),
    ];
    return all.length > 1
      ? all.map((tab) => ({ ...tab, tabId: `config-sections-tab-${tab.value}` }))
      : [];
  });
  const activeTab = computed(() => {
    const active = activeSection() ?? ROOT_TAB;
    return tabs().find((tab) => tab.value === active) ?? null;
  });

  /** Settings in the file that the form cannot edit. */
  const unsupportedActivePaths = computed(() => {
    const section = activeSection();
    const { formValue } = input();
    return analysis().unsupportedPaths.filter(
      (path) =>
        path !== "<root>" &&
        (!section || path === section || path.startsWith(`${section}.`)) &&
        configValueExistsAtPath(formValue, path),
    );
  });

  const busy = computed(() => {
    const { loading, saving, applying, updating } = input();
    return loading || saving || applying || updating;
  });
  const mutationAllowed = computed(() => input().mutationAllowed !== false);
  const formDisabled = computed(() => {
    const { schemaLoading, formValue } = input();
    return busy() || schemaLoading || !formValue || !mutationAllowed();
  });

  const accordion = computed((): readonly AccordionGroup[] | null =>
    input().settingsLayout === "accordion" ? configAccordion(categories(), activeSection()) : null,
  );
  const modeOptions = computed((): readonly FormModeOption[] | null => {
    if (!showModeToggle()) {
      return null;
    }
    const { schemaLoading, schema: received } = input();
    return [
      {
        value: "form",
        label: t("configView.form"),
        disabled: schemaLoading || !received || rawDraftPending(),
        title: rawDraftPending()
          ? t("configView.rawDraftPendingFormTitle")
          : unsupportedActivePaths().length > 0
            ? t("configView.formUnsafeTitle")
            : "",
      },
      {
        value: "raw",
        label: t("configView.raw"),
        disabled: !rawAvailable(),
        title: t(rawAvailable() ? "configView.rawTitle" : "configView.rawUnavailableTitle"),
      },
    ];
  });
  const channelPicker = computed(() => {
    const { groups, group } = forms().channels;
    return formMode() === "form" && group
      ? {
          value: group.key ?? "",
          options: groups.map(({ key, label }) => ({ value: key ?? "", label })),
        }
      : null;
  });
  const validityWarning = computed(() => input().valid === false && !view().validityDismissed);

  const displaySection = computed(() => VIRTUAL_SECTIONS.has(activeSection() ?? ""));
  const readiness: Signal<ConfigReadState> = createConfigReadState(input, displaySection);
  const body = computed((): ConfigEditorBody => {
    if (displaySection()) {
      return !input().includeVirtualSections
        ? "none"
        : activeSection() === "__appearance__"
          ? "appearance"
          : "notifications";
    }
    return formMode();
  });

  const schemaRead = createSettledRead(() => input().schemaRead);
  const schemaFailure = computed(() => {
    const { value, error } = schemaRead();
    return error === undefined ? (value?.ok === false ? value.error : null) : formatUiError(error);
  });
  /** The failure before the running read, which stays on screen until that read settles. */
  const shownSchemaFailure = signal<string | null>(null);
  effect(() => {
    if (!schemaRead().pending) {
      shownSchemaFailure.set(schemaFailure());
    }
  });
  const schemaState = computed((): SchemaState => {
    const { pending } = schemaRead();
    const failure = pending ? shownSchemaFailure() : schemaFailure();
    if (input().schema) {
      return { kind: "ready", message: failure, refreshing: pending };
    }
    return failure === null
      ? pending
        ? { kind: "loading" }
        : { kind: "ready", message: null, refreshing: false }
      : { kind: "error", message: formatUiError(new Error(failure)), retrying: pending };
  });

  const form = computed((): ConfigFormModel => {
    const props = input();
    return {
      schema: forms().editor,
      uiHints: uiHints(),
      value: props.formValue,
      disabled: formDisabled(),
      embedded: props.embeddedEditor === true || forms().showSetup,
      progressive: props.progressive === true,
      rawAvailable: rawAvailable(),
      repeatedHeadings: [props.navRootLabel, activeTab()?.label],
      unsupportedPaths: analysis().unsupportedPaths,
      activeSection: activeSection(),
      showAdvanced: props.forceShowAdvanced || props.showAdvancedSettings,
      forceAdvancedSection: props.forceAdvancedSection,
      canHideAdvanced: !props.forceShowAdvanced,
      showSectionDocs: props.showSectionDocs,
      sectionTitle: props.sectionTitle,
      secretFields: props.secretFields,
      revealSensitive: activeSection() === "env" && view().envRevealed,
    };
  });

  const setup = computed((): SetupSection | null => {
    const { setup: setupSchema, showSetup } = forms();
    const { formValue, forceAdvancedSection } = input();
    return showSetup && setupSchema
      ? readSetupSection({
          schema: setupSchema,
          formValue,
          uiHints: uiHints(),
          forceAdvancedSection,
          disabled: formDisabled(),
        })
      : null;
  });

  const commands = createPageCommands<RawEditorCommand>(() =>
    untracked(input).presentationRetired(),
  );
  const rawChanged = computed(() => {
    const { raw: text, originalRaw } = input();
    return formMode() === "raw" && text !== originalRaw;
  });
  const sensitiveCount = computed(() => {
    const { formValue } = input();
    return formMode() === "raw" ? countSensitiveConfigValues(formValue, [], uiHints()) : 0;
  });
  const rawDiff = computed((): RawEditorState["diff"] => {
    const viewState = view();
    if (!rawChanged()) {
      viewState.rawDiffOpen = false;
    }
    if (!viewState.rawDiffOpen) {
      viewState.rawDiffCache = undefined;
      return rawChanged() ? { open: false, rows: [] } : null;
    }
    const { originalRaw, raw: text } = input();
    const show = (path: string[], value: unknown) =>
      renderRawDiffValue(path, value, uiHints(), viewState.rawRevealed);
    return {
      open: true,
      rows: computeRawDiff(viewState, originalRaw, text).map(({ path, from, to }) => ({
        path: formatConfigDiffPath(path),
        from: show(path, from),
        to: show(path, to),
      })),
    };
  });
  const raw = computed((): RawEditorState => {
    const props = input();
    const revealed = view().rawRevealed;
    const count = sensitiveCount();
    const hidden = count > 0 && !revealed;
    const running = commands.running();
    const blocked = running !== null || busy();
    return {
      text: props.raw,
      visibleText: hidden ? null : props.raw,
      editable: !blocked && mutationAllowed(),
      changed: rawChanged(),
      secrets:
        count > 0
          ? {
              count,
              revealed,
              label: rawSecretsLabel(count, revealed, props.raw),
              notice: hidden
                ? t(
                    count === 1 ? "configView.sensitiveHidden" : "configView.sensitiveHiddenPlural",
                    { count: String(count) },
                  )
                : null,
            }
          : null,
      diff: rawDiff(),
      saving: running === "save" || props.saving,
      canSave: props.connected && mutationAllowed() && !blocked && rawChanged(),
      canDiscard: !blocked && rawChanged(),
      open: props.openFileAllowed === false ? null : { enabled: !blocked },
    };
  });

  effect(() => {
    const mode = formMode();
    const viewState = view();
    if (viewState.lastFormModeForScroll !== null && viewState.lastFormModeForScroll !== mode) {
      untracked(scrollToTop);
    }
    viewState.lastFormModeForScroll = mode;
  });
  effect(() => {
    if (formMode() === "raw" && !isJson5Warm()) {
      // Until the parser is there the diff is empty. A failure leaves it empty.
      warmJson5().then(refresh, () => undefined);
    }
  });

  const selectSection = (section: string | null) => {
    untracked(input).onSectionChange(section);
    scrollToTop();
  };

  return {
    /** Whether the configuration can be shown. The rest is for `kind: "ready"`. */
    readiness,
    body,
    /** The appearance settings also stand above the form of a page without a chosen section. */
    appearanceAboveForm: computed(
      () =>
        body() === "form" &&
        input().includeVirtualSections &&
        activeSection() === null &&
        included()?.has("__appearance__") === true,
    ),
    formMode,
    modeOptions,
    setFormMode(mode: ConfigFormMode): void {
      untracked(input).onFormModeChange(mode);
    },

    tabs,
    activeTab,
    selectTab(value: string): void {
      selectSection(value === ROOT_TAB ? null : value);
    },
    accordion,
    selectSection,
    /** Which channel the form shows. Null outside the channel settings. */
    channelPicker,
    selectChannel(key: string): void {
      untracked(input).onSubsectionChange(key || null);
      scrollToTop();
    },
    /** `aria-*` of the element with id `config-section-panel`. */
    panel: computed(() => ({
      role: tabs().length > 0 ? ("tabpanel" as const) : ("region" as const),
      labelledBy: tabs().length > 0 ? `config-sections-tab-${activeSection() ?? ROOT_TAB}` : null,
      label: tabs().length > 0 ? null : t("common.settingsSections"),
      busy: formMode() === "form" && input().schemaLoading,
    })),

    validityWarning,
    dismissValidityWarning(): void {
      untracked(view).validityDismissed = true;
      refresh();
    },
    /** Problems the gateway found in the file. */
    issues: computed(() => input().issues),

    schemaState,
    retrySchema(): void {
      untracked(input).onRetrySchema();
    },
    /** Null when the form can edit everything here, or there is no raw editor to offer. */
    unsupported: computed((): UnsupportedPathSummary | null =>
      unsupportedActivePaths().length > 0 && showModeToggle() && rawAvailable()
        ? summarizeUnsupportedPaths(unsupportedActivePaths())
        : null,
    ),
    /** Null when this editor offers no raw file. */
    openRaw: computed(() =>
      showModeToggle() && rawAvailable() ? () => untracked(input).onFormModeChange("raw") : null,
    ),
    form,
    setup,
    patch(path: ConfigPath, value: unknown): void {
      if (!untracked(formDisabled)) {
        untracked(input).onFormPatch(path, value);
      }
    },
    remove(path: ConfigPath): void {
      if (!untracked(formDisabled)) {
        untracked(input).onFormRemove(path);
      }
    },
    setAdvancedShown(shown: boolean): void {
      untracked(input).onAppearanceChange({ showAdvancedSettings: shown });
    },
    /** The button that shows environment variables. Null in other sections. */
    envReveal: computed(() =>
      activeSection() === "env"
        ? {
            revealed: view().envRevealed,
            label: t("configView.peek"),
            title: t(
              view().envRevealed ? "configView.hideEnvValues" : "configView.revealEnvValues",
            ),
          }
        : null,
    ),
    toggleEnvReveal(): void {
      const viewState = untracked(view);
      viewState.envRevealed = !viewState.envRevealed;
      refresh();
    },
    isSensitivePathRevealed: (path: ConfigPath): boolean => isSensitivePathRevealed(view(), path),
    toggleSensitivePath(path: ConfigPath): void {
      toggleSensitivePathReveal(untracked(view), path);
      refresh();
    },

    raw,
    setRaw(text: string): void {
      const { editable, visibleText } = untracked(raw);
      if (editable && visibleText !== null) {
        untracked(input).onRawChange(text);
      }
    },
    toggleRawReveal(): void {
      const viewState = untracked(view);
      viewState.rawRevealed = !viewState.rawRevealed;
      refresh();
    },
    setDiffOpen(open: boolean): void {
      const viewState = untracked(view);
      if (viewState.rawDiffOpen !== open) {
        viewState.rawDiffOpen = open;
        refresh();
      }
    },
    /** Does nothing while the state says that the command is not possible. */
    async run(command: RawEditorCommand): Promise<void> {
      const { canSave, canDiscard, open } = untracked(raw);
      const props = untracked(input);
      if (command === "save" ? canSave : command === "discard" ? canDiscard : open?.enabled) {
        await commands.run(command, () =>
          command === "save"
            ? props.onSave()
            : command === "discard"
              ? props.onRawDiscard()
              : props.onOpenFile(),
        );
      }
    },
  };
}
