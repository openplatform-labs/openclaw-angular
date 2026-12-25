import type { SkillLibraryEntry } from "@openclaw/gateway-protocol";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import type { ClawHubSearchResult } from "@ui/lib/skills/clawhub-search.ts";
import { installedReference, linkedOwner } from "../installed/skill-status";
import type { SkillCategory } from "../state/skills-page-state";

/** One skill in discovery: installed, in a library, on ClawHub, or several of these at once. */
export type SkillDiscoveryEntry = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Searched, but only `byline` is shown. */
  readonly attribution: string;
  readonly byline: string;
  readonly skill?: SkillStatusEntry;
  readonly library?: SkillLibraryEntry;
  readonly remote?: ClawHubSearchResult;
};

export type SkillCatalog = {
  readonly installed: readonly SkillDiscoveryEntry[];
  /** In the order of ClawHub. A skill that is installed takes the place of its listing. */
  readonly remote: readonly SkillDiscoveryEntry[];
};

/** Each category shows this many skills before "View all". */
const PREVIEW_SIZE = 4;

function localEntries(
  skills: readonly SkillStatusEntry[],
  libraries: readonly SkillLibraryEntry[],
): SkillDiscoveryEntry[] {
  // A library skill is in the inventory too, under the name of its command.
  const commands = new Map<string, SkillStatusEntry | undefined>(
    libraries.map((entry) => [entry.name, undefined]),
  );
  const local: SkillDiscoveryEntry[] = [];
  for (const skill of skills) {
    if (skill.source === "openclaw-library" && commands.has(skill.name)) {
      if (!commands.get(skill.name)) {
        commands.set(skill.name, skill);
      }
      continue;
    }
    const attribution = installedReference(skill) ?? skill.source;
    local.push({
      id: `local:${skill.skillKey}`,
      name: skill.name,
      description: skill.description,
      attribution,
      byline: linkedOwner(skill) ?? attribution,
      skill,
    });
  }
  const library = libraries
    .filter((entry) => !entry.removed)
    .map((entry): SkillDiscoveryEntry => ({
      id: `library:${entry.skillId}`,
      name: entry.slug,
      description: entry.description,
      attribution: entry.ownerLabel,
      byline: entry.ownerLabel,
      library: entry,
      skill: commands.get(entry.name),
    }));
  return [...library, ...local];
}

/** Puts the installed skills, the library and what ClawHub found together, each skill once. */
export function skillCatalog(
  skills: readonly SkillStatusEntry[],
  libraries: readonly SkillLibraryEntry[],
  results: readonly ClawHubSearchResult[],
): SkillCatalog {
  const remote: SkillDiscoveryEntry[] = [];
  const places = new Map<string, number>();
  for (const result of results) {
    const { installRef } = result;
    const identity = `${result.registry}\n${installRef}`;
    if (places.has(identity)) {
      continue;
    }
    places.set(identity, remote.length);
    remote.push({
      id: `remote:${installRef}`,
      name: result.displayName,
      description: result.summary ?? "",
      attribution: installRef,
      byline: result.ownerHandle ? `@${result.ownerHandle}` : installRef,
      remote: result,
    });
  }
  const installed = localEntries(skills, libraries).map((entry) => {
    const link = entry.skill?.clawhub;
    const reference = entry.skill && link?.valid ? installedReference(entry.skill) : null;
    const identity = link?.valid && reference !== null ? `${link.registry}\n${reference}` : "";
    const place = places.get(identity);
    if (place === undefined) {
      return entry;
    }
    places.delete(identity);
    const listed = { ...entry, remote: remote[place]?.remote };
    remote[place] = listed;
    return listed;
  });
  return { installed, remote };
}

/** What is installed and matches the search. ClawHub's own matches always stay. */
export function searchInstalled(
  installed: readonly SkillDiscoveryEntry[],
  query: string,
): readonly SkillDiscoveryEntry[] {
  const fold = (text: string) => text.toLowerCase().normalize("NFC");
  const text = fold(query.trim());
  return installed.filter(
    (entry) =>
      entry.remote ||
      !text ||
      fold(`${entry.name} ${entry.description} ${entry.attribution}`).includes(text),
  );
}

export type SkillShelves = {
  readonly shelves: readonly {
    readonly category: SkillCategory;
    readonly entries: readonly SkillDiscoveryEntry[];
  }[];
  readonly ungrouped: readonly SkillDiscoveryEntry[];
};

/** The first skills of each category. Skills without a known category stay in one list. */
export function groupByCategory(
  entries: readonly SkillDiscoveryEntry[],
  categories: readonly SkillCategory[],
): SkillShelves {
  if (categories.length === 0 || entries.length === 0) {
    return { shelves: [], ungrouped: entries };
  }
  const shelves = new Map(
    categories.map((category) => [
      category.slug,
      { category, entries: new Array<SkillDiscoveryEntry>() },
    ]),
  );
  const ungrouped: SkillDiscoveryEntry[] = [];
  for (const entry of entries) {
    const matching = [...new Set(entry.remote?.categories)].flatMap((slug) => {
      const shelf = shelves.get(slug);
      return shelf ? [shelf] : [];
    });
    if (matching.length === 0) {
      ungrouped.push(entry);
    }
    for (const shelf of matching) {
      if (shelf.entries.length < PREVIEW_SIZE) {
        shelf.entries.push(entry);
      }
    }
  }
  return {
    shelves: [...shelves.values()].filter((shelf) => shelf.entries.length > 0),
    ungrouped,
  };
}
