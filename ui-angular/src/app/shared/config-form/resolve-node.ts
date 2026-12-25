import {
  configEnumOptionLabel,
  type ConfigNodeRenderParams,
  isAnySchema,
  isSecretRefObject,
} from "@ui/components/config-form.node.shared.ts";
import {
  hintForPath,
  type JsonSchema,
  pathKey,
  schemaType,
} from "@ui/components/config-form.shared.ts";
import { objectFormOfUnion } from "@ui/lib/config-form-utils.ts";

const SEGMENTED_MAX_OPTIONS = 3;
const SEGMENTED_MAX_LABEL_CHARS = 12;

/** Which control edits a value. `segmented` and `select` offer `options`. */
export type ResolvedNode = {
  readonly schema: JsonSchema;
  /** A text stands for an object with one field. */
  readonly shorthandObject?: boolean;
} & (
  | { readonly kind: "segmented" | "select"; readonly options: readonly unknown[] }
  | { readonly kind: "text"; readonly inputType: "text" | "number" }
  | { readonly kind: "object" | "array" | "boolean" | "number" | "json" | "unsupported" }
);

export function resolveNode(schema: JsonSchema, params: ConfigNodeRenderParams): ResolvedNode {
  if (schema.anyOf || schema.oneOf) return resolveUnion(schema, params);
  if (schema.enum) {
    const nullable = Boolean(schema.nullable && schema.enumIncludesNull);
    return resolveOptions(schema, schema.enum, nullable, params);
  }
  const type = schemaType(schema);
  switch (type) {
    case "object":
    case "array":
    case "boolean":
      return { schema, kind: type };
    case "number":
    case "integer":
      return { schema, kind: "number" };
    case "string":
      return { schema, kind: "text", inputType: "text" };
    default:
      return { schema, kind: isAnySchema(schema) ? "json" : "unsupported" };
  }
}

function resolveUnion(schema: JsonSchema, params: ConfigNodeRenderParams): ResolvedNode {
  const { maskSensitive, value } = params;
  const variants = (schema.anyOf ?? schema.oneOf ?? []).filter(
    ({ type }) => !(type === "null" || (Array.isArray(type) && type.includes("null"))),
  );
  const [first] = variants;
  if (variants.length === 1 && first) return resolveNode(first, params);

  const literals = variants.map((variant) =>
    variant.const !== undefined
      ? variant.const
      : variant.enum?.length === 1
        ? variant.enum[0]
        : undefined,
  );
  if (literals.length > 0 && literals.every((literal) => literal !== undefined)) {
    return resolveOptions(schema, literals, false, params);
  }

  const types = new Set(
    variants.flatMap((variant) => {
      const type = schemaType(variant);
      return type ? [type === "integer" ? "number" : type] : [];
    }),
  );
  if (
    maskSensitive === true &&
    Array.isArray(schema.type) &&
    types.size === 2 &&
    types.has("string") &&
    types.has("object") &&
    (value === undefined || typeof value === "string" || isSecretRefObject(value))
  ) {
    return { schema, kind: "text", inputType: "text" };
  }
  if ([...types].every((type) => ["string", "number", "boolean"].includes(type))) {
    if (types.has("boolean") && types.size === 1) {
      return {
        schema: { ...schema, type: "boolean", anyOf: undefined, oneOf: undefined },
        kind: "boolean",
      };
    }
    if (types.has("string") || types.has("number")) {
      return { schema, kind: "text", inputType: types.has("string") ? "text" : "number" };
    }
  }
  const objectForm = objectFormOfUnion(schema);
  if (
    objectForm &&
    (value === undefined ||
      typeof value === "string" ||
      (typeof value === "object" && value !== null && !Array.isArray(value)))
  ) {
    return {
      schema: { ...schema, ...objectForm, anyOf: undefined, oneOf: undefined },
      kind: "object",
      shorthandObject: true,
    };
  }
  return { schema, kind: "json" };
}

/** Few short values stand side by side, unless "no value" is a choice as well. */
function resolveOptions(
  schema: JsonSchema,
  options: readonly unknown[],
  nullable: boolean,
  { hints, path }: ConfigNodeRenderParams,
): ResolvedNode {
  const fits =
    options.length <= SEGMENTED_MAX_OPTIONS &&
    options.every(
      (option) => configEnumOptionLabel(option, options).length <= SEGMENTED_MAX_LABEL_CHARS,
    );
  const inheritsUnknownDefault =
    schema.default === undefined && hintForPath(path, hints)?.inheritedDefault === true;
  return {
    schema,
    kind: fits && !nullable && !inheritsUnknownDefault ? "segmented" : "select",
    options,
  };
}

/** Whether the analysis of the schema found nothing that could edit the value at this path. */
export function isUnsupportedPath(
  unsupported: ReadonlySet<string>,
  path: Array<string | number>,
): boolean {
  if (unsupported.has(pathKey(path))) return true;
  return [...unsupported].some((pattern) => {
    const segments = pattern.split(".");
    return (
      pattern.includes("*") &&
      segments.length === path.length &&
      segments.every((segment, index) => segment === "*" || segment === String(path[index]))
    );
  });
}
