import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { GuardedTranscriptItem } from "@ui/pages/chat/components/chat-transcript-render-guard.ts";
import type { NativeTranscriptView } from "@ui/pages/chat/components/chat-transcript-rows.ts";
import { createAngularRenderLifecycle } from "../../../../pages/chat/platform/render-lifecycle";
import { createChatRunView } from "../../../../pages/chat/run-engine";
import { createRunHost } from "../../../../pages/chat/run-engine/testing/chat-run-host";
import {
  createChatScrollState,
  followChatTranscript,
} from "../../../../pages/chat/thread-model/chat-scroll-state";
import { createTranscript, type TranscriptOptions } from "../transcript";
import type { TranscriptHeaderView, TranscriptRowView } from "../transcript-props";
import {
  provideTranscriptViews,
  TranscriptRowContext,
  TranscriptRowRemoval,
} from "../transcript-row-context";
import { TranscriptRowsDirective } from "../transcript-rows.directive";

/** A row of these tests: one message with a height. */
export type TestRow = { key: string; height: number; text?: string };

/** The rows for which a view was made, those told to leave the page, and those destroyed. */
export const rowViews = {
  created: [] as string[],
  leaving: [] as { key: string; onPage: boolean }[],
  destroyed: [] as string[],
};

// SAFETY: These tests render their own rows, not those of the projection. Both ends are here.
const viewOf = (row: TestRow) => row as unknown as TranscriptRowView & NativeTranscriptView;
const rowOf = (view: TranscriptRowView) => view as unknown as TestRow;

@Component({
  selector: "app-test-row",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p class="bubble" [attr.data-message-id]="row().key" [attr.data-height]="row().height">
    {{ row().text ?? row().key }}
  </p>`,
})
class TestRowComponent {
  readonly view = input.required<TranscriptRowView>();
  protected readonly row = computed(() => rowOf(this.view()));

  constructor() {
    const context = inject(TranscriptRowContext);
    const removal = inject(TranscriptRowRemoval);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const { key } = context;
    let last = "";
    effect(() => {
      if (!last) {
        last = key();
        rowViews.created.push(last);
        removal.onRemove(() => rowViews.leaving.push({ key: last, onPage: element.isConnected }));
      }
    });
    inject(DestroyRef).onDestroy(() => rowViews.destroyed.push(last));
  }
}

@Component({
  selector: "app-test-header",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button type="button">{{ view().history?.loading ? "loading" : "earlier" }}</button>`,
})
class TestHeaderComponent {
  readonly view = input.required<TranscriptHeaderView>();
}

export const testViews = provideTranscriptViews({
  row: TestRowComponent,
  header: TestHeaderComponent,
});

export const testRows = (count: number, from = 0, height = 100): TestRow[] =>
  Array.from({ length: count }, (_, index) => ({ key: `row:${from + index}`, height }));

type PaneOptions = Pick<TranscriptOptions, "history" | "filtered"> & {
  rows?: TestRow[];
  fields?: Partial<ChatPageHost>;
};
let paneOptions: PaneOptions = {};
let paneCount = 0;

/** A pane with the real scroll state, follow rules and engine, and the rows of a test. */
@Component({
  selector: "app-test-pane",
  imports: [TranscriptRowsDirective],
  template: `<div class="chat-slot">
    <div class="chat-thread" tabindex="0" role="log">
      <ng-container [transcriptRows]="element()" />
    </div>
  </div>`,
})
class TestPaneComponent {
  readonly #options = paneOptions;
  /** Scroll positions are kept by pane, so each test gets its own. */
  readonly paneId = `pane-${++paneCount}`;
  readonly host = createRunHost(null, { chatHasAutoScrolled: true, ...this.#options.fields }).host;
  readonly rows = signal(this.#options.rows ?? testRows(20));
  readonly sessionKey = signal(this.host.sessionKey);
  readonly header = signal<{ view: TranscriptHeaderView; height: number } | null>(null);
  readonly presented = signal(true);
  readonly element = signal<HTMLElement | undefined>(undefined);
  readonly scroll = createChatScrollState(this.host);
  readonly transcript = createTranscript({
    ...this.#options,
    paneId: this.paneId,
    host: this.host,
    scroll: this.scroll,
  });

  constructor() {
    this.host.renderLifecycle = createAngularRenderLifecycle({
      host: this,
      presented: this.presented,
      read: () => this.rows(),
    });
    followChatTranscript({ host: this.host, run: createChatRunView(this.host) });
    const guarded = computed(() => {
      const items = new Map(
        this.rows().map((row) => [row.key, new GuardedTranscriptItem([row], viewOf(row))]),
      );
      return this.rows().map((row) => ({
        kind: "item" as const,
        key: row.key,
        retainDom: true,
        estimatedSize: 100,
        item: row,
        content: items.get(row.key),
      }));
    });
    effect(() => {
      this.transcript.revision();
      const rows = guarded();
      const header = this.header();
      const presented = this.presented();
      this.element.set(
        this.transcript.renderSession(this.sessionKey(), (session) => {
          const keys = new Map(rows.map(({ key }) => [key, key]));
          session.syncMessageRows(keys, keys);
          session.layout.ready = true;
          return session.render(
            rows,
            (row) => (row as (typeof rows)[number]).content,
            null,
            false,
            header && { content: header.view, height: header.height },
            presented,
          );
        }),
      );
    });
  }
}

export function mountTranscriptPane(options: PaneOptions = {}) {
  paneOptions = options;
  const fixture = TestBed.createComponent(TestPaneComponent);
  const page: HTMLElement = fixture.nativeElement;
  document.body.append(page);
  TestBed.tick();
  const pane = fixture.componentInstance;
  const scroller = page.querySelector<HTMLElement>(".chat-thread")!;
  const row = (key: string) =>
    scroller.querySelector<HTMLElement>(`[data-virtual-row-key="${key}"]`) ?? undefined;
  return {
    fixture,
    pane,
    host: pane.host,
    scroll: pane.scroll,
    transcript: pane.transcript,
    scroller,
    row,
    /** Where the content of a row starts on the screen. */
    top: (key: string) => row(key)?.querySelector(".bubble")?.getBoundingClientRect().top,
    /** The rows that a reader can see, from top to bottom. */
    visible: () =>
      [...scroller.querySelectorAll<HTMLElement>(".chat-virtual-row:not([data-prepared-row])")]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.bottom > 0 && rect.top < scroller.clientHeight;
        })
        .map((element) => element.dataset["virtualRowKey"]),
    atEnd: () => scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 1,
  };
}
