import { DestroyRef, ElementRef, inject, Injectable } from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";

/** Where the library was when a meeting was opened from it. */
type LibraryOrigin = {
  readonly selector: string;
  readonly listParams: string;
  readonly rowTop: number;
};

export type AddressChange = {
  /** The meetings before and after, empty for the library. */
  readonly from: string;
  readonly to: string;
  readonly listParams: string;
  readonly addressChanged: boolean;
  readonly filtersChanged: boolean;
  /** Another meeting, or another search in it. */
  readonly speechChanged: boolean;
};

/**
 * Where the focus goes when a meeting opens or closes. Who comes back to a long library, whose
 * search field is out of sight, finds the same row in the same place. Provide it on the page.
 */
@Injectable()
export class MeetingsFocus {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Waits for the title or the message of the meeting that was opened. */
  private wanted = false;
  /** The part of the page with the message of a failure that has the focus. */
  private failed: "library" | "reader" | null = null;
  private origin: LibraryOrigin | null = null;
  private returning: LibraryOrigin | null = null;

  constructor() {
    const stop = listen(document, "focusin", ({ target }) => {
      if (!(target instanceof Element)) return;
      const message = target.closest("[data-read-error]");
      this.failed = message && (message.closest(".transcripts-reader") ? "reader" : "library");
      if (this.returning && target !== this.row(this.returning)) this.returning = null;
    });
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.returning = null;
    });
  }

  /** A meeting is about to open. `row` is null when the library is too short to lose the place. */
  leaveLibrary(selector: string, listParams: string, row: HTMLElement | null): void {
    this.origin = null;
    const pane = row?.closest("main");
    const search = this.searchField();
    if (!row || !pane || !search) return;
    const { top } = pane.getBoundingClientRect();
    if (search.getBoundingClientRect().bottom > top) return;
    this.origin = { selector, listParams, rowTop: row.getBoundingClientRect().top - top };
  }

  forgetLibrary(): void {
    this.origin = null;
    this.returning = null;
  }

  /** Returns what to call when the library that the user comes back to was read. */
  follow(change: AddressChange): ((loaded: boolean) => void) | null {
    const { from, to, listParams, addressChanged, filtersChanged, speechChanged } = change;
    const { origin } = this;
    if (addressChanged) this.returning = null;
    const back =
      from !== to && !to && origin?.selector === from && origin.listParams === listParams
        ? origin
        : null;
    if (filtersChanged || (from !== to && origin?.selector !== to)) this.origin = null;
    if (!speechChanged) return null;
    this.wanted = !back;
    if (!back) return null;
    const focused = document.activeElement;
    if (
      focused === document.body ||
      focused === this.row(back) ||
      focused?.closest(".transcripts-reader")
    ) {
      this.returning = back;
    }
    return (loaded) => requestAnimationFrame(() => this.restore(back, loaded));
  }

  /** After each change of what the page shows. */
  settle(selector: string): void {
    if (this.wanted) {
      const target = selector ? this.readerTarget() : this.searchField();
      if (!target) return;
      this.wanted = false;
      target.focus();
      return;
    }
    if (!this.failed || document.activeElement !== document.body) return;
    // The message went away with the focus in it.
    const part = this.host.querySelector<HTMLElement>(`.transcripts-${this.failed}`);
    if (part?.querySelector("[data-read-error]")) return;
    const target = this.failed === "reader" ? this.readerTarget() : part;
    this.failed = null;
    target?.focus({ preventScroll: true });
  }

  private restore(origin: LibraryOrigin, loaded: boolean): void {
    if (this.returning !== origin) return;
    this.returning = null;
    const row = loaded ? this.row(origin) : null;
    const pane = row?.closest("main");
    if (row && pane) {
      row.focus({ preventScroll: true });
      const top = row.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      pane.scrollBy({ top: top - origin.rowTop, behavior: "instant" });
    } else {
      this.wanted = true;
      this.settle("");
    }
  }

  private row({ selector }: LibraryOrigin): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(
      `.meetings-row[data-selector="${CSS.escape(selector)}"]`,
    );
  }

  private searchField(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(".transcripts-filters cds-search");
  }

  /** The message comes before the title. */
  private readerTarget(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(
      ".transcripts-reader [data-read-error], .transcripts-reader__header h1",
    );
  }
}
