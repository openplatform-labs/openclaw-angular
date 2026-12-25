import { computed, signal } from "@angular/core";
import type { TranscriptsGetResult } from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { hasOperatorWriteAccess } from "@ui/app/operator-access.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { TRANSCRIPT_PAGE_SIZE } from "@ui/pages/meetings/route-state.ts";
import { ArchiveRead } from "./archive-read";
import { meetingSelection } from "./meeting-selection";
import type { MeetingsArchive } from "./meetings-archive";

/** The page size inside a long finished meeting, as long as the gateway can answer it. */
const WIDE_PAGE_SIZE = 100;
const ACTIVE_INTERVAL_MS = 3_000;
const FINISHED_INTERVAL_MS = 15_000;
const SUMMARY_TIMEOUT_MS = 120_000;

/** The open meeting: its notes and all pages of its speech. */
export class MeetingReader {
  readonly summary = signal<TranscriptsGetResult | null>(null);
  readonly pages = signal<readonly TranscriptsGetResult[]>([]);
  /** The gateway refused the archive. Nothing is shown or read until a retry succeeds. */
  readonly denial = signal<unknown>(null);
  /** The gateway writes the notes that are missing. */
  readonly generating = signal(false);
  readonly lastPage = computed(() => this.pages().at(-1));
  /** What the header shows. */
  readonly page = computed(() => this.summary() ?? this.lastPage());

  /** The notes, with the state of the meeting. */
  readonly summaryRead = new ArchiveRead((signal, search) => this.loadSummary(signal, search));
  /** One page of the speech. It asks for the next one by itself. */
  readonly speechRead = new ArchiveRead((signal, search) => this.loadSpeech(signal, search));

  private cursor: string | null = null;
  private offset = 0;
  private limit = TRANSCRIPT_PAGE_SIZE;
  private smallPages = false;
  private loadedCursor: string | null = null;
  private refreshedAt = 0;
  private generation: AbortController | null = null;

  constructor(
    private readonly archive: MeetingsArchive,
    private readonly search: () => string,
  ) {}

  /** For a refresh by hand. Goes on where the last page was. */
  refresh(search: string): void {
    this.restartIfEmpty();
    const { selector, find } = meetingSelection(search);
    const access = this.archive.accessGeneration;
    this.summaryRead.refresh(search, JSON.stringify([access, selector]));
    this.speechRead.refresh(search, JSON.stringify([access, selector, find, this.cursor]));
  }

  /** After a failure on this tab. */
  async retry(tab: "text" | "summary"): Promise<boolean> {
    this.restartIfEmpty();
    const search = this.search();
    if (tab === "summary") return this.summaryRead.run(search);
    if (!this.summary()) void this.summaryRead.run(search);
    return this.speechRead.run(search);
  }

  /** Every few seconds: at once while the meeting goes on or its notes may still change. */
  poll(now: number, foreground: boolean): void {
    const session = this.page()?.session;
    const summary = this.summary()?.summary;
    const interim =
      session?.stoppedAt &&
      summary?.generatedAt &&
      Date.parse(summary.generatedAt) < Date.parse(session.stoppedAt);
    const interval =
      session?.active || !summary || interim ? ACTIVE_INTERVAL_MS : FINISHED_INTERVAL_MS;
    if (!foreground && now - this.refreshedAt < interval) return;
    this.refreshedAt = now;
    for (const read of [this.summaryRead, this.speechRead]) {
      if (!read.pending()) void read.run(this.search(), { requested: false });
    }
  }

  /** Forgets the speech, for another search in it. */
  resetSpeech(): void {
    this.cursor = null;
    this.offset = 0;
    this.limit = TRANSCRIPT_PAGE_SIZE;
    this.smallPages = false;
    this.loadedCursor = null;
    this.pages.set([]);
  }

  /** Forgets the meeting, for another one. */
  clear(): void {
    this.cancelGeneration();
    this.summary.set(null);
    this.refreshedAt = 0;
    this.resetSpeech();
  }

  /** Forgets everything, for another connection. */
  reset(): void {
    this.clear();
    this.denial.set(null);
    this.summaryRead.cancel();
    this.speechRead.cancel();
  }

  refuse(error: unknown): void {
    this.cancelGeneration();
    this.denial.set(error);
    this.summary.set(null);
    this.pages.set([]);
  }

  cancelGeneration(): void {
    this.generation?.abort();
    this.generation = null;
    this.generating.set(false);
  }

