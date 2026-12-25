import { computed, inject, type Signal } from "@angular/core";
import { profilePresenceViewer, type PresenceViewer } from "@ui/lib/presence-users.ts";
import { profileDirectory } from "@ui/lib/profile-directory.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

/** Everybody the Gateway has a profile of, tracked for the component that asks. */
function injectProfileDirectory() {
  return projectOwner(
    profileDirectory(inject(APPLICATION_CONTEXT).gateway),
    (directory) => directory,
  );
}

/**
 * The person an address names, from who is connected and from the directory. The address may have
 * only the beginning of the id, which then has to fit one person alone.
 */
export function injectActivityProfileViewer(
  reference: () => string | null,
  online: () => ReadonlyMap<string, PresenceViewer>,
): Signal<PresenceViewer | undefined> {
  const directory = injectProfileDirectory();
  return computed(() => {
    const ref = reference();
    if (!ref) {
      return undefined;
    }
    const profiles = directory.read();
    const connected = online();
    let id = ref;
    if (/^[0-9a-f]{8,32}$/.test(ref) && !connected.has(ref) && !profiles.get(ref)) {
      const matches = new Set<string>();
      const candidates = [
        ...connected.keys(),
        ...(profiles.result?.profiles ?? []).map((profile) => profile.id),
      ];
      for (const candidate of candidates) {
        if (candidate.replaceAll("-", "").toLowerCase().startsWith(ref)) {
          matches.add(profiles.get(candidate)?.id ?? candidate);
        }
      }
      const [match] = matches;
      if (matches.size !== 1 || !match) {
        return undefined;
      }
      id = match;
    }
    const profile = profiles.get(id);
    return connected.get(profile?.id ?? id) ?? (profile && profilePresenceViewer(profile));
  });
}

/** What the directory says about a person. */
export function injectPersonProfile(personId: () => string | undefined) {
  const directory = injectProfileDirectory();
  return computed(() => {
    const id = personId();
    return id ? directory.read().get(id) : undefined;
  });
}
