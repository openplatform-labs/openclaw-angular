import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  signal,
  untracked,
  ViewEncapsulation,
  type WritableSignal,
} from "@angular/core";
import type { GatewayBrowserClient, GatewayEventFrame } from "@ui/api/gateway.ts";
import type { ChatGoalDraftMode, HumanMention } from "@ui/lib/chat/chat-types.ts";
import { replaceSlashCommands, SLASH_COMMANDS } from "@ui/lib/chat/commands.ts";
import {
  ComposerEditorView,
  ComposerWidth,
  createComposerEditor,
  PrivateDraftReviewHost,
  type ComposerEditor,
  type ComposerEditorDraft,
  type ComposerEditorProps,
  type ComposerWidthOptions,
} from "../../app/chat/composer/editor";
import { ComposerElement } from "../../app/pages/chat/composer-state/composer-element";
import type { ComposerDictationSnapshot } from "../../app/pages/chat/composer-state/composer-dictation-state";
import { reviewPrivateComposerDraft } from "../../app/pages/chat/platform/private-composer-recovery-dialog";
import { CdsButton } from "../../app/shared/carbon/elements/button";
import { GalleryState } from "../gallery-state";

const LONG = Array.from(
  { length: 24 },
  (_, line) => `Line ${line + 1} of a draft that is longer than the field and scrolls in it.`,
).join("\n");
const PEOPLE = "@Alexandra Constantinescu please check $clawhub with @Bob before ";
const LINKED = `${PEOPLE}[Release plan](/chat?session=agent%3Amain%3Arelease) is done.`;

const mention = (profileId: string, label: string): HumanMention => {
  const start = LINKED.indexOf(label);
  return { profileId, start, end: start + label.length };
};
const MENTIONS = [mention("alex", "@Alexandra Constantinescu"), mention("bob", "@Bob")];

replaceSlashCommands([
  ...SLASH_COMMANDS,
  {
    key: "clawhub",
    name: "clawhub",
    description: "Find skills",
    source: "skill",
    skillReferenceable: true,
    skillDisplayName: "ClawHub",
  },
]);

type Demo = {
  readonly label: string;
  readonly id: string;
  readonly editor: ComposerEditor;
  readonly queued?: boolean;
};

let answered: ((event: GatewayEventFrame) => void) | undefined;

/** The state of a draft without a page behind it. */
function createDemo(
  id: string,
  label: string,
  options: {
    draft?: string;
    mentions?: readonly HumanMention[];
    props?: Partial<ComposerEditorProps>;
    goal?: ChatGoalDraftMode;
    dictation?: string;
    queued?: boolean;
    sent?: (text: string) => void;
  } = {},
): Demo {
  const element = new ComposerElement();
  const draft = signal(options.draft ?? "");
  const mentions = signal(options.mentions ?? []);
  const goal = signal(options.goal ?? null);
  const composer: ComposerEditorDraft = {
    draft,
    mentions,
    attachments: signal([]),
    pendingAttachmentReads: signal(0),
    replyTarget: signal(null),
    recalling: signal(false),
    element,
    controller: { attachmentControls: () => ({}) },
    noteEdit: () => undefined,
    historyKey: () => false,
    setDraft(text, next) {
      draft.set(text);
      if (next) {
        mentions.set(next);
      }
    },
  };
  effect(() => {
    const text = options.dictation ? `${draft()} ${options.dictation}`.trim() : draft();
    if (element.current() && !untracked(element.composing)) {
      element.write(text);
    }
  });
  const dictation: ComposerDictationSnapshot = {
    active: options.dictation !== undefined,
    connecting: false,
    finalizing: false,
    transcribing: false,
    recordingAudio: false,
    locksComposer: options.dictation !== undefined,
    transcript: options.dictation ?? "",
    inputLevel: undefined,
    error: null,
    recoveredInsertOffered: false,
    canInsertRecovered: false,
  };
  const props: ComposerEditorProps = {
    sessionKey: id,
    connected: true,
    canSend: true,
    disabledReason: null,
    assistantName: "Molty",
    queue: [],
    sending: false,
    sessions: null,
    modelCatalog: [],
    modelSwitching: false,
    onSend: () => {
      options.sent?.(draft());
      draft.set("");
      mentions.set([]);
      return undefined;
    },
    ...options.props,
  };
  const editor = createComposerEditor({
    props: signal(props),
    composer,
    goal: {
      mode: goal,
      submitting: signal(false),
      activateDraft: () => false,
      restoreCommand: () => false,
      cancel: () => goal.set(null),
      submit: async () => goal.set(null),
    },
    dictation: { snapshot: signal(dictation) },
    paneId: signal(id),
    scopeKey: signal(id),
    basePath: "",
  });
  return { id, label, editor, queued: options.queued };
}

