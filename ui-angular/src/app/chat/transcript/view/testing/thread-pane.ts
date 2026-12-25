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
import { persistedMessageEntryId } from "@ui/pages/chat/chat-thread-items.ts";
import { createRunHost } from "../../../../pages/chat/run-engine/testing/chat-run-host";
import { createChatScrollState } from "../../../../pages/chat/thread-model/chat-scroll-state";
import { createTranscript } from "../../engine/transcript";
import type {
  TranscriptHeaderView,
  TranscriptProps,
  TranscriptRowView,
} from "../../engine/transcript-props";
import { provideTranscriptViews, TranscriptRowContext } from "../../engine/transcript-row-context";
import { TranscriptRowsDirective } from "../../engine/transcript-rows.directive";
import { createTranscriptView, type TranscriptViewOptions } from "../transcript-view";
import { threadProps, withProps } from "./thread-fixtures";

export { conversation, threadMessage, threadProps } from "./thread-fixtures";

type Shown = { key: string; entryId?: string; role: string; text: string };

function textOf(message: unknown): string {
  const { content } = message as { content?: unknown };
  return typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((part) => String((part as { text?: unknown }).text ?? "")).join("")
      : "";
}

/** The messages of a row as plain text. The real row views are made later. */
export function messagesOf(view: TranscriptRowView): Shown[] {
  switch (view.kind) {
    case "group":
      return view.group.messages.map(({ key, message }) => ({
        key,
        entryId: persistedMessageEntryId(message) ?? undefined,
        role: view.group.role,
        text: textOf(message),
      }));
    case "frame":
      return view.frame.parts.flatMap((part) =>
        part.kind === "group"
          ? part.messages.map(({ key, message }) => ({
              key,
              entryId: persistedMessageEntryId(message) ?? undefined,
              role: part.role,
              text: textOf(message),
            }))
          : part.kind === "stream-run"
            ? streamed(part.parts, view.options.streamOptions.resolveLiveStream)
            : [],
      );
    case "realtime":
      return view.entries.map(({ id, role, text }) => ({ key: id, role, text }));
    case "stream":
      return streamed(view.parts, view.options.resolveLiveStream);
    default:
      return [];
  }
}

type StreamView = Extract<TranscriptRowView, { kind: "stream" }>;
const streamed = (
  parts: StreamView["parts"],
  resolve: StreamView["options"]["resolveLiveStream"],
): Shown[] =>
  parts.flatMap((part) =>
    part.kind === "stream"
      ? [{ key: part.key, role: "assistant", text: (resolve?.(part) ?? part).text }]
      : [],
  );

/** How often each row rendered, by row key. */
export const renders = new Map<string, number>();

@Component({
  selector: "app-thread-message",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: "{{ message().text }}",
  host: {
    class: "chat-bubble",
    "[attr.data-message-id]": "message().key",
    "[attr.data-entry-id]": "message().entryId",
    "[attr.data-role]": "message().role",
    "data-height": "80",
  },
})
class ThreadMessageComponent {
  readonly message = input.required<Shown>();

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const row = inject(TranscriptRowContext);
    effect((onCleanup) => {
      const ref = row.messageElementRef(this.message().key);
      ref(element);
      onCleanup(() => ref());
    });
  }
}

