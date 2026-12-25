import {
  afterNextRender,
  afterRenderEffect,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  untracked,
  viewChild,
  viewChildren,
} from "@angular/core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { mediaQuery, NARROW } from "../../../shared/settings-kit/media-query";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { LoadingState } from "../../../shared/ui/loading-state";
import { indexOfLogRow } from "../state/log-rows";
import { formatLogTime, logTimeCells } from "../state/log-time";
import { LogsStore } from "../state/logs.store";
import { LogReaderScroll } from "./log-reader-scroll";
import { LogWindow } from "./log-window";

/** The lines of the log, newest at the bottom. Only the rows in view are in the document. */
@Component({
  selector: "app-log-stream",
  imports: [LoadingState, SettingsEmpty, TranslatePipe],
  templateUrl: "./log-stream.html",
  styleUrl: "./log-stream.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogStream {
  protected readonly store = inject(LogsStore);
  private readonly application = inject(ApplicationRef);
  private readonly stream = viewChild.required<ElementRef<HTMLElement>>("stream");
  private readonly rowElements = viewChildren<ElementRef<HTMLElement>>("row");
  private readonly phone = mediaQuery(NARROW);
  /** Angular draws right now, and will draw a new layout by itself. */
  private rendering = false;

  private readonly window = new LogWindow({
    stream: () => untracked(this.stream).nativeElement,
    autoFollow: () => untracked(this.store.autoFollow),
    render: () => {
      if (!this.rendering) this.application.tick();
    },
  });

  protected readonly timeWidth = computed(() => `${logTimeCells(this.store.timeFormat())}ch`);
  protected readonly height = computed(() => this.window.layout().height);
  protected readonly rows = computed(() => {
    const rows = this.store.rows();
    const format = this.store.timeFormat();
    // The layout may be one step behind. Looked up in the present rows, elements that stay are kept.
    return this.window.layout().items.flatMap(({ key, start }) => {
      const index = typeof key === "number" ? indexOfLogRow(rows, key) : undefined;
      if (index === undefined) return [];
      const { id, level, message, raw, subsystem, time } = rows[index]!;
      return [
        {
          id,
          index,
          offset: `translateY(${start}px)`,
          level: level ?? "",
          subsystem: subsystem ?? "",
          text: message ?? raw,
          time: formatLogTime(time, format),
        },
      ];
    });
  });

  constructor() {
    const release = this.store.attachViewport(this.window);
    let reader: LogReaderScroll | undefined;
    // Before the window listens to scrolling, so that it knows who scrolls.
    afterNextRender(() => {
      reader = new LogReaderScroll({
        stream: this.stream().nativeElement,
        window: this.window,
        autoFollow: () => untracked(this.store.autoFollow),
        setAutoFollow: (follow) => this.store.setAutoFollow(follow),
        readerInput: () => this.store.readerInput(),
      });
    });

    this.whileRendering(() => {
      this.window.apply({
        rows: this.store.rows(),
        filterKey: this.store.filterKey(),
        locale: getLocale(),
        phone: this.phone(),
        autoFollow: this.store.autoFollow(),
      });
    });
    const layoutKey = computed(() => this.window.layout().rowKey);
    this.whileRendering(() => {
      this.height();
      layoutKey();
      this.window.settle();
    });
    let measured = new Set<HTMLElement>();
    this.whileRendering(() => {
      const previous = measured;
      measured = new Set(this.rowElements().map((row) => row.nativeElement));
      this.window.measure(null);
      for (const element of measured) {
        if (!previous.has(element)) this.window.measure(element);
      }
    });

    const resizeFrame = {};
    createResizeObserver(
      () => [this.stream().nativeElement],
      () => scheduleLayout(resizeFrame, () => () => this.window.settle()),
    );
    inject(DestroyRef).onDestroy(() => {
      cancelLayout(resizeFrame);
      release();
      reader?.destroy();
      this.window.destroy();
    });
  }

  private whileRendering(update: () => void): void {
    afterRenderEffect(() => {
      this.rendering = true;
      try {
        update();
      } finally {
        this.rendering = false;
      }
    });
  }
}
