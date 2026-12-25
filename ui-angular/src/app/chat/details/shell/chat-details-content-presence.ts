import { Directive, inject, InjectionToken, DestroyRef } from "@angular/core";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";

// Substitute for ui/src/pages/chat/components/chat-details-content-presence.ts, which imports
// solid-js. The two functions are the same.

/** The session runs, or can run, on a computer that the details show. */
export function hasDesktopDetailsMachine(chat: ChatDetailsProps | undefined): boolean {
  const placement = chat?.selectedSession?.placement;
  return Boolean(
    chat?.environment?.placement ||
    (placement &&
      placement.state !== "local" &&
      placement.state !== "requested" &&
      placement.state !== "reclaimed" &&
      placement.environmentId),
  );
}

/** Something is there to show before the parts that read more are loaded. */
export function hasKnownDesktopDetailsContent(
  chat: ChatDetailsProps | undefined,
  hasKnownPeople: () => boolean,
  observed: () => boolean | undefined,
): boolean {
  const environment = !chat?.sessionFactsReady && chat?.cachedDetails?.environment;
  return Boolean(
    hasDesktopDetailsMachine(chat) ||
    chat?.progressCard ||
    chat?.progressCardError === "access-denied" ||
    (chat?.displayPullRequests ?? chat?.pullRequests)?.length ||
    chat?.githubPublication?.result?.status === "published" ||
    (observed() ??
      (hasKnownPeople() ||
        (environment
          ? environment.worktree || environment.branch
          : chat?.selectedSession?.worktree || chat?.detailsWorkspace?.branch))),
  );
}

/** Reports that something is on screen, and returns the function that takes it back. */
export type RetainDesktopDetailsContent = () => () => void;

export const DESKTOP_DETAILS_CONTENT = new InjectionToken<RetainDesktopDetailsContent>(
  "DesktopDetailsContent",
);

/**
 * On a part that is content of the desktop details. Without any such part the details stay closed.
 * Source: ReportDesktopDetailsContent.
 */
@Directive({ selector: "[appReportDesktopDetailsContent]" })
export class ReportDesktopDetailsContent {
  constructor() {
    const release = inject(DESKTOP_DETAILS_CONTENT, { optional: true })?.();
    if (release) {
      inject(DestroyRef).onDestroy(release);
    }
  }
}
