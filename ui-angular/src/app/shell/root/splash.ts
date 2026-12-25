import { inject } from "@angular/core";
import { routeIdFromPath } from "@ui/app-route-paths.ts";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";

/**
 * Whether the address leads to a conversation, so that the splash leaves room for its composer.
 * Call in an injection context.
 */
export function opensChat(location: Location = window.location): boolean {
  return (
    routeIdFromPath(location.pathname, inject(CONTROL_UI_BASE_PATH)) === "chat" &&
    !new URLSearchParams(location.search).has("catalog")
  );
}
