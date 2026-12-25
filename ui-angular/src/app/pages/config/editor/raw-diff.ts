import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { sliceUtf16Safe, truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { isSensitiveConfigPath } from "@openclaw-src/config/sensitive-paths.js";
import type { ConfigUiHints } from "@ui/api/types.ts";
import { hasSensitiveConfigData, hintForPath } from "@ui/components/config-form.shared.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { isJson5Warm, parseJson5Text } from "@ui/lib/json5-runtime.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  ConfigDiffEntry,
  ConfigDiffPath,
  ConfigViewState,
} from "@ui/pages/config/view-state.ts";
import { splitTail } from "../../../shared/ui/middle-truncated";

registerEnglishCatalog(registerSettingsEnglish);

const MAX_DEPTH = 64;
const MAX_NODES = 20_000;
const MAX_CHANGES = 1_000;
const MAX_ARRAY_COMPARE_ITEMS = 2_000;
const MAX_RAW_CHARS = 200_000;
const MAX_VALUE_CHARS = 40;

export function formatConfigDiffPath(path: ConfigDiffPath): string {
  return path.length > 0 ? path.join(".") : t("configView.root");
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Arrays are compared as a whole. What the limits leave unread counts as changed inside arrays. */
function computeDiff(
  original: Record<string, unknown>,
  current: Record<string, unknown>,
): ConfigDiffEntry[] {
  const changes: ConfigDiffEntry[] = [];
  let visited = 0;

  function arrayValuesDiffer(from: unknown[], to: unknown[], depth: number): boolean {
    if (from.length !== to.length || from.length > MAX_ARRAY_COMPARE_ITEMS) {
      return true;
    }
    return from.some((value, index) => compare(value, to[index], null, depth + 1));
  }

  /** Records changes below `path`. With a null path it only answers whether the values differ. */
  function compare(
    from: unknown,
    to: unknown,
    path: ConfigDiffPath | null,
    depth: number,
  ): boolean {
    visited += 1;
    if (visited > MAX_NODES || depth > MAX_DEPTH) {
      return path === null;
    }
    if ((path !== null && changes.length >= MAX_CHANGES) || from === to) {
      return false;
    }
    let differs = true;
    if (isObject(from) && isObject(to)) {
      if (Array.isArray(from) || Array.isArray(to)) {
        differs =
          !Array.isArray(from) || !Array.isArray(to) || arrayValuesDiffer(from, to, depth + 1);
      } else {
        const fromKeys = Object.keys(from);
        const toKeys = Object.keys(to);
        if (path === null) {
          return (
            fromKeys.length !== toKeys.length ||
            fromKeys.some(
              (key) => !Object.hasOwn(to, key) || compare(from[key], to[key], null, depth + 2),
            )
          );
        }
        for (const key of new Set([...fromKeys, ...toKeys])) {
          compare(from[key], to[key], [...path, key], depth + 1);
        }
        return false;
      }
    }
    if (differs && path !== null && changes.length < MAX_CHANGES) {
      changes.push({ path, from, to });
    }
    return differs;
  }

  compare(original, current, [], 0);
  return changes;
}

/** Empty when the text cannot be read, is too long, or the JSON5 parser is still loading. */
export function computeRawDiff(
  viewState: ConfigViewState,
  original: string,
  current: string,
): ConfigDiffEntry[] {
  const cached = viewState.rawDiffCache;
  if (cached?.original === original && cached.current === current) {
    return cached.diff;
  }
  const remember = (diff: ConfigDiffEntry[]) => {
    viewState.rawDiffCache = { original, current, diff };
    return diff;
  };
  if (original.length > MAX_RAW_CHARS || current.length > MAX_RAW_CHARS) {
    return remember([]);
  }
  try {
    const from = asNullableRecord(parseJson5Text(original));
    const to = asNullableRecord(parseJson5Text(current));
    return remember(from && to ? computeDiff(from, to) : []);
  } catch {
    return isJson5Warm() ? remember([]) : [];
  }
}

function truncateValue(value: unknown, isLogFile: boolean): string {
  if (Array.isArray(value)) {
    return t(value.length === 1 ? "configView.itemCount" : "configView.itemCountPlural", {
      count: String(value.length),
    });
  }
  let text: string;
  try {
    const json: string | undefined = JSON.stringify(value);
    text = json ?? String(value);
  } catch {
    text = String(value);
  }
  if (text.length <= MAX_VALUE_CHARS) {
    return text;
  }
  if (isLogFile && typeof value === "string") {
    const tail = sliceUtf16Safe(splitTail(text, 2).tail, -25);
    return `${truncateUtf16Safe(text, MAX_VALUE_CHARS - tail.length - 1)}…${tail}`;
  }
  return `${truncateUtf16Safe(text, MAX_VALUE_CHARS - 3)}...`;
}

function hasSensitiveHint(path: ConfigDiffPath, uiHints: ConfigUiHints): boolean {
  return Object.entries(uiHints).some(([hintKey, hint]) => {
    const segments = hintKey.split(".");
    return (
      Boolean(hint.sensitive) &&
      segments.length === path.length &&
      segments.every((segment, index) => segment === "*" || segment === path[index])
    );
  });
}

function isSensitiveDiffPath(path: ConfigDiffPath, uiHints: ConfigUiHints): boolean {
  return path.some((_segment, index) => {
    const prefix = path.slice(0, index + 1);
    return (
      hintForPath(prefix, uiHints)?.sensitive === true ||
      hasSensitiveHint(prefix, uiHints) ||
      isSensitiveConfigPath(formatConfigDiffPath(prefix))
    );
  });
}

export function renderRawDiffValue(
  path: ConfigDiffPath,
  value: unknown,
  uiHints: ConfigUiHints,
  rawRevealed: boolean,
): string {
  const sensitive =
    value != null &&
    (isSensitiveDiffPath(path, uiHints) || hasSensitiveConfigData(value, path, uiHints));
  if (!rawRevealed && sensitive) {
    return t("configForm.redactedPlaceholder");
  }
  const isLogFile = !sensitive && path.length === 2 && path[0] === "logging" && path[1] === "file";
  return truncateValue(value, isLogFile);
}
