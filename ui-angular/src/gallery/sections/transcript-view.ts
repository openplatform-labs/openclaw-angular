import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  viewChildren,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { compileTranscriptSearch } from "@ui/pages/chat/chat-transcript-query.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import type { TranscriptProps } from "../../app/chat/transcript/engine/transcript-props";
import { ChatConversationHistoryError } from "../../app/chat/transcript/view/chat-conversation-history-error";
import { createThreadApplication } from "../../app/chat/transcript/view/testing/thread-context";
import {
  conversation,
  threadMessage,
} from "../../app/chat/transcript/view/testing/thread-fixtures";
import { ThreadViewPane } from "../../app/chat/transcript/view/testing/thread-view-pane";
import { CHAT_OUTBOX_RECOVERY_STORES, PaneOutboxRecovery } from "../../app/pages/chat/send-engine";
import {
  recoveryHost,
  recoveryStores,
  savedDraft,
} from "../../app/pages/chat/send-engine/testing/outbox-recovery-fixture";
import { GalleryState } from "../gallery-state";

registerEnglishCatalog(registerChatComposerEnglish);

type State = {
  readonly label: string;
  readonly props: Partial<TranscriptProps>;
  readonly mobile?: boolean;
  readonly below?: boolean;
  /** Opens the search with this text. */
  readonly search?: string;
  /** Points at a mark of the rail, where there is room for it. */
  readonly rail?: boolean;
  readonly tall?: boolean;
};

const nothing = () => undefined;
const START = Date.now() - 3_600_000;
const say = (role: string, text: string, id: number, extra = {}) =>
  threadMessage(role, text, id, { timestamp: START + id * 60_000, ...extra });

const chat = [
  say("user", "The transcript jumps when older messages arrive. Can you find out why?", 1),
  say(
    "assistant",
    "Rows above the reader are measured **after** they are drawn, so their height changes once more.\n\n1. The estimate is `96px` for every row.\n2. A table is much taller.\n\n```ts\nconst before = scroller.scrollTop;\nrows.prepend(older);\nscroller.scrollTop = before + older.height;\n```\n\n| Row | Estimated | Measured |\n| --- | --- | --- |\n| Text | 96 | 88 |\n| Table | 96 | 312 |",
    2,
  ),
  say("user", "Then measure them first.", 3),
  say(
    "assistant",
    "Done. The first visible message keeps its place now, also with a table above it.",
    4,
  ),
];
const long = Array.from({ length: 60 }, (_, index) => {
  const id = index + 1;
  return index % 2 === 0
    ? say("user", `Question ${id}: what does the log of build ${id} say?`, id)
    : say("assistant", `Build ${id} passed. ${"Nothing in its log needs work. ".repeat(3)}`, id);
});
const older = (extra: Partial<NonNullable<TranscriptProps["historyPagination"]>> = {}) => ({
  hasMore: true,
  loading: false,
  connected: true,
  error: null,
  onShowEarlier: nothing,
  ...extra,
});
const session = {
  key: "agent:main:main",
  kind: "direct" as const,
  updatedAt: START,
  hasMessages: true,
};
const loading: Partial<TranscriptProps> = {
  loading: true,
  messages: [],
  selectedSession: session,
};

const STATES: readonly State[] = [
  { label: "A conversation", props: { messages: chat }, tall: true },
  { label: "With bubbles", props: { messages: chat.slice(2), chatBubbleMode: true } },
  {
    label: "Tool calls before the context was compacted",
    props: {
      showToolCalls: true,
      messages: [
        say("user", "Look at the files.", 1),
        ...["read", "exec", "web_fetch"].map((toolName, index) =>
          say("toolResult", "The check completed.", index + 2, { toolName, toolCallId: toolName }),
        ),
        say("system", "Compaction", 5, {
          __openclaw: { id: "entry-5", seq: 5, kind: "compaction" },
        }),
        say("assistant", "Done with the files.", 6),
      ],
    },
  },
  {
    label: "A reply that is written now",
    props: {
      messages: chat.slice(0, 1),
      runId: "run-1",
      runWorking: true,
      stream: "Rows above the reader are measured **after** they are drawn, so",
      streamStartedAt: Date.now() - 12_000,
    },
  },
  { label: "New messages below", props: { messages: long }, below: true },
  {
    label: "Older messages can be loaded",
    props: { messages: chat.slice(2), historyPagination: older() },
  },
  {
    label: "Older messages are loading",
    props: { messages: chat.slice(2), historyPagination: older({ loading: true }) },
  },
  {
    label: "Older messages could not be loaded",
    props: { messages: chat.slice(2), historyPagination: older({ error: "The gateway is busy" }) },
  },
  {
    label: "A side chat with its context hidden",
    props: {
      messages: [
        ...chat.slice(0, 2).map((message, index) => ({
          ...message,
          __openclaw: {
            ...message.__openclaw,
            transcriptPosition: { source: "parent", rawSeq: index + 1, inherited: true },
          },
        })),
        ...chat.slice(2),
      ],
      selectedSession: { ...session, createdSurface: "side-chat" },
    },
  },
  { label: "Loading, in a panel", props: loading },
  { label: "Loading, on a phone", props: loading, mobile: true },
  { label: "No messages", props: { messages: [] } },
  { label: "Search with matches", props: { messages: long }, search: "Build 5" },
  { label: "Search without a match", props: { messages: chat }, search: "deployment" },
  { label: "The position rail with a preview", props: { messages: long }, rail: true, tall: true },
];

