import { signal } from "@angular/core";
import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
  type VirtualItem,
} from "@tanstack/virtual-core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { indexOfLogRow, type LogRow } from "../state/log-rows";
import {
  logRowFingerprint,
  type LogsReaderAnchor,
  type LogsReaderGeometry,
  type LogsViewport,
} from "../state/logs-reader";

const PADDING_PX = 8;
const MAX_SAVED_ROW_MEASUREMENTS = 256;
const desktopRowSize = () => 20;
const phoneRowSize = () => 44;
const keepOffset = () => false;

export type LogWindowInput = Readonly<{
  rows: readonly LogRow[];
  filterKey: string;
  locale: string;
  phone: boolean;
  autoFollow: boolean;
}>;

export type LogWindowLayout = Readonly<{
  items: readonly VirtualItem[];
  height: number;
  /** Another function whenever other rows are laid out. */
  rowKey: ((index: number) => VirtualItem["key"]) | null;
}>;

type LogWindowOwner = {
  stream(): HTMLElement;
  autoFollow(): boolean;
  /** Draws `layout` at once, so that a corrected position and the rows are painted together. */
  render(): void;
};

/**
 * Which log rows are in the document. Follows the end while rows arrive, and otherwise keeps the
 * row under the eyes of the reader in place while others are measured, added or dropped.
 */
export class LogWindow implements LogsViewport {
  private readonly state = signal<LogWindowLayout>({ items: [], height: 0, rowKey: null });
  readonly layout = this.state.asReadonly();

  private readonly endFrame = {};
  private readonly restoreFrame = {};
  private applied: LogWindowInput | undefined;
  /** The reader has scrolled, but the browser has not told the virtualizer yet. */
  private scrollPending = false;
  private synchronize: ((scrolling: boolean) => void) | undefined;
  private readonly virtualizer: Virtualizer<HTMLElement, HTMLElement>;
  private readonly unmount: () => void;

  constructor(private readonly owner: LogWindowOwner) {
    this.virtualizer = new Virtualizer<HTMLElement, HTMLElement>({
      count: 0,
      getScrollElement: () => owner.stream(),
      initialOffset: () => owner.stream().scrollTop,
      estimateSize: desktopRowSize,
      paddingStart: PADDING_PX,
      paddingEnd: PADDING_PX,
      observeElementRect,
      observeElementOffset: (instance, notify) => {
        const update = (offset: number, scrolling: boolean) => {
          this.adjustForReader(scrolling);
          notify(offset, scrolling);
        };
        this.synchronize = (scrolling) => update(owner.stream().scrollTop, scrolling);
        return observeElementOffset(instance, (offset, scrolling) => {
          this.scrollPending = false;
          update(offset, scrolling);
        });
      },
      scrollToFn: elementScroll,
      overscan: 6,
      anchorTo: "end",
      scrollEndThreshold: 120,
      useAnimationFrameWithResizeObserver: true,
      onChange: (_instance, sync) => {
        this.publish();
        if (sync) owner.render();
      },
    });
    this.unmount = this.virtualizer._didMount();
  }

  destroy(): void {
    cancelLayout(this.endFrame);
    this.cancelRestore();
    this.unmount();
  }

  /** Lays out other rows. */
  apply(next: LogWindowInput): void {
    const previous = this.applied;
    this.applied = next;
    if (this.scrollPending) {
      this.scrollPending = false;
      this.synchronize?.(true);
    }
    for (const key of this.virtualizer.itemSizeCache.keys()) {
      if (this.indexOf(key) === undefined) this.virtualizer.itemSizeCache.delete(key);
    }
    this.adjustForReader(this.virtualizer.isScrolling, next.autoFollow);
    const { rows } = next;
    this.virtualizer.setOptions({
      ...this.virtualizer.options,
      count: rows.length,
      getItemKey: (index) => rows[index]!.id,
      estimateSize: next.phone ? phoneRowSize : desktopRowSize,
      followOnAppend: next.autoFollow,
    });
    this.publish();
    if (previous && previous.filterKey !== next.filterKey && next.autoFollow) {
      this.scrollToEnd();
    }
  }

  /** After the layout is in the document: moves to the offset that belongs to it. */
  settle(): void {
    this.virtualizer._willUpdate();
    this.synchronize?.(this.virtualizer.isScrolling);
  }

  /** `null` forgets rows that have left the document. */
  measure(row: HTMLElement | null): void {
    this.virtualizer.measureElement(row);
  }

  private indexOf(key: VirtualItem["key"]): number | undefined {
    return this.applied && typeof key === "number"
      ? indexOfLogRow(this.applied.rows, key)
      : undefined;
  }

  scrollToEnd(): void {
    scheduleLayout(this.endFrame, () => () => this.virtualizer.scrollToEnd());
  }

  scrollToEndNow(): void {
    this.virtualizer.scrollToEnd();
  }

