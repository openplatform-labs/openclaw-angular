import { asNullableRecord, readStringField } from "@openclaw/normalization-core/record-coerce";
import { GENERATED_BUNDLED_CHANNEL_IDS } from "@openclaw-src/channels/bundled-channel-ids.generated.ts";
import { arrayItemSchema } from "@ui/components/config-form.array-items.ts";
import {
  arrayConstraintCandidates,
  arrayInputConstraints,
  canApplyArrayCandidate,
  configValuesEqual,
  defaultValue,
  isSupportedConfigValueValid,
  MAX_AUTO_ARRAY_DEFAULT_ITEMS,
  NO_SAFE_DEFAULT,
} from "@ui/components/config-form.constraints.ts";
import {
  type ConfigNodeRenderParams,
  getSensitiveRenderState,
} from "@ui/components/config-form.node.shared.ts";
import {
  hasConfigSearchCriteria,
  matchesNodeSelf,
  resolveConfigFieldMeta,
} from "@ui/components/config-form.search.ts";
import { configFieldId, type JsonSchema } from "@ui/components/config-form.shared.ts";
import { copyWithPathPatch } from "@ui/lib/config-form-utils.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ConfigArrayIdentity } from "./array-identity";
import type { CollectionDraft, CollectionDraftCommit } from "./config-collection-draft";
import { configRowCopy, schemaDefaultValueText } from "./field-copy";

const UNSET_SOURCE = Symbol("unset-array-source");

/** Everything the list needs to know about its value. Undefined when the schema has no items. */
export function resolveArrayContent(
  params: ConfigNodeRenderParams,
  rows: ConfigArrayIdentity,
  editEntry: (expected: unknown[], dispatch: () => boolean) => boolean,
) {
  const { schema, value, path, hints, disabled, onPatch, searchCriteria } = params;
  const showLabel = params.showLabel ?? true;
  const { label, help } = resolveConfigFieldMeta(path, schema, hints);
  const selfMatched =
    searchCriteria && hasConfigSearchCriteria(searchCriteria)
      ? matchesNodeSelf({ schema, path, hints, criteria: searchCriteria })
      : false;
  const isTuple = Array.isArray(schema.items);
  const itemsSchema = Array.isArray(schema.items) ? (schema.items[0] ?? {}) : schema.items;
  if (!itemsSchema) return undefined;

  const inherited = value === undefined && Array.isArray(schema.default);
  const arraySource: unknown[] | undefined = Array.isArray(value)
    ? value
    : Array.isArray(schema.default)
      ? schema.default
      : undefined;
  const items = arraySource ?? [];
  const keys = rows.read(items);
  const defaultText = getSensitiveRenderState({ ...params, value: items }).isRedacted
    ? undefined
    : schemaDefaultValueText(schema);
  const itemSchemaAt = (index: number): JsonSchema =>
    arrayItemSchema(schema, index) ?? (isTuple ? {} : itemsSchema);
  const patch = (next: unknown[], nextKeys: readonly symbol[]) =>
    rows.patch(next, nextKeys, (accepted) => onPatch(path, accepted));

  const { minItems, maxItems, uniqueItems } = arrayInputConstraints(schema);
  const atomicCandidate = wholeListCandidate(params, items, maxItems);
  const autoCandidate = uniqueItems
    ? undefined
    : appendedCandidate(schema, items, { minItems, maxItems }, itemSchemaAt);
  const canAppend = maxItems === undefined || items.length < maxItems;

  const draft: CollectionDraft = {
    schema: itemSchemaAt(items.length),
    label,
    disabled: disabled || !canAppend,
    identity: JSON.stringify(path.filter((segment) => typeof segment === "string")),
    sourceIdentity: arraySource ?? UNSET_SOURCE,
    existingValues: uniqueItems ? items : undefined,
    validateValue: (candidate) => {
      const next = [...items, candidate];
      return (
        (maxItems === undefined || next.length <= maxItems) &&
        (next.length < minItems || isSupportedConfigValueValid(schema, next))
      );
    },
  };

  return {
    items,
    keys,
    inherited,
    label,
    help,
    showLabel,
    showHeaderMeta: params.showHeaderMeta ?? showLabel,
    childSearchCriteria: selfMatched ? undefined : searchCriteria,
    defaultText,
    copy: configRowCopy({ label, help, context: params.helpContext, defaultValue: defaultText }),
    minItems,
    itemSchemaAt,
    canAdd: canAppend || atomicCandidate !== undefined,
    draftId: configFieldId(path, "array-draft"),
    draft,
    patch,

    patchItem(childPath: Array<string | number>, childValue: unknown): boolean {
      if (
        childPath.length <= path.length ||
        !path.every((segment, index) => segment === childPath[index])
      ) {
        return false;
      }
      const [index, ...itemPath] = childPath.slice(path.length);
      if (typeof index !== "number" || index < 0 || index >= items.length) return false;
      const next = [...items];
      if (itemPath.length === 0) {
        if (childValue === undefined) return false;
        next[index] = childValue;
      } else {
        const item = copyWithPathPatch(items[index], itemPath, childValue);
        if (!item.ok) return false;
        next[index] = item.value;
      }
      return (
        canApplyArrayCandidate(schema, items, next, true) &&
        editEntry(next, () => patch(next, keys))
      );
    },

    commitDraft(entry: CollectionDraftCommit): boolean {
      return patch([...items, entry.value], [...keys, Symbol("array-row")]);
    },

    /** Adds what the schema suggests. Without a safe suggestion a draft asks for the value. */
    add(openDraft: () => void): void {
      if (atomicCandidate) {
        if (onPatch(path, atomicCandidate) === false) openDraft();
      } else if (autoCandidate) {
        const added = autoCandidate.slice(items.length).map(() => Symbol("array-row"));
        if (!patch(autoCandidate, [...keys, ...added])) openDraft();
      } else {
        openDraft();
      }
    },
  };
}

