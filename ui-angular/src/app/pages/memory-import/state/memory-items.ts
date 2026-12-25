import type { MemoryMigrationItem, MemoryMigrationProviderPlan } from "@openclaw/gateway-protocol";
import { registerMemoryImportEnglish } from "@ui/i18n/locales/en-memory-import.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerMemoryImportEnglish);

export type MemoryCollection = {
  readonly id: string;
  readonly label: string;
  readonly items: readonly MemoryMigrationItem[];
};

export function detailString(item: MemoryMigrationItem, key: string): string | undefined {
  const value = item.details?.[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

/** What a choice of the person refers to. It stays the same when the plan is made again. */
export function collectionKey(item: MemoryMigrationItem): string {
  return detailString(item, "collectionId") ?? item.id;
}

export function groupMemoryItems(items: readonly MemoryMigrationItem[]): MemoryCollection[] {
  return [...Map.groupBy(items, collectionKey)]
    .map(([id, members]) => {
      const [first] = members;
      const label =
        first && (detailString(first, "collectionLabel") ?? detailString(first, "sourceLabel"));
      return { id, label: label ?? t("memoryImport.unknownCollection"), items: members };
    })
    .toSorted((left, right) => left.label.localeCompare(right.label));
}

export function memoryProviderLabel(provider: MemoryMigrationProviderPlan): string {
  return provider.providerId === "claude" ? t("memoryImport.claudeCode") : provider.label;
}

/** A text of this page with numbers in it. */
export function memoryText(key: string, numbers: Readonly<Record<string, number>>): string {
  const params = Object.entries(numbers).map(([name, value]) => [name, String(value)] as const);
  return t(`memoryImport.${key}`, Object.fromEntries(params));
}

export function memoryCount(
  key: "fileCount" | "backfill.processedDayCount",
  count: number,
): string {
  return memoryText(count === 1 ? `${key}One` : key, { count });
}

/** The name of a file, with its folder when the provider tells it. */
export function artifactLabel(item: MemoryMigrationItem): string {
  const relativePath = detailString(item, "relativePath");
  if (relativePath) {
    return relativePath;
  }
  const path = item.target ?? item.source ?? item.id;
  return path.split(/[\\/]/u).at(-1) ?? path;
}

/** Why a file cannot be copied, or "". */
export function conflictReason(item: MemoryMigrationItem): string {
  if (item.status !== "conflict") {
    return "";
  }
  switch (item.reason) {
    case "target exists":
      return t("memoryImport.destinationExists");
    case "target is not a regular file":
      return t("memoryImport.destinationNotFile");
    default:
      return formatUiExternalText(item.reason);
  }
}
