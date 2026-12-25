import {
  afterRenderEffect,
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from "@angular/core";
import type { TranscriptSessionSummary, TranscriptsListResult } from "@openclaw/gateway-protocol";
import { normalizeNullableString } from "@openclaw/normalization-core/string-coerce";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { SETTINGS_SEARCH_TARGETS } from "@ui/pages/config/settings-targets.ts";
import {
  isTranscriptQueryTooLong,
  TRANSCRIPT_ADVANCED_FILTER_KEYS,
  TRANSCRIPT_FILTER_KEYS,
  transcriptListParams,
  transcriptRouteSearch,
} from "@ui/pages/meetings/route-state.ts";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { ROUTE_PAGE } from "../../../shell/outlet/route-page";
import { ArchiveRead } from "./archive-read";
import { MeetingReader } from "./meeting-reader";
import { meetingSelection, readerTab, type ReaderTab } from "./meeting-selection";
import { MeetingsArchive } from "./meetings-archive";
import { MeetingsFocus } from "./meetings-focus";
import { TranscriptDownload } from "./transcript-download";

const POLL_INTERVAL_MS = 3_000;
const captureTarget = SETTINGS_SEARCH_TARGETS.meetingCapture;
const DRAFT_KEYS = [...TRANSCRIPT_FILTER_KEYS, "find"] as const;

export type FilterKey = (typeof TRANSCRIPT_FILTER_KEYS)[number];
export type DraftKey = (typeof DRAFT_KEYS)[number];
type RoutePatch = Record<string, string | null>;

const NO_DRAFTS: Readonly<Record<DraftKey, string>> = {
  query: "",
  providerId: "",
  accountId: "",
  agentId: "",
  startedAfter: "",
  startedBefore: "",
  find: "",
};

/**
 * The library of recorded meetings and the one that is open. The address holds what is open and
 * filtered. The lists and the reader are read again every few seconds while the page is visible.
 */
@Injectable()
export class MeetingsStore {
  private readonly navigation = inject(NavigationService);
  private readonly route = inject(ROUTE_PAGE);
  private readonly focus = inject(MeetingsFocus);
  private readonly archive = new MeetingsArchive(inject(APPLICATION_GATEWAY), (error) =>
    this.refuse(error),
  );
  readonly search = computed(() => this.route.location().search);
  private readonly currentSearch = () => untracked(this.search);

  readonly connection = this.archive.connection;
  readonly allowed = this.archive.allowed;
  readonly canRefresh = computed(() => this.connection() === "connected" && this.allowed());

  private readonly listed = signal<TranscriptsListResult | null>(null);
  readonly list = this.listed.asReadonly();
  /** The gateway refused the archive. Kept until a list is read. */
  private readonly listDenial = signal<unknown>(null);
  readonly listRead = new ArchiveRead((signal, search) => this.loadList(signal, search));
  readonly listError = computed(() => this.listDenial() ?? this.listRead.error());

  readonly reader = new MeetingReader(this.archive, this.currentSearch);
  readonly download = new TranscriptDownload(this.archive, this.currentSearch);
  readonly tab = computed(() => readerTab(this.search()));
  private readonly tabRead = computed(() =>
    this.tab() === "summary" ? this.reader.summaryRead : this.reader.speechRead,
  );
  readonly readerError = computed(() => this.reader.denial() ?? this.tabRead().error());
  readonly readerPending = computed(() => this.tabRead().pending());
  /** Somebody waits for the reader, for example after a retry. */
  readonly readerRequested = computed(() => this.tabRead().requested());

  readonly selector = computed(() => meetingSelection(this.search()).selector);
  readonly find = computed(() => new URLSearchParams(this.search()).get("find") ?? "");
  readonly paged = computed(() => new URLSearchParams(this.search()).has("cursor"));
  readonly filtered = computed(() => this.hasFilter(TRANSCRIPT_FILTER_KEYS));
  readonly advancedFiltered = computed(() => this.hasFilter(TRANSCRIPT_ADVANCED_FILTER_KEYS));
  /** For the length of a meeting that goes on. */
  readonly now = signal(Date.now());

  /** What is typed into the fields and not in the address yet. */
  readonly drafts = signal(NO_DRAFTS);
  readonly queryTooLong = computed(() => isTranscriptQueryTooLong(this.drafts().query));

  private previousSearch: string | undefined;
  private previousListParams: string | undefined;

  constructor() {
    effect(() => {
      const snapshot = this.archive.snapshot();
      const search = this.search();
      untracked(() => this.follow(snapshot, search));
    });
    afterRenderEffect(() => {
      // What takes the focus comes and goes with these.
      this.list();
      this.listError();
      this.readerError();
      this.reader.page();
      const selector = this.selector();
      untracked(() => this.focus.settle(selector));
    });
    const timer = setInterval(() => this.poll(false), POLL_INTERVAL_MS);
    const activate = () => this.poll(true);
    const stops = [
      listen(document, "visibilitychange", activate),
      listen(window, "focus", activate),
    ];
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      for (const stop of stops) stop();
      this.archive.dispose();
      this.reader.reset();
      this.listRead.cancel();
      this.download.cancel();
    });
  }

  setDraft(key: DraftKey, value: string): void {
    this.drafts.update((drafts) => ({ ...drafts, [key]: value }));
  }

  /** False when the text to search for is too long, which the page then shows. */
  applyFilters(): boolean {
    const drafts = this.drafts();
    if (isTranscriptQueryTooLong(drafts.query)) return false;
    const patch: RoutePatch = { cursor: null, query: drafts.query || null };
    for (const key of TRANSCRIPT_ADVANCED_FILTER_KEYS) {
      patch[key] = normalizeNullableString(drafts[key]);
    }
    this.navigate(patch);
    return true;
  }

  clearFilters(): void {
    this.navigate(
      Object.fromEntries([...TRANSCRIPT_FILTER_KEYS, "cursor"].map((key) => [key, null])),
    );
  }

  openPage(cursor: string | null): void {
    this.navigate({ cursor });
  }

  openTab(tab: ReaderTab): void {
    this.navigate({ tab: tab === "text" ? "transcript" : "summary" });
  }

  findInTranscript(): void {
    this.navigate({ find: normalizeNullableString(this.drafts().find), tab: "transcript" });
  }

  clearFind(): void {
    this.navigate({ find: null });
  }

  /** The address of a meeting in this list. An empty selector is that of the library. */
  href(selector: string): string {
    return this.navigation.href("meetings", {
      search: transcriptRouteSearch(this.search(), openPatch(selector)),
    });
  }

  openMeeting({ selector }: TranscriptSessionSummary, row: HTMLElement): void {
    const params = transcriptListParams(this.search());
    if (!this.selector() && params) {
      const paginated = Boolean(params.cursor || this.listed()?.nextCursor);
      this.focus.leaveLibrary(selector, JSON.stringify(params), paginated ? row : null);
    }
    this.navigate(openPatch(selector));
  }

  closeMeeting(): void {
    this.navigate(openPatch(""));
  }

  readonly captureHref = this.navigation.href(captureTarget.routeId, captureTarget);

  openCaptureSettings(): void {
    const { routeId, search, hash } = captureTarget;
    void this.navigation.navigate(routeId, { search, hash });
  }

  refresh(): void {
    const search = this.currentSearch();
    this.download.cancel();
    if (this.paged()) this.openPage(null);
    else void this.listRead.run(search);
    this.reader.refresh(search);
  }

  retryReader(): void {
    void this.reader.retry(this.tab());
  }

  private navigate(patch: RoutePatch): void {
    this.drafts.update((drafts) => {
      const next = { ...drafts };
      for (const key of DRAFT_KEYS) if (key in patch) next[key] = patch[key] ?? "";
      return next;
    });
    void this.navigation.navigate("meetings", {
      search: transcriptRouteSearch(this.currentSearch(), patch),
    });
  }

  private hasFilter(keys: readonly FilterKey[]): boolean {
    const query = new URLSearchParams(this.search());
    return keys.some((key) => query.get(key));
  }

  private loadList(signal: AbortSignal, search: string): Promise<void> {
    const params = transcriptListParams(search);
    if (!params) return Promise.resolve();
    const { selector } = meetingSelection(search);
    const key = JSON.stringify(params);
    return this.archive.read({
      method: "transcripts.list",
      params,
      signal,
      current: () => {
        const now = this.currentSearch();
        return (
          meetingSelection(now).selector === selector &&
          JSON.stringify(transcriptListParams(now)) === key
        );
      },
      accept: (result) => {
        this.listDenial.set(null);
        this.listed.set(result);
      },
    });
  }

  /** The right to read is gone: nothing of the archive stays on the page. */
  private refuse(error: unknown): void {
    this.listDenial.set(error);
    this.listed.set(null);
    this.reader.refuse(error);
    this.download.cancel();
  }

  private poll(foreground: boolean): void {
    if (
      !this.archive.client() ||
      document.visibilityState === "hidden" ||
      this.listDenial() ||
      this.reader.denial()
    ) {
      return;
    }
    const now = Date.now();
    this.now.set(now);
    if (!this.listRead.pending()) {
      void this.listRead.run(this.currentSearch(), { requested: false });
    }
    if (this.selector()) this.reader.poll(now, foreground);
  }

  /** Reads what another connection, another address or another sign-in needs. */
  private follow(snapshot: ApplicationGatewaySnapshot, search: string): void {
    const connected = this.archive.follow(snapshot);
    if (connected) {
      this.focus.forgetLibrary();
      this.listed.set(null);
      this.listDenial.set(null);
      this.listRead.cancel();
      this.reader.reset();
      this.download.cancel();
    }
    const opening = this.previousSearch === undefined;
    const previous = new URLSearchParams(this.previousSearch);
    const next = new URLSearchParams(search);
    const changed = (key: string) => previous.get(key) !== next.get(key);
    const listParams = JSON.stringify(transcriptListParams(search));
    const filtersChanged = this.previousListParams !== listParams;
    const selectorChanged = changed("selector");
    const speechChanged = selectorChanged || changed("find");
    const addressChanged = this.previousSearch !== search;
    this.previousSearch = search;
    this.previousListParams = listParams;

    if (addressChanged) {
      this.drafts.update((drafts) => {
        const update = { ...drafts };
        for (const key of DRAFT_KEYS) {
          if (opening || changed(key) || (key === "find" && selectorChanged)) {
            update[key] = next.get(key) ?? "";
          }
        }
        return update;
      });
    }
    const returned = this.focus.follow({
      from: previous.get("selector") ?? "",
      to: next.get("selector") ?? "",
      listParams,
      addressChanged,
      filtersChanged,
      speechChanged: speechChanged && !opening,
    });
    if (filtersChanged) {
      this.listed.set(null);
      this.listRead.cancel();
    }
    if (selectorChanged) this.reader.clear();
    if (speechChanged) {
      this.reader.resetSpeech();
      this.download.cancel();
    }
    if (connected || filtersChanged || selectorChanged) {
      const read = this.listRead.run(search);
      if (returned) void read.then(returned);
    }
    if (connected || selectorChanged) {
      this.reader.summaryRead.cancel();
      void this.reader.summaryRead.run(search);
    }
    if (connected || speechChanged) {
      this.reader.speechRead.cancel();
      void this.reader.speechRead.run(search);
    }
  }
}

function openPatch(selector: string): RoutePatch {
  return { selector: selector || null, find: null, tab: null };
}
