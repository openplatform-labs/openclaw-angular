import { computed, effect, signal, untracked, type WritableSignal } from "@angular/core";
import type {
  ChatAttachment,
  ChatGoalDraftMode,
  ChatQueueItem,
  ChatReplyTarget,
  HumanMention,
} from "@ui/lib/chat/chat-types.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import {
  ComposerElement,
  type ChatGoalState,
  type ComposerDictationSnapshot,
  type ComposerDictationState,
} from "../../../../pages/chat/composer-state";
import { createComposerEditor, type ComposerEditorDraft } from "../../editor";
import { createChatComposer, type ChatComposerView } from "../composer/chat-composer-state";
import type { ComposerViewProps } from "../composer/composer-view-props";

const nothing = () => undefined;

const IDLE_DICTATION: ComposerDictationSnapshot = {
  active: false,
  connecting: false,
  finalizing: false,
  transcribing: false,
  recordingAudio: false,
  locksComposer: false,
  transcript: "",
  inputLevel: undefined,
  error: null,
  recoveredInsertOffered: false,
  canInsertRecovered: false,
};

export function queued(id: string, item: Partial<ChatQueueItem> = {}): ChatQueueItem {
  return { id, text: `Message ${id}`, createdAt: 1, ...item };
}

export interface ComposerFixtureOptions {
  readonly id?: string;
  readonly props?: Partial<ComposerViewProps>;
  readonly draft?: string;
  readonly mentions?: readonly HumanMention[];
  readonly attachments?: readonly ChatAttachment[];
  readonly pendingReads?: number;
  readonly reply?: ChatReplyTarget;
  readonly goalMode?: ChatGoalDraftMode;
  readonly dictation?: Partial<ComposerDictationSnapshot>;
  /** What a dictation has to finish before its text is sent. */
  readonly finishDictation?: () => Promise<boolean>;
  readonly question?: QuestionPanelProps;
  readonly memberWelcome?: boolean;
}

export interface ComposerFixture {
  readonly id: string;
  readonly composer: ChatComposerView;
  readonly props: WritableSignal<ComposerViewProps>;
  /** Replaces some of the props. */
  update(props: Partial<ComposerViewProps>): void;
  readonly draft: WritableSignal<string>;
  readonly attachments: WritableSignal<readonly ChatAttachment[]>;
  readonly goalMode: WritableSignal<ChatGoalDraftMode | null>;
  readonly question: WritableSignal<QuestionPanelProps | null>;
  readonly dictation: WritableSignal<ComposerDictationSnapshot>;
  readonly dictationCalls: string[];
  /** The texts that were sent. */
  readonly sent: WritableSignal<readonly string[]>;
}

/**
 * Test and gallery support only: a composer that can be used, without a pane or a gateway. Call it in
 * an injection context.
 */
export function createComposerFixture(options: ComposerFixtureOptions = {}): ComposerFixture {
  const id = options.id ?? "pane";
  const element = new ComposerElement();
  const draft = signal(options.draft ?? "");
  const mentions = signal(options.mentions ?? []);
  const attachments = signal(options.attachments ?? []);
  const goalMode = signal(options.goalMode ?? null);
  const sent = signal<readonly string[]>([]);
  const dictation = signal({ ...IDLE_DICTATION, ...options.dictation });
  const dictationCalls: string[] = [];

  const setDraft = (text: string, next?: readonly HumanMention[]) => {
    draft.set(text);
    if (next) {
      mentions.set(next);
    }
  };
  const base: ComposerViewProps = {
    sessionKey: "agent:main:main",
    currentSessionId: "session",
    currentAgentId: "main",
    connected: true,
    canSend: true,
    disabledReason: null,
    sending: false,
    stream: null,
    messages: [],
    queue: [],
    assistantName: "Molty",
    modelCatalog: [],
    modelSwitching: false,
    sessions: null,
    userId: "profile-ada",
    userName: "Ada",
    onAttachmentsChange: (next) => attachments.set(next),
    onDraftChange: setDraft,
    onQueueRemove: nothing,
    onSend: () => {
      sent.update((texts) => [...texts, untracked(draft)]);
      setDraft("", []);
      attachments.set([]);
    },
    ...options.props,
  };
  const props = signal(base);
  const shown = computed((): ComposerViewProps => ({
    ...props(),
    draft: draft(),
    attachments: [...attachments()],
    replyTarget: options.reply,
  }));

  const composer: ComposerEditorDraft = {
    draft,
    mentions,
    attachments,
    pendingAttachmentReads: signal(options.pendingReads ?? 0),
    replyTarget: signal(options.reply ?? null),
    recalling: signal(false),
    element,
    controller: { attachmentControls: () => untracked(shown) },
    setDraft,
    noteEdit: nothing,
    historyKey: () => false,
  };
  effect(() => {
    const { active, transcript } = dictation();
    const text = active ? `${draft()} ${transcript}`.trim() : draft();
    if (element.current() && !untracked(element.composing)) {
      element.write(text);
    }
  });

  const goal: ChatGoalState = {
    goal: computed(() => props().selectedSession?.goal ?? null),
    pending: signal(undefined),
    resumeBusy: signal(false),
    run: signal(async () => true),
    mode: goalMode,
    submitting: signal(false),
    begin: () => {
      goalMode.set({ action: "start" });
      return true;
    },
    activateDraft: () => false,
    activateCommand: () => false,
    restoreCommand: () => false,
    cancel: () => goalMode.set(null),
    submit: async () => goalMode.set(null),
  };
  const call =
    <T>(name: string, result: T) =>
    () => {
      dictationCalls.push(name);
      return result;
    };
  const voice: ComposerDictationState = {
    snapshot: dictation,
    microphone: signal({
      devices: [],
      loading: false,
      open: false,
      issue: null,
      realtimeStatus: "ready",
      dictationStatus: "ready",
      canConfigure: false,
      selectedDeviceId: "",
    }),
    start: call("start", true),
    finish: call("finish", Promise.resolve(true)),
    finishForSend() {
      dictationCalls.push("finishForSend");
      return options.finishDictation?.() ?? Promise.resolve(true);
    },
    cancel: call("cancel", undefined),
    dismissError: () => dictation.update((state) => ({ ...state, error: null })),
    insertRecovered: call("insertRecovered", undefined),
    dismissRecovered: call("dismissRecovered", undefined),
    openMicrophones: nothing,
    closeMicrophones: nothing,
    selectMicrophone: nothing,
    configureApiKey: nothing,
  };
  const editor = createComposerEditor({
    props: shown,
    composer,
    goal,
    dictation: voice,
    paneId: signal(id),
    scopeKey: signal(id),
    basePath: "",
  });
  const question = signal<QuestionPanelProps | null>(options.question ?? null);
  return {
    id,
    question,
    composer: createChatComposer({
      editor: { ...editor, goal, dictation: voice },
      props: shown,
      question,
      memberWelcome: signal(options.memberWelcome === true),
    }),
    props,
    update: (next) => props.update((current) => ({ ...current, ...next })),
    draft,
    attachments,
    goalMode,
    dictation,
    dictationCalls,
    sent,
  };
}
