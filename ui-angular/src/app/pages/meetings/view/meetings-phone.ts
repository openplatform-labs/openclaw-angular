import type { Signal } from "@angular/core";
import { mediaQuery } from "../../../shared/settings-kit/media-query";

/** A phone in both directions: one column, and the actions of the header in a menu. */
export function meetingsPhone(): Signal<boolean> {
  return mediaQuery(
    "(max-width: 768px), (max-width: 932px) and (max-height: 500px) and (orientation: landscape)",
  );
}
