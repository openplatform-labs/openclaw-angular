import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injectable,
  Injector,
  linkedSignal,
  signal,
  untracked,
  type AfterRenderRef,
} from "@angular/core";
import type { LogsTailResult } from "@openclaw/gateway-protocol";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import {
  beginPanelRefresh,
  completePanelRefresh,
  createPanelRefreshStatus,
  failPanelRefresh,
} from "@ui/components/panel-refresh-status-state.ts";
import { registerLogsEnglish } from "@ui/i18n/locales/en-logs.ts";
import { downloadTextFile } from "@ui/lib/download.ts";
import { isMissingOperatorReadScopeError } from "@ui/lib/gateway-errors.ts";
import { formatMissingOperatorReadScopeMessage } from "@ui/lib/permission-error.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  DEFAULT_LOG_LEVEL_FILTERS,
  LOG_LEVELS,
  parseLogLine,
  type LogLevel,
} from "@ui/pages/logs/log-lines.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import {
  createLogFilter,
  filterLogRows,
  retainLogRows,
  type FilteredLogRows,
  type LogFilter,
  type LogRow,
} from "./log-rows";
import { createLogTimeFormat, sameLogTimeFormat } from "./log-time";
import {
  describeLogsReader,
  locateSavedLogsRow,
  readSavedLogsReader,
  saveLogsReader,
  type LogsTailPosition,
  type LogsViewport,
} from "./logs-reader";

const POLL_INTERVAL_MS = 2_000;
const TAIL_LIMIT = { limit: 500, maxBytes: 250_000 } as const;

type TailRequest = { controller: AbortController; quiet: boolean };
type FilterInput = { rows: readonly LogRow[]; filter: LogFilter };

registerEnglishCatalog(registerLogsEnglish);

/**
 * The live log tail of one Logs page. Provide it on the page component: it reads while that
 * component exists, and saves the reading position for the history entry when the user leaves.
 */
@Injectable()
export class LogsStore {
  private readonly injector = inject(Injector);
  private readonly navigation = globalThis.navigation as Navigation | undefined;
  private entry = this.navigation?.currentEntry;
  private pendingReader = readSavedLogsReader(this.entry);

  private readonly buffer = signal<readonly LogRow[]>([]);
  private readonly readStatus = signal(createPanelRefreshStatus());
  private readonly fileName = signal<string | null>(null);
  private readonly truncatedState = signal(false);
  private readonly request = signal<TailRequest | null>(null);
  private readonly text = signal("");
  private readonly levels = signal(DEFAULT_LOG_LEVEL_FILTERS);
  private readonly following = signal(!this.pendingReader);

  /** Where the next quiet read continues. Null reads the newest lines again. */
  private position: LogsTailPosition | null = null;
  private nextRowId = 0;
  private viewport: LogsViewport | undefined;
  private viewportTask: AfterRenderRef | undefined;

  private readonly poll = createVisiblePoll(
    POLL_INTERVAL_MS,
    () => void this.load({ quiet: true }),
  );
  private readonly page = createGatewayPage({
    onIdentityChange: () => {
      this.position = null;
      this.readStatus.set(createPanelRefreshStatus());
      this.fileName.set(null);
      this.clearRows();
    },
    invalidateRequests: () => this.cancelRequest(),
    onSnapshot: () => {
      if (untracked(this.page.connected) && untracked(this.page.client)) {
        this.poll.start();
      } else {
        this.poll.stop();
      }
    },
    ensureInitialData: ({ identityChanged }) => {
      const quiet = !identityChanged && untracked(this.readStatus).hasLoaded;
      const restoring = this.pendingReader !== undefined;
      void this.load({ reset: !quiet || this.position === null, quiet }).then((applied) => {
        if (applied && !quiet && !restoring) {
          this.scrollToEnd();
        }
      });
    },
  });

  readonly connected = this.page.connected;
  /** Error, stale and hasLoaded, for the notice above the rows. */
  readonly status = this.readStatus.asReadonly();
  /** A read is running, also a quiet one. Disable refresh. */
  readonly pending = computed(() => this.request() !== null);
  /** A read the user asked for, or the first one, is running. */
  readonly loading = computed(() => this.request()?.quiet === false);
  readonly file = this.fileName.asReadonly();
  /** Older lines are missing from the rows. */
  readonly truncated = this.truncatedState.asReadonly();
  readonly rowCount = computed(() => this.buffer().length);

