import {
  flattenConfigLeafFields,
  type ConfigLeafField,
} from "@ui/components/config-form.leaf-fields.ts";
import { resolveConfigObjectFields } from "@ui/components/config-form.node.collection.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { hintForPath, pathKey } from "@ui/components/config-form.shared.ts";
import type { JsonSchema } from "@ui/lib/config-form-utils.ts";
import type { ConfigPath, SearchPageStore } from "./search-page.store";

/** The settings of one object of the configuration, each with its whole name and on its own row. */
export function searchConfigFields(
  store: SearchPageStore,
  object: {
    readonly schema: JsonSchema | null | undefined;
    readonly path: ConfigPath;
    readonly value: unknown;
    readonly commit: (path: ConfigPath, value: unknown) => Promise<boolean>;
  },
): ConfigLeafField[] {
  if (!object.schema) return [];
  return resolveConfigObjectFields({
    schema: object.schema,
    value: object.value,
    path: object.path,
    hints: store.runtimeState().configUiHints,
    unsupported: store.schema().unsupported,
    disabled: !store.canEdit() || store.busy(),
    compact: true,
    commitOnBlur: true,
    rawAvailable: false,
    maskSensitive: true,
    secretFields: store.secretFields,
    onPatch: (path, value) => void object.commit(path, value),
    onRemove: (path) => void object.commit(path, undefined),
  }).fields.flatMap((field) => flattenConfigLeafFields(field, String(field.path.at(-1))));
}

/** What draws one of these settings as a row of the page. */
export function searchFieldParams(field: ConfigLeafField): ConfigNodeRenderParams {
  const { hints, label, path } = field;
  return {
    ...field,
    showLabel: true,
    contextLabel: undefined,
    hints: { ...hints, [pathKey(path)]: { ...hintForPath(path, hints), label } },
  };
}
