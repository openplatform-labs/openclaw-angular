import { isRecord } from "@openclaw/normalization-core/record-coerce";
import {
  analyzeConfigSchema,
  type ConfigSchemaAnalysis,
} from "@ui/components/config-form.analyze.ts";
import { schemaType, type JsonSchema } from "@ui/components/config-form.shared.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { omitCuratedOwnedConfigLeaves } from "@ui/pages/config/config-sections.ts";

export function asConfigSchema(value: unknown): JsonSchema | null {
  if (!isRecord(value)) {
    return null;
  }
  // SAFETY: the schema comes from config.schema; the check above excludes non-object payloads.
  return value as JsonSchema;
}

/** The schema without the leaves that have their own controls elsewhere. */
export function visibleConfigSchema(
  value: unknown,
  openclawIdEnabled: boolean | undefined,
): unknown {
  const schema = asConfigSchema(value);
  return schema ? omitCuratedOwnedConfigLeaves(schema, "", openclawIdEnabled) : value;
}

export function getConfigSchemaAnalysis(
  schema: JsonSchema | null,
  include?: ReadonlySet<string> | null,
  exclude?: ReadonlySet<string> | null,
): ConfigSchemaAnalysis {
  let scopedSchema = schema;
  if (schema && schemaType(schema) === "object" && schema.properties) {
    const properties: Record<string, JsonSchema> = {};
    for (const [key, property] of Object.entries(schema.properties)) {
      if (property && (!include?.size || include.has(key)) && !exclude?.has(key)) {
        properties[key] = property;
      }
    }
    scopedSchema = { ...schema, properties };
  }
  return analyzeConfigSchema(scopedSchema);
}

/** `pathString` is a path of the schema analysis: dots between segments, `*` for any key. */
export function configValueExistsAtPath(
  value: Record<string, unknown> | null,
  pathString: string,
): boolean {
  if (!value || pathString === "<root>") {
    return false;
  }
  const segments = pathString.split(".");
  const visit = (current: unknown, index: number): boolean => {
    if (index === segments.length) {
      return current !== undefined;
    }
    if (current === null || typeof current !== "object") {
      return false;
    }
    const segment = segments[index];
    if (segment === "*") {
      return Object.values(current).some((entry) => visit(entry, index + 1));
    }
    if (!segment || !Object.hasOwn(current, segment)) {
      return false;
    }
    return visit(Reflect.get(current, segment), index + 1);
  };
  return visit(value, 0);
}

const SHOWN_UNSUPPORTED_PATHS = 3;
const PATHS_MARKER = "__OPENCLAW_CONFIG_PATHS__";

export type UnsupportedPathSummary = {
  /** Text before and after the paths, which belong in `<code>`, separated by commas. */
  readonly before: string;
  readonly paths: readonly string[];
  readonly after: string;
  readonly more: string | null;
};

export function summarizeUnsupportedPaths(paths: readonly string[]): UnsupportedPathSummary {
  const key =
    paths.length === 1 ? "configView.formUnsafeCount" : "configView.formUnsafeCountPlural";
  const [before = "", after = ""] = t(key, {
    count: String(paths.length),
    paths: PATHS_MARKER,
  }).split(PATHS_MARKER);
  const hidden = paths.length - SHOWN_UNSUPPORTED_PATHS;
  return {
    before,
    paths: paths.slice(0, SHOWN_UNSUPPORTED_PATHS),
    after,
    more: hidden > 0 ? t("configView.formUnsafeMore", { count: String(hidden) }) : null,
  };
}
