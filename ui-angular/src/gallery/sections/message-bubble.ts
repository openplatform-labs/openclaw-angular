import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  inject,
  type OnDestroy,
} from "@angular/core";
import type { MessageGroup as Group } from "@ui/lib/chat/chat-types.ts";
import type { AgentRunFrameRenderItem } from "@ui/pages/chat/chat-agent-run-grouping.ts";
import {
  ActivityGroup,
  MessageGroup,
  provideMessageBubbleViews,
  provideRewindConfirmationView,
  StreamGroup,
} from "../../app/chat/messages/bubble";
import { AgentRunFrame } from "../../app/chat/tools/rich-cards";
import type { ChatMessageGroupOptions } from "../../app/chat/tools/rich-cards/message-views";
import type {
  TranscriptFrameOptions,
  TranscriptStreamOptions,
  TranscriptStreamPart,
} from "../../app/chat/transcript/engine/transcript-props";
import { GalleryState } from "../gallery-state";
import * as fixtures from "./message-bubble-fixtures";

type Row =
  | { readonly kind: "group"; readonly group: Group; readonly options: ChatMessageGroupOptions }
  | {
      readonly kind: "activity";
      readonly groups: readonly Group[];
      readonly options: ChatMessageGroupOptions;
    }
  | {
      readonly kind: "stream";
      readonly parts: readonly TranscriptStreamPart[];
      readonly options: TranscriptStreamOptions;
    }
  | {
      readonly kind: "frame";
      readonly frame: AgentRunFrameRenderItem;
      readonly options: TranscriptFrameOptions;
    };
type Picture = {
  readonly label: string;
  readonly bubbles?: boolean;
  /** Shows the buttons and times, as a tap on the message does. */
  readonly revealed?: boolean;
  readonly rows: readonly Row[];
};

const group = (data: Group, options: Partial<ChatMessageGroupOptions> = {}): Row => ({
  kind: "group",
  group: data,
  options: { ...fixtures.options, ...options },
});
const stream = (
  parts: readonly TranscriptStreamPart[],
  options: TranscriptStreamOptions = {},
): Row => ({ kind: "stream", parts, options });

const conversation = (options: Partial<ChatMessageGroupOptions> = {}): readonly Row[] => [
  group(fixtures.question, options),
  group(fixtures.answer, { latestAssistant: true, ...options }),
];