  readonly filterText = this.text.asReadonly();
  readonly levelFilters = this.levels.asReadonly();
  readonly levelsFiltered = computed(() => LOG_LEVELS.some((level) => !this.levels()[level]));
  private readonly filter = computed(() => createLogFilter(this.text(), this.levels()));
  private readonly filtered = linkedSignal<FilterInput, FilteredLogRows>({
    source: () => ({ rows: this.buffer(), filter: this.filter() }),
    computation: ({ rows, filter }, previous) => filterLogRows(rows, filter, previous?.value),
  });
  /** Rows that pass the filters, oldest first. Keeps its identity when they did not change. */
  readonly rows = computed(() => this.filtered().rows);
  /** Changes when other rows are selected, not when rows arrive. */
  readonly filterKey = computed(() => this.filter().key);
  readonly autoFollow = this.following.asReadonly();

  /** Text for an empty list; null while rows are shown or nothing was read yet. */
  readonly emptyMessage = computed(() =>
    this.readStatus().hasLoaded && this.rows().length === 0
      ? t(this.rowCount() > 0 ? "gatewayLogs.filteredEmpty" : "gatewayLogs.empty")
      : null,
  );
  /** The enabled levels, or "Filter" when all or none are. */
  readonly levelsLabel = computed(() => {
    const enabled = LOG_LEVELS.filter((level) => this.levels()[level]).join(", ");
    return this.levelsFiltered() && enabled ? enabled : t("gatewayLogs.filter");
  });
  readonly levelsName = computed(() => {
    const filter = t("gatewayLogs.filter");
    const label = this.levelsLabel();
    return label === filter ? filter : `${filter}: ${label}`;
  });
  readonly exportLabel = computed(() =>
    t("gatewayLogs.exportButton", {
      label: t(`gatewayLogs.exportLabels.${this.exportScope()}`),
    }),
  );
  readonly canExport = computed(() => this.rows().length > 0);
  /** Re-read with each change of the rows, so a new system time zone is picked up. */
  readonly timeFormat = computed(
    () => {
      this.filtered();
      return createLogTimeFormat(getLocale());
    },
    { equal: sameLogTimeFormat },
  );

  constructor() {
    const stopHistory = this.navigation
      ? listen(this.navigation, "currententrychange", () => {
          const previous = this.entry;
          this.entry = this.navigation?.currentEntry;
          if (previous && previous.key !== this.entry?.key) {
            stopHistory?.();
            this.saveReader(previous);
          }
        })
      : undefined;
    inject(DestroyRef).onDestroy(() => {
      stopHistory?.();
      this.cancelRequest();
      this.viewportTask?.destroy();
    });
  }

  /** Connects the scrolling list. Returns its release function. */
  attachViewport(viewport: LogsViewport): () => void {
    this.viewport = viewport;
    return () => {
      if (this.viewport === viewport) {
        this.viewport = undefined;
      }
    };
  }

  /** The user scrolls or holds the list: a position that is still to be restored is given up. */
  readerInput(): void {
    this.pendingReader = undefined;
    this.viewportTask?.destroy();
    this.viewportTask = undefined;
  }

  setFilterText(text: string): void {
    this.cancelRestore();
    this.text.set(text);
  }

  setLevel(level: LogLevel, enabled: boolean): void {
    this.cancelRestore();
    this.levels.update((levels) => ({ ...levels, [level]: enabled }));
  }

  toggleLevel(level: LogLevel): void {
    this.setLevel(level, !untracked(this.levels)[level]);
  }

  /** Turning it on also scrolls to the end. */
  setAutoFollow(enabled: boolean): void {
    this.cancelRestore();
    this.following.set(enabled);
    if (enabled) {
      this.scrollToEnd();
    }
  }

  /** Reads the newest lines again and replaces the rows. */
  async refresh(): Promise<void> {
    this.cancelRestore();
    if (await this.load({ reset: true })) {
      this.scrollToEnd();
    }
  }