const recovery = `<openclaw-chat-outbox-recovery [state]="host" identity="gallery" />`;

@Component({
  selector: "gallery-saved-input",
  imports: [PaneOutboxRecovery],
  template: recovery,
  providers: [
    {
      provide: CHAT_OUTBOX_RECOVERY_STORES,
      useValue: recoveryStores([
        savedDraft("Compare the two builds and tell me which test became slower"),
        savedDraft("", { attachmentNames: ["release-notes-for-the-september-build.pdf"] }),
      ]),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavedInput {
  protected readonly host = recoveryHost();
}

@Component({
  selector: "gallery-unread-input",
  imports: [PaneOutboxRecovery],
  template: recovery,
  providers: [{ provide: CHAT_OUTBOX_RECOVERY_STORES, useValue: recoveryStores(undefined) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnreadInput {
  protected readonly host = recoveryHost();
}

/** The messages of a conversation in their scrolling area, with everything around them. */
@Component({
  selector: "gallery-transcript-view",
  imports: [ChatConversationHistoryError, GalleryState, SavedInput, ThreadViewPane, UnreadInput],
  template: `
    @for (state of states; track state.label) {
      <gallery-state [label]="state.label">
        <app-thread-view-pane
          [props]="state.props"
          [mobile]="state.mobile ?? false"
          [below]="state.below"
          [class.tall]="state.tall"
          [class.phone]="state.mobile"
        />
      </gallery-state>
    }
    <gallery-state label="The history could not be read">
      <div class="error">
        <div class="chat-history-error" role="alert">
          <app-chat-conversation-history-error message="The gateway is busy" />
        </div>
      </div>
    </gallery-state>
    <gallery-state label="Input that was saved and lost its conversation">
      <gallery-saved-input />
    </gallery-state>
    <gallery-state label="Saved input that could not be read">
      <gallery-unread-input />
    </gallery-state>
  `,
  styles: `
    app-thread-view-pane,
    .error {
      height: 380px;
      border: 1px solid var(--border);
      background: var(--bg);
    }

    .tall {
      height: 640px;
    }

    .phone {
      max-width: 400px;
    }

    .error {
      container: chat-conversation / size;
      display: flex;
    }

    .chat-history-error {
      flex: 1;
    }
  `,
  providers: [createThreadApplication().provider],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TranscriptViewSection {
  protected readonly states = STATES;
  private readonly panes = viewChildren(ThreadViewPane);
  private readonly elements = viewChildren(ThreadViewPane, { read: ElementRef<HTMLElement> });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      STATES.forEach(({ search, rail }, index) => {
        const pane = this.panes()[index];
        if (search !== undefined && pane) {
          const state = getTranscriptState(pane.paneId).search;
          state.toggle();
          state.setQuery(compileTranscriptSearch(search));
        }
        if (rail) {
          const element: HTMLElement = this.elements()[index]!.nativeElement;
          const timer = setInterval(() => {
            const marks = element.querySelectorAll(".chat-position-rail__marker");
            const mark = marks[marks.length - 6];
            if (mark?.checkVisibility()) {
              mark.dispatchEvent(new PointerEvent("pointerenter"));
              clearInterval(timer);
            }
          }, 100);
          destroyRef.onDestroy(() => clearInterval(timer));
        }
      });
    });
  }
}
