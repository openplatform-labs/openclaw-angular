import { lazyComponent } from "../../../shared/content-views/lazy-component";

/** The parts of the details whose code loads when they are first needed. */
export const DETAILS_OBSERVERS = lazyComponent(() =>
  import("./chat-details-observers").then((file) => file.ChatDetailsObservers),
);
export const DETAILS_DESKTOP = lazyComponent(() =>
  import("./chat-details-desktop-composition").then((file) => file.ChatDetailsDesktopComposition),
);
export const DETAILS_SESSION = lazyComponent(() =>
  import("./chat-details-session").then((file) => file.ChatDetailsSession),
);
export const DETAILS_PROGRESS = lazyComponent(() =>
  import("./chat-details-progress").then((file) => file.ChatDetailsProgress),
);
export const DETAILS_MOBILE = lazyComponent(() =>
  import("./chat-details-mobile-host-content").then((file) => file.ChatDetailsMobileHostContent),
);
export const DETAILS_ENVIRONMENT = lazyComponent(() =>
  import("../environment/chat-details-environment-body").then(
    (file) => file.ChatDetailsEnvironmentBody,
  ),
);

/**
 * Loads the code of the desktop details before they open: while a session is prefetched, or when
 * the pointer rests on it. Source: loadChatDetailsDesktopComposition.
 */
export function preloadChatDetails(): void {
  DETAILS_DESKTOP.load();
  DETAILS_OBSERVERS.load();
  DETAILS_ENVIRONMENT.load();
}
