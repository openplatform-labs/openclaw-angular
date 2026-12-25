import {
  computed,
  effect,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { hasTerminalRunStatus } from "@ui/pages/chat/chat-run-working.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import {
  createChatAttachmentInputHandle,
  type ChatAttachmentInputHandle,
} from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import { paneDomId } from "@ui/pages/chat/components/chat-composer-dom.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import type { ChatGoalState, ComposerDictationState } from "../../../../pages/chat/composer-state";
import { ChatPaneModelControl } from "../../../../pages/chat/session-features/substitutes/chat-pane-model-control";
import { visibleBanner, type BannerNotice } from "../../../../pages/chat/view";
import { createComposerMenus, type ComposerMenuState } from "../../../composer-menus";
import type { ContextUsageOptions } from "../../../model-controls";
import {
  createComposerGoalCard,
  createComposerProgressCard,
  createComposerTaskSlot,
  createGoalMode,
  showsComposerProgress,
  type ComposerProgressCard,
  type ComposerTaskSlot,
  type GoalCard,
  type GoalModeView,
} from "../../../questions-approvals";
import { layerProps } from "../../../transcript/view/layer-props";
import { presentationSignal } from "../../../transcript/view/presentation-signal";
import {
  createComposerVoice,
  recordingSupport,
  visibleDictationError,
  type ComposerVoice,
  type RecordingSupport,
} from "../../../voice/session";
import type { ComposerEditor } from "../../editor";
import { createRunActions, type RunActions } from "../actions/run-actions";
import { createComposerPhone, type ComposerPhone } from "../phone/composer-phone";
import type { ChatQueueControls } from "../queue/chat-queue-model";
import { resolveComposerRunStatus, type ComposerRunStatus } from "../status/composer-run-status";
import { resolveComposerStatusLine, type ComposerStatusLine } from "../status/composer-status-line";
import type { ComposerViewProps } from "./composer-view-props";

registerEnglishCatalog(registerChatComposerEnglish);

/** The editor of a composer, with what its frame shows of the goal and the dictation. */
export interface ChatComposerEditor extends ComposerEditor {
  /** Left out where a session has no goal, for example before it was created. */
  readonly goal?: ChatGoalState;
  /** Left out where nobody can dictate or talk. */
  readonly dictation?: ComposerDictationState;
}

export interface ChatComposerOptions {
  /** `createPaneComposerEditor` makes one. */
  readonly editor: ChatComposerEditor;
  /** `composerProps` of a `ChatView`. */
  readonly props: Signal<ComposerViewProps>;
  /** `panel` of `createComposerQuestions`, which the conversation shares. */
  readonly question?: Signal<QuestionPanelProps | null>;
  /** A new member is asked for something first. It stands in the slot `composerWelcome`. */
  readonly memberWelcome?: Signal<boolean>;
}

/** What stands in the place of the text field. */
export type ComposerPlace = "input" | "welcome" | "workspace-removed" | "replaced";

/** Everything that `app-chat-composer` draws. */
export interface ChatComposerView {
  readonly editor: ChatComposerEditor;
  readonly props: Signal<ComposerViewProps>;
  readonly menus: ComposerMenuState;
  readonly actions: RunActions;
  readonly phone: ComposerPhone;
  /** The work of plugins on the draft. For `loadTasks` of a plugin. */
  readonly tasks: ComposerTaskSlot;
  readonly voice: ComposerVoice | undefined;

  readonly place: Signal<ComposerPlace>;
  readonly mobile: Signal<boolean>;
  /** Files, skills and other things cannot be added now. */
  readonly additionsDisabled: Signal<boolean>;

  readonly status: Signal<ComposerStatusLine | null>;
  readonly disabledReasonId: Signal<string>;
  dismissDictationError(): void;
  /** Text of an interrupted dictation can be put back. Undefined without any. */
  readonly recovery: Signal<{ readonly disabled: boolean } | undefined>;
  insertRecovered(): void;
  dismissRecovered(): void;
  readonly runStatus: Signal<ComposerRunStatus>;

