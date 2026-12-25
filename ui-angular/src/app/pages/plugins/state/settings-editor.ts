import { computed, linkedSignal } from "@angular/core";
import { analyzeConfigSchema } from "@ui/components/config-form.analyze.ts";
import { flattenConfigLeafFields } from "@ui/components/config-form.leaf-fields.ts";
import { resolveConfigObjectFields } from "@ui/components/config-form.node.collection.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { matchesNodeSearch, resolveConfigMapSearch } from "@ui/components/config-form.search.ts";
import { hintForPath, pathKey, schemaType } from "@ui/components/config-form.shared.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import type { ConfigSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import type { RuntimeConfigState } from "@ui/lib/config/config-state-model.ts";
import type { PluginsInspectResult } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  pluginAdvancedSchema,
  pluginConfigSchema,
  pluginEntryValue,
  pluginHostControlsSchema,
} from "@ui/pages/plugins/settings-model.ts";
import type { PluginSettingsField } from "./settings-types";

registerEnglishCatalog(registerPluginManagementEnglish);

export type PluginSettingsInput = {
  pluginId: string;
  connected: boolean;
  config: Pick<
    RuntimeConfigState,
    "configForm" | "configLoading" | "configSchema" | "configSchemaLoading" | "configUiHints"
  >;
  canEdit: boolean;
  secretFields?: ConfigSecretFields;
  /** Null until the plugin was inspected. */
  inspection: PluginsInspectResult | null;
  inspectionPending: boolean;
  onPatch: (path: Array<string | number>, value: unknown) => boolean | void;
};

type Section = { id: string; title: string; fields: PluginSettingsField[] };

const normalize = (value: string) => value.trim().toLocaleLowerCase().normalize("NFC");

function nodeOptions(input: Omit<PluginSettingsInput, "inspection" | "inspectionPending">) {
  const { canEdit, config, connected, onPatch, secretFields } = input;
  return {
    hints: config.configUiHints,
    disabled: !connected || !canEdit || config.configLoading,
    compact: true,
    commitOnBlur: true,
    maskSensitive: true,
    rawAvailable: false,
    secretFields,
    onPatch,
    onRemove: (path: Array<string | number>) => onPatch(path, undefined),
  };
}

function resolveObject(params: ConfigNodeRenderParams): {
  fields: ConfigNodeRenderParams[];
  additional?: ReturnType<typeof resolveConfigObjectFields>["additional"];
} {
  const { path, schema, unsupported } = params;
  return schemaType(schema) !== "object" ||
    schema.anyOf ||
    schema.oneOf ||
    schema.enum ||
    unsupported.has(pathKey(path))
    ? { fields: [params] }
    : resolveConfigObjectFields(params);
}

const leafFields = (fields: readonly ConfigNodeRenderParams[]): PluginSettingsField[] =>
  fields.flatMap((field) => flattenConfigLeafFields(field, String(field.path.at(-1))));

/** What the plugin may do in the host. The inspection says what applies while nothing is set. */
function permissionFields(
  params: ConfigNodeRenderParams,
  inspection: PluginsInspectResult,
): PluginSettingsField[] {
  return leafFields(resolveConfigObjectFields(params).fields).map((field) => {
    const key = field.path[4];
    if (
      field.path[3] !== "hooks" ||
      field.path.length !== 5 ||
      (key !== "allowPromptModification" && key !== "allowConversationAccess")
    ) {
      return field;
    }
    const text = key === "allowPromptModification" ? "promptContextAccess" : "conversationAccess";
    const grant = key === "allowPromptModification" ? "allowPromptInjection" : key;
    return {
      ...field,
      label: t(`pluginsPage.${text}`),
      help: t(`pluginsPage.${text}Description`),
      effectiveValue: inspection.grants.hooks[grant].effective,
    };
  });
}

/** The value that applies: the one set, the one the gateway reports, or the default. */
export function effectiveSettingValue(field: PluginSettingsField): unknown {
  return field.value === undefined ? (field.effectiveValue ?? field.schema.default) : field.value;
}

/** A required setting returns to its default; without one it cannot be reset. */
export function canResetSetting(field: PluginSettingsField): boolean {
  return (
    !field.disabled &&
    field.value !== undefined &&
    !(field.isRequired && field.schema.default === undefined)
  );
}

export function resetSetting(field: PluginSettingsField): void {
  if (canResetSetting(field)) {
    field.onPatch(field.path, field.isRequired ? structuredClone(field.schema.default) : undefined);
  }
}

type Permissions = { fields: PluginSettingsField[]; loading: boolean };

const fieldMatches = (search: string, field: PluginSettingsField, texts: (string | undefined)[]) =>
  !search ||
  matchesNodeSearch({ ...field, criteria: { text: search, tags: [] } }) ||
  normalize([...texts, field.label, field.help].join(" ")).includes(search);

/**
 * The settings in `params` by group, those that match the search. Their values may come from the
 * configuration or from a draft that is not complete yet.
 */
