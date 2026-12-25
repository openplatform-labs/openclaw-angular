import { signal } from "@angular/core";
import { createPageRequest } from "@ui/lib/page-request.ts";

export type ArchiveReadOptions = {
  /** Somebody waits for it, unlike the reads every few seconds. */
  readonly requested?: boolean;
  /** Names what a refresh reads, see refresh(). */
  readonly key?: string;
};

/** One kind of read. A new run takes the place of the one before, whose answer no longer counts. */
export class ArchiveRead {
  readonly pending = signal(false);
  /** Pending, and somebody waits for it. */
  readonly requested = signal(false);
  /** Why the last read failed. Stays until the next one has an answer. */
  readonly error = signal<unknown>(null);
  private key: string | undefined;
  private readonly request;

  constructor(load: (signal: AbortSignal, search: string) => Promise<void>) {
    this.request = createPageRequest(() => this.publish(), {
      task: (search: string, options) => load(options.signal, search),
      onComplete: () => this.error.set(null),
      onError: (error) => this.error.set(error ?? new Error("Unknown error")),
    });
  }

  /** Whether it was read. */
  async run(search: string, { requested = true, key }: ArchiveReadOptions = {}): Promise<boolean> {
    this.key = key;
    this.requested.set(requested);
    await this.request.run(search);
    return this.error() === null;
  }

  /** For a refresh by hand. One that already reads the same goes on. */
  refresh(search: string, key: string): void {
    if (!this.request.pending || this.key !== key) void this.run(search, { key });
  }

  /** Forgets the read that is on its way, and the last error. */
  cancel(): void {
    this.error.set(null);
    this.request.reset();
  }

  private publish(): void {
    const { pending } = this.request;
    this.pending.set(pending);
    if (!pending) this.requested.set(false);
  }
}