  private restartIfEmpty(): void {
    if (this.pages().length === 0) this.resetSpeech();
  }

  private loadSummary(signal: AbortSignal, search: string): Promise<void> {
    const { selector } = meetingSelection(search);
    if (!selector) return Promise.resolve();
    return this.archive.read({
      method: "transcripts.get",
      params: { selector },
      signal,
      current: () => meetingSelection(this.search()).selector === selector,
      accept: (result) => {
        this.denial.set(null);
        this.summary.set(result);
        void this.generateMissing(result);
      },
    });
  }

  private loadSpeech(signal: AbortSignal, search: string): Promise<void> {
    const { selector, find } = meetingSelection(search);
    const { cursor, limit } = this;
    if (!selector) return Promise.resolve();
    const params = {
      selector,
      includeUtterances: true,
      query: find || undefined,
      cursor: cursor ?? undefined,
      limit,
    };
    return this.archive.read({
      method: "transcripts.get",
      params,
      signal,
      current: () => {
        const selection = meetingSelection(this.search());
        return selection.selector === selector && selection.find === find && this.cursor === cursor;
      },
      fallback: (error) => {
        if (limit === TRANSCRIPT_PAGE_SIZE || isHidden() || !isTooLarge(error)) return undefined;
        this.smallPages = true;
        this.limit = TRANSCRIPT_PAGE_SIZE;
        return { ...params, limit: this.limit };
      },
      accept: (result, current) => {
        this.denial.set(null);
        this.pages.update((pages) => {
          if (!cursor) return [result];
          return [...(cursor === this.loadedCursor ? pages.slice(0, -1) : pages), result];
        });
        this.loadedCursor = cursor;
        const { nextCursor } = result;
        if (!nextCursor || nextCursor === cursor) return;
        // After this read has ended, so that the next one does not abort it.
        queueMicrotask(() => {
          if (current()) this.continueFrom(nextCursor, result, find !== "");
        });
      },
    });
  }

  private continueFrom(cursor: string, { session }: TranscriptsGetResult, searching: boolean) {
    this.cursor = cursor;
    this.offset += this.limit;
    const wide =
      !searching &&
      !this.smallPages &&
      session.active === false &&
      session.stoppedAt &&
      session.utteranceCount - this.offset > WIDE_PAGE_SIZE;
    this.limit = wide ? WIDE_PAGE_SIZE : TRANSCRIPT_PAGE_SIZE;
    // While the page is hidden the next poll goes on.
    if (!isHidden()) void this.speechRead.run(this.search());
  }

  /** Asks once for notes that a meeting with speech does not have yet. */
  private async generateMissing(page: TranscriptsGetResult | null): Promise<void> {
    const client = this.archive.client();
    const { selector } = meetingSelection(this.search());
    const scope = client && this.archive.capture(client);
    if (
      !scope ||
      !selector ||
      !hasOperatorWriteAccess(scope.auth) ||
      this.denial() ||
      !page ||
      page.summary ||
      page.session.utteranceCount === 0 ||
      this.generation
    ) {
      return;
    }
    // It stays after the end, so that the next poll does not ask again.
    const generation = new AbortController();
    const { signal } = generation;
    this.generation = generation;
    this.generating.set(true);
    const current = () =>
      this.generation === generation &&
      scope.isCurrent() &&
      meetingSelection(this.search()).selector === selector;
    try {
      const result = await client.request<TranscriptsGetResult>(
        "transcripts.summarize",
        { selector },
        { signal, timeoutMs: SUMMARY_TIMEOUT_MS },
      );
      if (!current()) return;
      this.summaryRead.cancel();
      this.summary.set(result);
    } catch {
      if (!current()) return;
      showToast({
        severity: "error",
        message: t("transcripts.summaryError"),
        actionLabel: t("common.retry"),
        signal,
        onAction: () => {
          if (this.generation !== generation || !current()) return;
          this.cancelGeneration();
          void this.generateMissing(this.summary());
        },
      });
    } finally {
      if (this.generation === generation) this.generating.set(false);
    }
  }
}

function isHidden(): boolean {
  return document.visibilityState === "hidden";
}

function isTooLarge(error: unknown): boolean {
  const rejection = asNullableRecord(error);
  return (
    rejection?.["gatewayCode"] === "INVALID_REQUEST" &&
    asNullableRecord(rejection["details"])?.["type"] === "transcript_result_too_large"
  );
}