export function createPluginSettingsSections(input: {
  params: () => ConfigNodeRenderParams | null;
  query: () => string;
  permissions: () => Permissions | null;
  /** False until the plugin was inspected. */
  permissionsKnown: () => boolean;
}) {
  const { params, permissions } = input;
  const search = computed(() => normalize(input.query()));
  const object = computed(() => {
    const root = params();
    return root ? resolveObject(root) : null;
  });
  const groups = computed(() => {
    const root = params();
    return root
      ? (hintForPath(root.path, root.hints)?.groups ?? []).toSorted(
          (left, right) => (left.order ?? 0) - (right.order ?? 0),
        )
      : [];
  });
  const fields = computed(() =>
    leafFields(object()?.fields ?? []).filter((field) =>
      fieldMatches(search(), field, [
        field.path.slice(4).join("."),
        groups().find((group) => group.properties.includes(field.property))?.title,
      ]),
    ),
  );
  const sections = computed((): Section[] =>
    [
      ...groups().map(({ id, properties, title }) => ({
        id,
        title,
        fields: properties.flatMap((key) => fields().filter((field) => field.property === key)),
      })),
      {
        id: "__ungrouped",
        title: groups().length ? t("pluginsPage.editor.other") : "",
        fields: fields().filter(
          (field) => !groups().some((group) => group.properties.includes(field.property)),
        ),
      },
    ].filter((section) => section.fields.length > 0),
  );
  const additional = computed(() => {
    const map = object()?.additional;
    if (!map) {
      return null;
    }
    const node = {
      ...map,
      searchCriteria: search() ? { text: search(), tags: [] } : undefined,
    };
    return resolveConfigMapSearch(node).visible ? node : null;
  });
  return {
    sections,
    /** Settings under names that the user chooses. */
    additional,
    /** Only a plugin with groups has a table of contents. */
    links: computed(() =>
      groups().length === 0
        ? []
        : [
            ...sections()
              .filter((section) => section.title)
              .map(({ id, title }) => ({ id, title })),
            ...(permissions()
              ? [{ id: "__permissions", title: t("pluginsPage.editor.permissions") }]
              : []),
          ],
    ),
    emptyText: computed(() =>
      params() &&
      sections().length === 0 &&
      !additional() &&
      !permissions() &&
      input.permissionsKnown()
        ? t(search() ? "pluginsPage.editor.noMatches" : "pluginsPage.editor.empty")
        : null,
    ),
  };
}

/** The settings of one plugin, by group and searchable. */
export function createPluginSettingsEditor(input: () => PluginSettingsInput) {
  const view = computed(input);
  const pluginId = computed(() => view().pluginId);
  const query = linkedSignal<string, string>({ source: pluginId, computation: () => "" });
  const search = computed(() => normalize(query()));
  const rawSchema = computed(() => view().config.configSchema);
  const analysis = computed(() => analyzeConfigSchema(rawSchema()));

  const params = computed((): ConfigNodeRenderParams | null => {
    const { config, pluginId: id } = view();
    const schema = pluginConfigSchema(analysis().schema, id);
    return schema && config.configForm && !config.configSchemaLoading
      ? {
          ...nodeOptions(view()),
          schema,
          value: pluginEntryValue(config.configForm, id)["config"],
          path: ["plugins", "entries", id, "config"],
          unsupported: new Set(analysis().unsupportedPaths),
        }
      : null;
  });
  const permissions = computed((): Permissions | null => {
    const { config, inspection, inspectionPending, pluginId: id } = view();
    if (!inspection) {
      return inspectionPending && !search() ? { fields: [], loading: true } : null;
    }
    const schema = pluginHostControlsSchema(analysis().schema, id);
    if (!schema || !config.configForm) {
      return null;
    }
    const shown = permissionFields(
      {
        ...nodeOptions(view()),
        schema,
        value: pluginEntryValue(config.configForm, id),
        path: ["plugins", "entries", id],
        unsupported: new Set(analysis().unsupportedPaths),
      },
      inspection,
    ).filter((field) => fieldMatches(search(), field, [t("pluginsPage.editor.permissions")]));
    return shown.length > 0 ? { fields: shown, loading: false } : null;
  });
  const permissionsKnown = computed(() => view().inspection !== null);

  return {
    query: query.asReadonly(),
    setQuery: (value: string) => query.set(value),
    loading: computed(() => {
      const { configForm, configLoading, configSchemaLoading } = view().config;
      return configSchemaLoading || (!configForm && configLoading);
    }),
    /** Null until the schema and the configuration are known. */
    params,
    permissions,
    permissionsKnown,
    ...createPluginSettingsSections({ params, query, permissions, permissionsKnown }),
  };
}

export type PluginSettingsEditor = ReturnType<typeof createPluginSettingsEditor>;

/** The settings of all plugins together: which are allowed, from where they load, and slots. */
export function createAdvancedPluginSettings(
  input: () => Omit<PluginSettingsInput, "pluginId" | "inspection" | "inspectionPending">,
) {
  const rawSchema = computed(() => input().config.configSchema);
  const analysis = computed(() => analyzeConfigSchema(rawSchema()));
  const schema = computed(() => pluginAdvancedSchema(analysis().schema));
  return computed((): ConfigNodeRenderParams | null => {
    const current = schema();
    const value = input().config.configForm;
    return current && value
      ? {
          ...nodeOptions({ ...input(), pluginId: "" }),
          compact: false,
          commitOnBlur: false,
          showLabel: false,
          disabled: !input().canEdit || input().config.configLoading,
          schema: current,
          value: value["plugins"] ?? {},
          path: ["plugins"],
          unsupported: new Set(analysis().unsupportedPaths),
        }
      : null;
  });
}