  /** Downloads the visible rows as they were logged. */
  exportRows(): void {
    const rows = untracked(this.rows);
    if (rows.length === 0) {
      return;
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    downloadTextFile(
      `openclaw-logs-${untracked(() => this.exportScope())}-${stamp}.log`,
      `${rows.map((row) => row.raw).join("\n")}\n`,
    );
  }

  private exportScope(): "filtered" | "visible" {
    return this.filter().active ? "filtered" : "visible";
  }

  private clearRows(): void {
    this.buffer.set([]);
    this.truncatedState.set(false);
  }

  private cancelRequest(): void {
    untracked(this.request)?.controller.abort();
    this.request.set(null);
  }

  private cancelRestore(): void {
    this.readerInput();
    this.viewport?.cancelRestore();
  }

  /** Runs once the rows set so far are rendered. */
  private withViewport(action: (viewport: LogsViewport | undefined) => void): void {
    this.viewportTask?.destroy();
    this.viewportTask = afterNextRender(
      () => {
        this.viewportTask = undefined;
        action(this.viewport);
      },
      { injector: this.injector },
    );
  }

  private scrollToEnd(): void {
    this.withViewport((viewport) => viewport?.scrollToEnd());
  }

  private async load(options: { reset?: boolean; quiet?: boolean }): Promise<boolean> {
    const scope = this.page.capture();
    const gateway = untracked(this.page.gateway);
    if (!scope || !gateway || (untracked(this.request) && !options.reset)) {
      return false;
    }
    this.cancelRequest();
    const hello = untracked(this.page.snapshot)?.hello;
    if (!hasOperatorReadAccess(hello?.auth ?? null)) {
      this.clearRows();
      this.readStatus.set({
        ...createPanelRefreshStatus(),
        error: formatMissingOperatorReadScopeMessage("logs"),
      });
      return false;
    }
    const request: TailRequest = {
      controller: new AbortController(),
      quiet: options.quiet === true,
    };
    this.request.set(request);
    this.readStatus.update((status) => beginPanelRefresh(status, { clearError: !request.quiet }));
    const isCurrent = () => untracked(this.request) === request && this.page.isCurrent(scope);
    const tail = (cursor?: number) =>
      scope.client.request<LogsTailResult>(
        "logs.tail",
        { cursor, ...TAIL_LIMIT },
        { signal: request.controller.signal },
      );
    const bootId = hello?.server?.bootId;
    // A restarted gateway may reuse the file, so its old cursor means nothing.
    const continued = options.reset || this.position?.bootId !== bootId ? null : this.position;
    const previousFile = untracked(this.fileName);
    try {
      let payload = await tail(continued?.cursor);
      if (!isCurrent()) {
        return false;
      }
      const fileChanged =
        continued !== null && previousFile !== null && payload.file !== previousFile;
      if (fileChanged) {
        payload = await tail();
        if (!isCurrent()) {
          return false;
        }
      }
      const replaces = continued === null || fileChanged || payload.reset === true;
      const added = payload.lines.map((line, index) => ({
        ...parseLogLine(line),
        id: this.nextRowId + index,
      }));
      this.nextRowId += added.length;
      const retained = retainLogRows(replaces ? [] : untracked(this.buffer), added);
      this.buffer.set(retained.rows);
      this.truncatedState.update(
        (truncated) => payload.truncated === true || (!replaces && truncated) || retained.evicted,
      );
      this.position = {
        scopeKey: gatewayPresentationScope(gateway).key,
        file: payload.file,
        bootId,
        cursor: payload.cursor,
      };
      this.fileName.set(payload.file);
      this.readStatus.set(completePanelRefresh());
      this.restoreReader(this.position, payload, () => this.page.isCurrent(scope));
      return true;
    } catch (error) {
      if (isCurrent()) {
        this.fail(error);
      }
      return false;
    } finally {
      if (untracked(this.request) === request) {
        this.request.set(null);
      }
    }
  }

  private fail(error: unknown): void {
    const snapshot = untracked(this.page.snapshot);
    if (!isMissingOperatorReadScopeError(error)) {
      this.readStatus.update((status) => failPanelRefresh(status, error, snapshot));
      return;
    }
    this.clearRows();
    const failed = failPanelRefresh(createPanelRefreshStatus(), error, snapshot);
    this.readStatus.set(
      failed.error ? { ...failed, error: formatMissingOperatorReadScopeMessage("logs") } : failed,
    );
  }

  private restoreReader(
    position: LogsTailPosition,
    payload: LogsTailResult,
    isCurrent: () => boolean,
  ): void {
    const saved = this.pendingReader;
    if (!saved) {
      return;
    }
    const row = locateSavedLogsRow(saved, untracked(this.buffer), {
      ...position,
      reset: payload.reset === true,
      received: payload.lines.length,
    });
    if (row === "wait") {
      return;
    }
    this.withViewport((viewport) => {
      if (!isCurrent()) {
        return;
      }
      this.pendingReader = undefined;
      if (row && viewport) {
        viewport.restoreAnchor(row.id, saved.withinRow, saved.geometry);
      } else {
        this.setAutoFollow(true);
      }
    });
  }

  private saveReader(entry: NavigationHistoryEntry): void {
    if (this.pendingReader) {
      saveLogsReader(entry, this.pendingReader);
      return;
    }
    const anchor = untracked(this.following) ? null : this.viewport?.readAnchor();
    saveLogsReader(
      entry,
      anchor && this.position
        ? describeLogsReader(anchor, untracked(this.buffer), this.position)
        : undefined,
    );
  }
}
