import { Injectable } from "@angular/core";
import {
  isArchiveHeld,
  subscribeHeldArchives,
  undoHeldArchive,
} from "@ui/components/session-archive-hold.ts";
import { storeSignal } from "../../../core/state/store-signal";

/**
 * Archives that still wait for their undo time. The gateway has not been told of them, and leaving
 * the page completes them. The session organizer holds them; this shows them and takes them back.
 */
@Injectable({ providedIn: "root" })
export class HeldArchives {
  readonly #changed = storeSignal({ subscribe: subscribeHeldArchives }, () => ({}));

  /** Follows the holds when it is read in a computed or a template. */
  isHeld(sessionKey: string): boolean {
    this.#changed();
    return isArchiveHeld(sessionKey);
  }

  /** Also takes back the other sessions that were archived with it. */
  undo(sessionKey: string): void {
    undoHeldArchive(sessionKey);
  }
}