  readonly question: Signal<QuestionPanelProps | null>;
  readonly progress: Signal<ComposerProgressCard | "loading" | null>;
  readonly progressShown: Signal<boolean>;
  /** Undefined while nothing waits. */
  readonly queue: Signal<ChatQueueControls | undefined>;
  readonly goalCard: GoalCard | undefined;
  readonly goalMode: Signal<GoalModeView | null>;
  /** Why the user cannot write as usual: above the composer, and in its place. */
  readonly guidance: Signal<BannerNotice | undefined>;
  readonly replacement: Signal<BannerNotice | undefined>;

  readonly inviting: Signal<boolean>;
  readonly attachments: Signal<ChatAttachmentControlsProps>;
  readonly attachmentInputs: ChatAttachmentInputHandle;
  /** The plus menu. */
  readonly menuOpen: WritableSignal<boolean>;
  /** On a phone the plus menu has the microphones. */
  readonly microphones: Signal<MicrophonePickerProps | undefined>;
  readonly recording: Signal<RecordingSupport | undefined>;
  readonly context: Signal<ContextUsageOptions>;
}

const NO_GOAL = signal(null);
const NO_QUESTION = signal(null);

/**
 * All that a chat composer does around its editor. Create it in the injection context of the
 * component that shows it, with the lifetime of the editor:
 *
 *     readonly editor = createPaneComposerEditor(this.pane);
 *     readonly composer = createChatComposer({
 *       editor: this.editor,
 *       props: this.view.composerProps,
 *       question: this.questions.panel,
 *     });
 *
 *     <app-chat-composer [composer]="composer" />
 *
 * Port of ui/src/pages/chat/components/chat-composer.tsx and the parts of chat-composer-frame.ts
 * that the units for the editor, the menus, the questions and voice do not have.
 */