export type ArrayContent = NonNullable<ReturnType<typeof resolveArrayContent>>;

/** A whole list that the schema prescribes, such as a `const`. */
function wholeListCandidate(
  { isRequired, schema, value }: ConfigNodeRenderParams,
  items: readonly unknown[],
  maxItems: number | undefined,
): unknown[] | undefined {
  const isValid = isSupportedConfigValueValid(schema, items);
  const candidate = arrayConstraintCandidates(schema).find(
    (list) =>
      isSupportedConfigValueValid(schema, list) &&
      (value === undefined ||
        !isValid ||
        (list.length > items.length &&
          items.every((entry, index) => configValuesEqual(entry, list[index])))),
  );
  if (candidate) return candidate;
  const mustBeEmpty =
    value === undefined && isRequired && maxItems === 0 && isSupportedConfigValueValid(schema, []);
  return mustBeEmpty ? [] : undefined;
}

/** The list with new default items, as many as it needs to reach its minimum. */
function appendedCandidate(
  schema: JsonSchema,
  items: readonly unknown[],
  { minItems, maxItems }: { minItems: number; maxItems: number | undefined },
  itemSchemaAt: (index: number) => JsonSchema,
): unknown[] | undefined {
  const missing = Math.max(1, minItems - items.length);
  const count = missing > MAX_AUTO_ARRAY_DEFAULT_ITEMS ? 1 : missing;
  const candidate = [...items];
  for (let offset = 0; offset < count; offset += 1) {
    const item = defaultValue(itemSchemaAt(items.length + offset));
    if (item === NO_SAFE_DEFAULT) return undefined;
    candidate.push(item);
  }
  return (maxItems === undefined || candidate.length <= maxItems) &&
    (candidate.length < minItems || isSupportedConfigValueValid(schema, candidate))
    ? candidate
    : undefined;
}

/** Names a route to an agent by its channel, because its number says nothing. */
export function bindingRowLabel(items: readonly unknown[], index: number): string {
  const label = bindingLabel(items[index]);
  const isDuplicate = items.some((item, other) => other !== index && bindingLabel(item) === label);
  return isDuplicate ? t("configForm.bindingDuplicate", { label, row: String(index + 1) }) : label;
}

function bindingLabel(value: unknown): string {
  const binding = asNullableRecord(value);
  const channelId = readStringField(asNullableRecord(binding?.["match"]), "channel")
    ?.trim()
    .toLowerCase();
  const isAcp = readStringField(binding, "type") === "acp";
  const kind = t(isAcp ? "configForm.bindingAcp" : "configForm.bindingRoute");
  const channel = channelId
    ? GENERATED_BUNDLED_CHANNEL_IDS.find(
        (entry) => entry.channelId === channelId || entry.aliases?.includes(channelId),
      )?.label
    : undefined;
  return channel ? t("configForm.bindingChannel", { channel, kind }) : kind;
}
