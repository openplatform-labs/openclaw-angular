import { DestroyRef, inject, Injectable } from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import { VisitMemory } from "../../../shared/history/visit-memory";
import { MemoryImportStore } from "./memory-import.store";

type Position = {
  readonly fingerprint: string;
  readonly open: boolean;
  readonly top: number;
};

export type CollectionReader = {
  readonly providerId: string;
  readonly collectionId: string;
  /** The plan that the files come from. The position in another plan means nothing. */
  readonly fingerprint: string;
  readonly defaultOpen: boolean;
  readonly details: HTMLDetailsElement;
  readonly list: HTMLElement;
};

const visits = new VisitMemory<Map<string, Position>>();

/**
 * Which file lists were open, and how far they were scrolled, for each entry of the browser's
 * history: going back shows them as they were left. Provide it on the page.
 */
@Injectable()
export class CollectionReaders {
  readonly #store = inject(MemoryImportStore);
  readonly #readers = new Map<string, CollectionReader>();
  #entry = globalThis.navigation?.currentEntry;

  constructor() {
    if (this.#entry) {
      const stop = listen(globalThis.navigation, "currententrychange", () => this.#move());
      inject(DestroyRef).onDestroy(stop);
    }
  }

  /** Restores a file list that has appeared. Call the result when it goes. */
  present(reader: CollectionReader): () => void {
    const key = JSON.stringify([this.#store.scopeKey(), reader.providerId, reader.collectionId]);
    this.#readers.set(key, reader);
    this.#restore(key, reader);
    return () => {
      if (this.#readers.get(key) === reader) {
        this.#readers.delete(key);
      }
    };
  }

  #move(): void {
    const previous = this.#entry;
    this.#entry = globalThis.navigation.currentEntry;
    if (!previous || !this.#entry || previous.key === this.#entry.key) {
      return;
    }
    const positions = new Map<string, Position>();
    for (const [key, reader] of this.#readers) {
      const { open } = reader.details;
      const top = open ? reader.list.scrollTop : 0;
      if (open !== reader.defaultOpen || top !== 0) {
        positions.set(key, { fingerprint: reader.fingerprint, open, top });
      }
      this.#restore(key, reader);
    }
    if (positions.size > 0) {
      visits.set(previous, positions);
    }
  }

  #restore(key: string, reader: CollectionReader): void {
    const positions = visits.get(this.#entry);
    const saved = positions?.get(key);
    positions?.delete(key);
    const match = saved?.fingerprint === reader.fingerprint ? saved : undefined;
    reader.details.open = match?.open ?? reader.defaultOpen;
    reader.list.scrollTop = match?.top ?? 0;
  }
}