export function createChatComposer(options: ChatComposerOptions): ChatComposerView {
  const { editor, props } = options;
  const { goal, dictation, canCompose } = editor;
  const { composer, paneId, scopeKey } = editor.options;
  const question = options.question ?? NO_QUESTION;

  const mobile = computed(() => props().mobileComposer === true);
  const place = computed((): ComposerPlace => {
    if (options.memberWelcome?.()) {
      return "welcome";
    }
    const { selectedSession, disabledBanner } = props();
    if (selectedSession?.worktreeState === "unavailable") {
      return "workspace-removed";
    }
    return disabledBanner?.kind === "composer-replacement" ? "replaced" : "input";
  });
  const input = computed(() => place() === "input");

  const menus = createComposerMenus({
    editor,
    props,
    model: computed(() => props().composerControls?.controls),
    activateCommand: goal?.activateCommand,
  });
  effect(() => {
    if (goal?.mode()) {
      untracked(() => menus.reset());
    }
  });
  const voice =
    dictation &&
    createComposerVoice({ props, dictation, canAbort: () => editor.submit.abortable() });
  const goalMode = goal ? createGoalMode(goal) : NO_GOAL;
  const actions = createRunActions({
    editor,
    props,
    goalLabel: computed(() => goalMode()?.submitLabel),
    voice,
  });
  const tasks = createComposerTaskSlot({
    composer: { draft: editor.text.shown, element: composer.element },
    canCompose,
    locked: editor.locked,
    keyHints: computed(() => !mobile()),
    send: () => editor.submit.submit(composer.element.value ?? untracked(composer.draft)),
    draftKey: scopeKey,
  });
  editor.registerProposal({
    open: computed(() => tasks.tasks.card?.kind === "proposal"),
    accept: (textarea) => tasks.tasks.accept(textarea),
    dismiss: () => tasks.tasks.dismiss(),
    clearAccepted: () => tasks.tasks.clearAccepted(),
  });

  const progress = createComposerProgressCard(props);
  const progressPresented = presentationSignal(() => props().progressCardVisibility ?? true);
  const canAct = computed(
    () => props().connected && props().canSend && !props().submitDisabledReason,
  );
  const additionsDisabled = computed(() => !canCompose() || props().suggestionComposer === true);
  const recovery = computed(() => {
    const snapshot = dictation?.snapshot();
    return input() && snapshot?.recoveredInsertOffered
      ? { disabled: !snapshot.canInsertRecovered }
      : undefined;
  });

  return {
    editor,
    props,
    menus,
    actions,
    phone: createComposerPhone({ props, editor }),
    tasks,
    voice,
    place,
    mobile,
    additionsDisabled,

    status: computed(() =>
      input()
        ? resolveComposerStatusLine(props(), {
            mention: editor.mentionError(),
            dictation: dictation
              ? visibleDictationError(
                  dictation.snapshot(),
                  t("chat.composer.dictationDisconnected"),
                )
              : null,
          })
        : null,
    ),
    disabledReasonId: computed(() => paneDomId(paneId(), "disabled-reason")),
    dismissDictationError: () => dictation?.dismissError(),
    recovery,
    insertRecovered: () => dictation?.insertRecovered(),
    dismissRecovered: () => dictation?.dismissRecovered(),
    runStatus: computed(() => resolveComposerRunStatus(props())),

    question,
    progress: computed(() => (progressPresented() ? progress() : null)),
    progressShown: computed(() => showsComposerProgress(question())),
    queue: computed((): ChatQueueControls | undefined => {
      const chat = props();
      if (!chat.queue.length && !chat.displayQueue?.length && !chat.queuedEdit?.source) {
        return undefined;
      }
      const act = canAct();
      return {
        queue: chat.queue,
        displayQueue: chat.displayQueue,
        connected: chat.connected,
        offline: chat.offline,
        canAbort: Boolean(chat.canAbort) && !hasTerminalRunStatus(chat.runStatus),
        canRemoveServerQueued: act,
        pausedQueueIds: chat.pausedQueueIds,
        queuedEdit: chat.queuedEdit,
        sendShortcut: chat.sendShortcut,
        onQueueRetry: act ? chat.onQueueRetry : undefined,
        onQueueSteer: act ? chat.onQueueSteer : undefined,
        onQueueMove: chat.onQueueMove,
        onQueueResume: act ? chat.onQueueResume : undefined,
        onQueueClear: chat.onQueueClear,
        onQueueRemove: chat.onQueueRemove,
        onQueueCopy: chat.onQueueCopy,
      };
    }),
    goalCard: goal && createComposerGoalCard({ props, goal }),
    goalMode,
    guidance: computed(() => visibleBanner(props().disabledBanner, "above-composer")),
    replacement: computed(() => visibleBanner(props().disabledBanner, "composer-replacement")),

    inviting: computed(
      () =>
        props().mentionDirectory?.inviteAccessAvailable === true &&
        composer.mentions().some((mention) => mention.access !== undefined),
    ),
    attachments: computed(() => {
      const chat = props();
      return layerProps(chat, {
        disabled: additionsDisabled(),
        cameraActive: chat.cameraActive !== false,
      });
    }),
    attachmentInputs: createChatAttachmentInputHandle(),
    menuOpen: signal(false),
    microphones: computed(() => (mobile() && !additionsDisabled() ? voice?.picker() : undefined)),
    recording: computed(() => {
      const controls = props().composerControls;
      return controls && !controls.stale
        ? recordingSupport({ component: ChatPaneModelControl, model: controls.controls })
        : undefined;
    }),
    context: computed((): ContextUsageOptions => {
      const chat = props();
      return {
        contextUsage: chat.contextUsage,
        messages: chat.messages,
        providerUsage: chat.providerUsage,
        accountSelection: chat.composerControls?.controls.accountSelection,
        session: chat.selectedSession,
        gateway: chat.contextGateway,
        agentId: chat.currentAgentId,
        onOpenContext: chat.onOpenContext,
        connected: chat.connected,
        onCompact: chat.onCompact,
        compactionStatus: chat.compactionStatus,
        runActive: chat.runActive,
      };
    }),
  };
}