@Component({
  selector: "app-thread-row",
  imports: [ThreadMessageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div [attr.data-kind]="view().kind">
    @for (work of folded(); track work.key) {
      <button
        type="button"
        class="work"
        [attr.aria-expanded]="work.expanded"
        (click)="work.toggle()"
      ></button>
    }
    @for (message of messages(); track message.key) {
      <app-thread-message [message]="message" />
    } @empty {
      <p data-height="40"></p>
    }
  </div>`,
})
class ThreadRowComponent {
  readonly view = input.required<TranscriptRowView>();
  readonly #context = inject(TranscriptRowContext);
  /** The work of a run, which the reader can open. */
  protected readonly folded = computed(() => {
    const view = this.view();
    if (view.kind !== "frame") {
      return [];
    }
    const { isWorkExpanded, onToggleWork } = view.options;
    return view.frame.parts.flatMap(({ kind, key }) => {
      const expanded = kind === "work-group" && isWorkExpanded(key);
      return kind === "work-group"
        ? [{ key, expanded, toggle: () => onToggleWork(key, expanded) }]
        : [];
    });
  });
  protected readonly messages = computed(() => {
    const key = this.#context.key();
    renders.set(key, (renders.get(key) ?? 0) + 1);
    return messagesOf(this.view());
  });
}

@Component({
  selector: "app-thread-header",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (view().history; as history) {
      <button type="button" class="history" (click)="history.showEarlier()">
        {{ history.error ?? (history.loading ? "loading" : "earlier") }}
      </button>
    }
    @if (view().context; as context) {
      <button type="button" class="context" (click)="context.toggle()">
        {{ context.expanded ? "hide" : "show" }}
      </button>
    }
  `,
})
class ThreadHeaderComponent {
  readonly view = input.required<TranscriptHeaderView>();
}

export const threadViews = provideTranscriptViews({
  row: ThreadRowComponent,
  header: ThreadHeaderComponent,
});

type ThreadPaneOptions = {
  props?: Partial<TranscriptProps>;
  fields?: Partial<ChatPageHost>;
  headerSupplement?: TranscriptViewOptions["headerSupplement"];
};
let paneOptions: ThreadPaneOptions = {};
let paneCount = 0;

@Component({
  selector: "app-thread-pane",
  imports: [TranscriptRowsDirective],
  template: `<div class="chat-slot">
    <div class="chat-thread" tabindex="0" role="log">
      @let body = view.body();
      @if (body.kind === "rows") {
        <ng-container [transcriptRows]="body.element" />
      } @else {
        <p class="placeholder">{{ body.kind }}</p>
      }
    </div>
  </div>`,
})
class ThreadPaneComponent {
  readonly #options = paneOptions;
  readonly host = createRunHost(null, { chatHasAutoScrolled: true, ...this.#options.fields }).host;
  /** Scroll positions and searches are kept by pane, so each test gets its own. */
  readonly paneId = `pane-${++paneCount}`;
  readonly props = signal(
    threadProps(withProps(this.#options.props ?? {}, { paneId: this.paneId })),
  );
  readonly scroll = createChatScrollState(this.host);
  readonly transcript = createTranscript({
    paneId: this.paneId,
    host: this.host,
    scroll: this.scroll,
  });
  readonly view = createTranscriptView({
    transcript: this.transcript,
    props: this.props,
    headerSupplement: this.#options.headerSupplement,
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => renders.clear());
  }
}

/** A pane with the real engine, projection and view model, and rows of plain text. */
export function mountThreadPane(options: ThreadPaneOptions = {}) {
  paneOptions = options;
  renders.clear();
  const fixture = TestBed.createComponent(ThreadPaneComponent);
  const page: HTMLElement = fixture.nativeElement;
  document.body.append(page);
  TestBed.tick();
  const { paneId, host, props, scroll, transcript, view } = fixture.componentInstance;
  const scroller = page.querySelector<HTMLElement>(".chat-thread")!;
  return {
    fixture,
    injector: fixture.componentRef.injector,
    paneId,
    host,
    props,
    scroll,
    transcript,
    view,
    scroller,
    patch: (next: Partial<TranscriptProps>) => props.update((current) => withProps(current, next)),
    texts: () =>
      [...scroller.querySelectorAll(".chat-bubble")].map((bubble) => bubble.textContent?.trim()),
    bubble: (text: string) =>
      [...scroller.querySelectorAll<HTMLElement>(".chat-bubble")].find(
        (element) => element.textContent?.trim() === text,
      ),
  };
}