@Component({
  selector: "gallery-composer-editor",
  imports: [CdsButton, ComposerEditorView, ComposerWidth, GalleryState, PrivateDraftReviewHost],
  template: `
    @for (demo of demos; track demo.id) {
      <gallery-state [label]="demo.label">
        <div
          class="agent-chat__input demo-input"
          [class.agent-chat__input--submit-queued]="demo.queued"
          [id]="demo.id"
        >
          <div class="demo-row">
            <openclaw-composer-editor [editor]="demo.editor" />
          </div>
        </div>
      </gallery-state>
    }
    <p role="status">Sent: {{ sent() }}</p>

    <gallery-state label="Phone, before the text gets focus">
      <div
        class="agent-chat__composer-shell"
        data-mobile-composer="true"
        data-composer-resting="true"
      >
        <div class="agent-chat__input demo-input demo-input--resting">
          <openclaw-composer-editor [editor]="resting.editor" />
        </div>
      </div>
    </gallery-state>

    <gallery-state label="Width: drag the left edge, or use its arrow keys">
      <div class="demo-page">
        <div #shell class="agent-chat__composer-shell demo-shell" [style.width]="width()">
          <div #field class="agent-chat__input demo-input">
            <div class="demo-row">
              <openclaw-composer-editor [editor]="resizable.editor" />
            </div>
          </div>
          <openclaw-composer-width [options]="widthOptions()" [shell]="shell" [field]="field" />
        </div>
      </div>
    </gallery-state>

    <gallery-state label="Review of a private draft">
      <cds-button id="review" size="md" (click)="review()">Review</cds-button>
      <span role="status">{{ outcome() }}</span>
    </gallery-state>
    <openclaw-private-draft-review-host />
  `,
  // A stand-in for the frame of the composer, which another unit draws.
  styles: `
    .demo-input {
      box-sizing: border-box;
      max-width: 48rem;
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--card);
      --chat-composer-radius: 14px;
    }

    .demo-row {
      display: flex;
      padding: var(--chat-composer-editor-inset-block) var(--chat-composer-editor-scroll-inset);
    }

    .demo-input--resting {
      padding: 7px 14px;
    }

    .demo-page {
      display: flex;
      justify-content: center;
    }

    .demo-shell {
      position: relative;
      max-width: 100%;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ComposerEditorSection {
  protected readonly sent: WritableSignal<string> = signal("nothing");
  protected readonly outcome = signal("");
  protected readonly width = signal("600px");
  protected readonly widthOptions = computed((): ComposerWidthOptions => ({
    chatMessageMaxWidth: this.width(),
    onComposerWidthChange: (value) => this.width.set(value ?? "600px"),
    getTranscriptElement: () => null,
  }));

  protected readonly demos = [
    createDemo("empty", "Empty", { sent: (text) => this.sent.set(text) }),
    createDemo("draft", "Draft", { draft: "Please summarize the last release.\nIn three points." }),
    createDemo("people", "People, a skill and a session", { draft: LINKED, mentions: MENTIONS }),
    createDemo("long", "Longer than the field", { draft: LONG }),
    createDemo("command", "A command that takes text", {
      draft: `/${SLASH_COMMANDS.find(({ args, argOptions }) => args && !argOptions)?.name} `,
    }),
    createDemo("prediction", "Prediction", {
      props: {
        // SAFETY: the prediction only sends this one request.
        gatewayClient: {
          request: async () => ({
            text: "Show me the smaller implementation first, and explain what it leaves out.",
          }),
        } as unknown as GatewayBrowserClient,
        composerPredictions: {
          enabled: true,
          active: true,
          gateway: {
            subscribeEvents: (listener) => {
              answered = listener;
              return () => undefined;
            },
          },
        },
      },
    }),
    createDemo("goal", "Goal", { goal: { action: "start" } }),
    createDemo("dictation", "Dictation", { draft: "Please", dictation: "book the room for" }),
    createDemo("queued", "Waits for the conversation", { draft: "Ship it", queued: true }),
    createDemo("disabled", "Without permission", { props: { canSend: false } }),
    createDemo("rtl", "Right to left", { draft: "אפשר לסכם את הגרסה האחרונה?" }),
  ];
  protected readonly resting = createDemo("resting", "", {
    draft: "A draft that is longer than the one line between the buttons of the phone composer",
  });
  protected readonly resizable = createDemo("resizable", "");

  constructor() {
    effect((onCleanup) => {
      const timer = setTimeout(() =>
        answered?.({
          type: "event",
          event: "chat",
          payload: { sessionKey: "prediction", runId: "run", state: "final" },
        }),
      );
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected review(): void {
    void reviewPrivateComposerDraft({
      text: "This stays in the tab.\nNobody else has seen it.",
      attachments: [{ id: "notes", mimeType: "text/plain", fileName: "interview-notes.txt" }],
      hasGoal: true,
      pendingReads: 1,
      isCurrent: () => true,
      signal: new AbortController().signal,
    }).then((discard) => this.outcome.set(discard ? "Discarded" : "Kept"));
  }
}
