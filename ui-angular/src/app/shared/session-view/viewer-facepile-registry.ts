import type { SessionParticipantIdentity } from "@openclaw/gateway-protocol/schema/session-participant";

/**
 * Substitute for ui/src/components/solid/viewer-facepile.tsx, which counts the facepiles on
 * screen. The sidebar republishes a presence change only for sessions whose viewers show.
 */

export const EMPTY_VIEWER_IDENTITIES: readonly SessionParticipantIdentity[] = Object.freeze([]);

const mounted = new Map<HTMLElement, () => string | undefined>();

/** The view that shows the viewers of a session calls this for its host while it is mounted. */
export function registerViewerFacepile(
  host: HTMLElement,
  sessionKey: () => string | undefined,
): () => void {
  mounted.set(host, sessionKey);
  return () => {
    if (mounted.get(host) === sessionKey) {
      mounted.delete(host);
    }
  };
}

export function mountedViewerSessionKeys(root: HTMLElement): ReadonlySet<string> {
  return new Set(
    [...mounted].flatMap(([host, sessionKey]) => (root.contains(host) ? [sessionKey() ?? ""] : [])),
  );
}
