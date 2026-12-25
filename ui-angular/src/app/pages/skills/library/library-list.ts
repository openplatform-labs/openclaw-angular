import type { SkillLibraryEntry, SkillsLibraryListResult } from "@openclaw/gateway-protocol";
import { foldSearchCase } from "@openclaw-src/shared/search-case.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { LibraryView } from "./library-state";

const fold = (text: string) => foldSearchCase(text).normalize("NFC");

/** The entries of a view that contain the words of the search. */
export function filterLibraryEntries(
  entries: readonly SkillLibraryEntry[],
  filter: { view: LibraryView | null; profileId: string | null; query: string },
): readonly SkillLibraryEntry[] {
  const search = fold(filter.query.trim());
  return entries.filter((entry) => {
    const { ownerProfileId, shared } = entry;
    const inView =
      filter.view === "mine"
        ? ownerProfileId === filter.profileId
        : filter.view !== "team" || shared || ownerProfileId === null;
    return (
      inView &&
      (!search ||
        fold(`${entry.slug} ${entry.name} ${entry.description} ${entry.ownerLabel}`).includes(
          search,
        ))
    );
  });
}

/** The views to choose from. None while there is nothing besides the skills of the workspace. */
export function libraryViews(
  list: SkillsLibraryListResult | null,
): { value: LibraryView; label: string }[] {
  if (
    !list ||
    !(list.multipleProfiles || list.entries.length > 0 || list.defaultTarget === "personal")
  ) {
    return [];
  }
  const team =
    list.multipleProfiles ||
    list.entries.some((entry) => entry.shared || entry.ownerProfileId === null);
  return [
    ...(list.profileId ? [{ value: "mine", label: t("skillLibrary.mine") } as const] : []),
    ...(team ? [{ value: "team", label: t("skillLibrary.team") } as const] : []),
    { value: "all", label: t("skillLibrary.all") },
    { value: "workspace", label: t("skillLibrary.inventory") },
  ];
}
