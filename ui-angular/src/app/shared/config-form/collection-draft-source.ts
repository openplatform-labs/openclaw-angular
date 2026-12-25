import { computed, type Signal, untracked } from "@angular/core";
import { configValuesEqual } from "@ui/components/config-form.constraints.ts";

/**
 * Tells a draft for a new entry whether the collection below it is still the same. Editing another
 * entry changes the collection, but not the draft. A change from elsewhere drops it.
 */
export class CollectionDraftSource {
  private localEdit: { readonly expected: unknown; readonly retained: unknown } | undefined;
  private revision = 0;
  private snapshot: { readonly source: unknown; readonly revision: number } | undefined;

  readonly identity: Signal<unknown>;

  constructor(source: () => unknown) {
    this.identity = computed(() => {
      const current = source();
      if (this.localEdit && configValuesEqual(current, this.localEdit.expected)) {
        return this.localEdit.retained;
      }
      if (this.localEdit) {
        this.revision += 1;
        this.localEdit = undefined;
      }
      if (
        !this.snapshot ||
        !Object.is(this.snapshot.source, current) ||
        this.snapshot.revision !== this.revision
      ) {
        this.snapshot = { source: current, revision: this.revision };
      }
      return this.snapshot;
    });
  }

  /** Runs an edit of an entry that should turn the collection into `expected`. */
  editEntry<T>(expected: unknown, dispatch: () => T): T {
    const previous = this.localEdit;
    this.localEdit = { expected, retained: untracked(this.identity) };
    const accepted = dispatch();
    if (accepted === false) this.localEdit = previous;
    return accepted;
  }
}