/** The messages of a chat: people, agents, other sessions, and what an agent writes now. */
@Component({
  selector: "gallery-message-bubble",
  imports: [ActivityGroup, AgentRunFrame, GalleryState, MessageGroup, StreamGroup],
  template: `
    @for (picture of pictures; track picture.label) {
      <gallery-state [label]="picture.label">
        <div
          class="chat"
          [class.chat--bubbles]="picture.bubbles"
          [class.revealed]="picture.revealed"
        >
          <div class="chat-thread">
            @for (row of picture.rows; track $index) {
              <div class="chat-virtual-row">
                @switch (row.kind) {
                  @case ("group") {
                    <app-message-group [group]="row.group" [options]="row.options" />
                  }
                  @case ("activity") {
                    <app-activity-group
                      [groups]="row.groups"
                      [options]="row.options"
                      presentation="standalone"
                    />
                  }
                  @case ("stream") {
                    <app-stream-group [parts]="row.parts" [options]="row.options" />
                  }
                  @case ("frame") {
                    <app-agent-run-frame [frame]="row.frame" [options]="row.options" />
                  }
                }
              </div>
            }
          </div>
        </div>
      </gallery-state>
    }
  `,
  styles: `
    /* What the transcript gives its rows. */
    .chat-thread {
      container: chat-transcript / inline-size;
      max-width: 860px;
      margin-inline: auto;
      overflow-x: clip;
    }
  `,
  providers: [provideMessageBubbleViews()],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class MessageBubbleSection implements OnDestroy {
  private readonly stopRewind = provideRewindConfirmationView(inject(EnvironmentInjector));

  protected readonly pictures: readonly Picture[] = [
    { label: "A question and its answer", rows: conversation() },
    {
      label: "With their buttons and times",
      revealed: true,
      rows: [
        ...conversation({ onReact: fixtures.nothing }),
        group(fixtures.severalQuestions, fixtures.withReactions("prompt-1")),
        group(fixtures.severalAnswers, fixtures.withReactions("answer-1", "answer-3")),
        group(fixtures.peer, { onReact: fixtures.nothing }),
      ],
    },
    {
      label: "The same in bubbles, with their buttons and times",
      bubbles: true,
      revealed: true,
      rows: conversation({ bubbleMode: true, onReact: fixtures.nothing }),
    },
    {
      label: "The same in bubbles",
      bubbles: true,
      rows: conversation({ bubbleMode: true }),
    },
    {
      label: "Several messages of one sender, with reactions",
      rows: [
        group(fixtures.severalQuestions, fixtures.withReactions("prompt-1", "prompt-3")),
        group(fixtures.severalAnswers, fixtures.withReactions("answer-1", "answer-3")),
      ],
    },
    {
      label: "Several people, replies to each other, and a reply of the agent",
      rows: [
        group(fixtures.peer),
        group(fixtures.peerReply, fixtures.replies),
        group(fixtures.ownReply, fixtures.replies),
        group(fixtures.sharedAnswer, fixtures.replies),
        group(fixtures.externalReply),
      ],
    },
    {
      label: "Replies whose source is loading, lost, or only a name",
      rows: [
        group(fixtures.replyTo("pending"), fixtures.replies),
        group(fixtures.replyTo("missing"), fixtures.replies),
        group(fixtures.replyTo("missing", "Jordan Lee"), fixtures.replies),
      ],
    },
    {
      label: "Messages of other sessions, agents and automations",
      rows: [
        group(fixtures.forwardedAgent),
        group(fixtures.forwardedAutomation),
        group(fixtures.forwardedUnknown),
      ],
    },
    {
      label: "Sending: slow, failed, held, offline, and a message that steers the turn",
      rows: [
        ...(["submitting", "failed", "held", "waiting-reconnect"] as const).map((state) =>
          group(fixtures.sending(state), fixtures.sendActions(state)),
        ),
        group(fixtures.steering, fixtures.steer(false)),
        group(fixtures.steering, fixtures.steer(true)),
      ],
    },
    {
      label: "A long message closed and open",
      rows: [
        group(fixtures.long, { onToggleUserMessageExpanded: fixtures.nothing }),
        group(fixtures.long, {
          isUserMessageExpanded: () => true,
          onToggleUserMessageExpanded: fixtures.nothing,
        }),
      ],
    },
    {
      label: "Reasoning, text with a table and code, a stopped answer, and one that did not load",
      rows: [
        group(fixtures.reasoning, { showReasoning: true, isUserMessageExpanded: () => true }),
        group(fixtures.rich),
        group(fixtures.interrupted),
        group(fixtures.cut, fixtures.failedExpansion),
      ],
    },
    {
      label: "Pictures and files",
      rows: [group(fixtures.sentPictures), group(fixtures.answeredPicture)],
    },
    {
      label: "Context that was sent along, apps, and a conflict in the workspace",
      rows: [group(fixtures.workContext), group(fixtures.appContext), group(fixtures.conflict)],
    },
    {
      label: "Running: before the first word, while writing, and waiting for an approval",
      rows: [
        stream([fixtures.reading]),
        stream([fixtures.writing, fixtures.reading]),
        stream([fixtures.reading], { waitingApproval: true, runOutputTokens: 5_500 }),
      ],
    },
    {
      label: "A run with its tool calls, done and going on",
      rows: [
        { kind: "frame", frame: fixtures.finishedRun, options: fixtures.frameOptions },
        { kind: "frame", frame: fixtures.activeRun, options: fixtures.frameOptions },
      ],
    },
    {
      label: "Work without an answer",
      rows: [{ kind: "activity", groups: [fixtures.tools], options: fixtures.options }],
    },
  ];

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => {
      for (const element of nativeElement.querySelectorAll(".revealed .chat-group")) {
        element.classList.add("chat-group--meta-revealed");
      }
    });
  }

  ngOnDestroy(): void {
    this.stopRewind();
  }
}