  /** The reader takes over from a scroll that was started here. */
  yieldToReader(): void {
    cancelLayout(this.endFrame);
    this.scrollPending = true;
    this.virtualizer.cancelScroll();
    this.adjustForReader(true);
  }

  get awaitsScroll(): boolean {
    return this.scrollPending;
  }

  readAnchor(): LogsReaderAnchor | null {
    const { applied, virtualizer } = this;
    const stream = this.owner.stream();
    const offset = stream.scrollTop;
    const item = virtualizer.getVirtualItemForOffset(offset);
    const row = item && applied?.rows[item.index];
    if (!applied || !item || row?.id !== item.key) return null;

    const anchor: LogsReaderAnchor = {
      id: row.id,
      fingerprint: logRowFingerprint(row),
      withinRow: offset - item.start,
    };
    // Only rows of a phone wrap so much that estimates would miss the place.
    if (!applied.phone || virtualizer.itemSizeCache.size > MAX_SAVED_ROW_MEASUREMENTS) {
      return anchor;
    }
    const measured: LogsReaderGeometry["measured"][number][] = [];
    for (const measurement of virtualizer.takeSnapshot()) {
      const measuredRow = applied.rows[measurement.index];
      if (measuredRow?.id !== measurement.key) return anchor;
      measured.push({ item: measurement, fingerprint: logRowFingerprint(measuredRow) });
    }
    if (measured.length === 0) return anchor;
    return {
      ...anchor,
      geometry: {
        width: stream.clientWidth,
        filter: applied.filterKey,
        locale: applied.locale,
        rowCount: applied.rows.length,
        measured,
      },
    };
  }

  restoreAnchor(id: number, withinRow: number, geometry?: LogsReaderGeometry): void {
    const restore = () => this.readRestoredOffset(id, withinRow);
    const measured = geometry && this.matchMeasurements(geometry);
    if (!measured) {
      scheduleLayout(this.restoreFrame, restore);
      return;
    }
    scheduleLayout(this.restoreFrame, () => {
      if (this.owner.stream().clientWidth !== geometry.width) return restore();
      return () => {
        // Only a virtualizer that starts again takes measurements over.
        const { options } = this.virtualizer;
        this.virtualizer.setOptions({ ...options, enabled: false });
        this.virtualizer.getTotalSize();
        this.virtualizer.setOptions({ ...options, initialMeasurementsCache: measured });
        this.publish();
        this.virtualizer.setOptions(options);
        scheduleLayout(this.restoreFrame, restore);
      };
    });
  }

  cancelRestore(): void {
    cancelLayout(this.restoreFrame);
  }

  private readRestoredOffset(id: number, withinRow: number): (() => void) | undefined {
    const index = this.indexOf(id);
    const estimated =
      index === undefined ? undefined : this.virtualizer.getOffsetForIndex(index, "start");
    if (!estimated) return undefined;
    return () => {
      this.virtualizer.scrollToOffset(estimated[0] + withinRow);
      this.synchronize?.(false);
      scheduleLayout(this.restoreFrame, () => {
        const row = this.virtualizer.elementsCache.get(id);
        if (!row?.isConnected) return undefined;
        const stream = this.owner.stream();
        const bounds = row.getBoundingClientRect();
        const offset = Math.min(withinRow, Math.max(0, bounds.height - 1));
        const delta = bounds.top - stream.getBoundingClientRect().top + offset;
        return Math.abs(delta) > 0.5
          ? () => this.virtualizer.scrollToOffset(stream.scrollTop + delta)
          : undefined;
      });
    };
  }

  private matchMeasurements(geometry: LogsReaderGeometry): VirtualItem[] | undefined {
    const { applied } = this;
    if (
      !applied?.phone ||
      geometry.filter !== applied.filterKey ||
      geometry.locale !== applied.locale ||
      geometry.rowCount !== applied.rows.length
    ) {
      return undefined;
    }
    const measured: VirtualItem[] = [];
    for (const { item, fingerprint } of geometry.measured) {
      const row = applied.rows[item.index];
      if (!row || logRowFingerprint(row) !== fingerprint) return undefined;
      measured.push({ ...item, key: row.id });
    }
    return measured;
  }

  /** While the reader scrolls, rows that turn out higher must not push the page around. */
  private adjustForReader(scrolling: boolean, autoFollow = this.owner.autoFollow()): void {
    const reading = scrolling && !autoFollow;
    this.virtualizer.shouldAdjustScrollPositionOnItemSizeChange = reading ? keepOffset : undefined;
    const scrollEndThreshold = autoFollow ? 120 : reading ? -1 : 0;
    if (this.virtualizer.options.scrollEndThreshold !== scrollEndThreshold) {
      this.virtualizer.setOptions({ ...this.virtualizer.options, scrollEndThreshold });
    }
  }

  private publish(): void {
    this.state.set({
      items: this.virtualizer.getVirtualItems(),
      height: this.virtualizer.getTotalSize(),
      rowKey: this.virtualizer.options.getItemKey,
    });
  }
}
