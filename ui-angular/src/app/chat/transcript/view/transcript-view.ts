import {
  computed,
  DestroyRef,
  effect,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import {
  hasAutomationActivity,
  loadAutomationProjection,
  type AutomationProjection,
} from "@ui/pages/chat/chat-automation-projection-loader.ts";
import { nativeHistoryMessagePosition } from "@ui/pages/chat/chat-history-pagination.ts";
import {
  getExpandedToolCards,
  getExpandedUserMessages,
  getExpansionStateVersion,
  subscribeExpansionState,
} from "@ui/pages/chat/chat-thread.ts";
import type { ChatPositionIndex } from "@ui/pages/chat/components/chat-position-projection.ts";
import {
  getTranscriptState,
  type ChatThreadProps,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import type { TranscriptAnnouncementState } from "@ui/pages/chat/components/chat-transcript-announcement.ts";
import { resolveTranscriptAvatarPlacement } from "@ui/pages/chat/components/chat-transcript-identity.ts";
import type { ChatTranscriptSession } from "@ui/pages/chat/components/chat-transcript-session.ts";
import { splitChatConstruction, yieldChatTask } from "@ui/pages/chat/yield-chat-task.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { createTimeout } from "../../../core/adapters/timers";
import { I18nService } from "../../../core/i18n/i18n.service";
import { createParkedProjection } from "../../../pages/chat/platform/parked-projection";
import { createDocumentVisibility } from "../../../pages/chat/thread-model/document-visibility";
import type { Transcript } from "../engine/transcript";
import type {
  TranscriptHeaderSupplement,
  TranscriptHeaderView,
  TranscriptProps,
} from "../engine/transcript-props";
import { layerProps } from "./layer-props";
import { presentationSignal } from "./presentation-signal";
import { projectTranscript, type TranscriptProjection } from "./transcript-projection";

registerChatComposerEnglish();
registerChatSessionEnglish();

/** The exact heights of the parts of the header row. */
export const TRANSCRIPT_HISTORY_HEADER_HEIGHT_PX = 44;
export const TRANSCRIPT_CONTEXT_HEADER_HEIGHT_PX = 56;
/** A first projection that took longer lets the browser paint before the rows are made. */
const COLD_CONSTRUCTION_BUDGET_MS = 15;

const NO_MARKERS: ChatPositionIndex = { markers: [], markerIdsByMessageId: new Map() };
const NO_ENTRIES: ReadonlyMap<string, string> = new Map();

/** What is shown below the position rail and the announcements. */
export type TranscriptBody =
  /**
   * `conversation`: the messages are known to exist and are about to be drawn. `route` stands for a
   * whole page that is loading, `panel` for this transcript only.
   */
  | {
      readonly kind: "loading";
      readonly skeleton: "conversation" | "route" | "panel" | undefined;
    }
  | {
      readonly kind: "empty";
      readonly header: TranscriptHeaderView | undefined;
      /** Say that there are no messages. Off when a search or hidden context explains it. */
      readonly noMessages: boolean;
    }
  /** Show the element with `TranscriptRowsDirective`. */
  | { readonly kind: "rows"; readonly element: HTMLDivElement };

export type TranscriptViewOptions = AdapterOptions & {
  transcript: Transcript;
  /**
   * The state to show. A plain object: give values that change while a reply is written, above
   * all `stream`, as getters over signals, so that only the row of that reply renders again.
   */
  props: () => TranscriptProps;
  headerSupplement?: () => TranscriptHeaderSupplement | undefined;
};

export interface TranscriptView {
  /** The transcript is on screen. */
  readonly presented: Signal<boolean>;
  readonly body: Signal<TranscriptBody>;
  /** One person and one agent: avatars and names are left out. */
  readonly directThread: Signal<boolean>;
  readonly noSearchMatches: Signal<boolean>;
  /** Text for a polite live region. The object is new for each announcement. */
  readonly announcement: Signal<TranscriptAnnouncementState["current"]>;
  /** One entry per message that waits for the connection, for a live region of additions. */
  readonly pendingDeliveryKeys: Signal<readonly string[]>;
  /** Markers for `createPositionRail`. */
  readonly positions: Signal<ChatPositionIndex>;
  readonly session: Signal<ChatTranscriptSession | undefined>;
}

/** The messages of a side chat itself. Undefined when it took over none from its parent. */
function messagesOfSideChat(props: TranscriptProps): unknown[] | undefined {
  if (props.selectedSession?.createdSurface !== "side-chat") {
    return undefined;
  }
  const own = props.messages.filter((message) => !nativeHistoryMessagePosition(message)?.inherited);
  return own.length === props.messages.length ? undefined : own;
}

/**
 * The state of the transcript view of one pane: angular version of the logic in
 * ui/src/pages/chat/components/chat-thread-view.tsx. It projects the rows and hands them to the
 * engine; the row views come from `provideTranscriptViews()`.
 */
export function createTranscriptView(options: TranscriptViewOptions): TranscriptView {
  const injector = adapterInjector(createTranscriptView, options);
  const adapter = { injector };
  const { transcript } = options;
  const i18n = injector.get(I18nService);
  const documentVisible = createDocumentVisibility(adapter);
  const props = computed(options.props);
  const presented = presentationSignal(() => props().transcriptVisible ?? true, adapter);
  const search = ownerSignal(
    () => getTranscriptState(props().paneId).search,
    { read: (owner) => owner.snapshot, subscribe: (owner, notify) => owner.subscribe(notify) },
    adapter,
  );
  let destroyed = false;
  injector.get(DestroyRef).onDestroy(() => (destroyed = true));
  const { restoring, initialSubmission } = untracked(props);
  // The previous page is still on screen as an image: do not replace it with a skeleton.
  const holdsWarmFrame =
    Boolean(restoring) &&
    document.documentElement.getAttribute("data-openclaw-warm-frame") === "holding";

  const ready = revealWhenPresented();
  const automations = followAutomations();

  // A view of another session replaces the maps, so they are looked up again with each session.
  const session = signal<ChatTranscriptSession | undefined>(undefined);
  const toolCards = expansionVersion(() => getExpandedToolCards(props().sessionKey));
  const userMessages = expansionVersion(() => getExpandedUserMessages(props().sessionKey));
  const assistantMessages = expansionVersion(() => session()?.expandedAssistantMessages);
  const expansions = createParkedProjection(
    () => [toolCards(), userMessages(), assistantMessages()].join(" "),
    presented,
  );

  const ownMessages = computed(() => messagesOfSideChat(props()));
  const expandedContextOf = signal<string | undefined>(undefined);
  const contextExpanded = computed(
    () => expandedContextOf() === props().sessionKey || search().open,
  );
  const contextHidden = computed(() => ownMessages() !== undefined && !contextExpanded());

  const projection = signal<TranscriptProjection | undefined>(undefined);
  /** False while the browser paints between a slow first projection and its rows. */
  const rendering = signal(true);
  let constructed = restoring || initialSubmission || !splitChatConstruction;

  // Projects in effects, not in computed values: a new session creates and disposes views.
  effect(
    () => {
      if (!ready()) {
        return;
      }
      const started = performance.now();
      const input = props();
      const messages = contextHidden() ? ownMessages() : undefined;
      const current = transcript.renderSession(input.sessionKey, (value) => value);
      session.set(current);
      const next = projectTranscript(messages ? layerProps(input, { messages }) : input, current, {
        locale: i18n.locale(),
        search: search(),
        automations: automations(),
        transcriptPresented: presented,
        documentVisible,
      });
      // After the projection, which opens and closes parts itself.
      expansions();
      if (next.isEmpty || next.isLoading) {
        current.entryAnimations.sync(
          NO_ENTRIES,
          input.announceTranscript !== false && !next.searchOpen && !input.loading,
        );
      }
      projection.set(next);
      if (!constructed) {
        constructed = true;
        if (performance.now() - started > COLD_CONSTRUCTION_BUDGET_MS) {
          rendering.set(false);
          void yieldChatTask().then(() => rendering.set(true));
        }
      }
    },
    { injector },
  );

  const header = computed((): { view: TranscriptHeaderView; height: number } | null => {
    const { historyPagination: pagination, sessionKey } = props();
    const supplement = pagination ? undefined : options.headerSupplement?.();
    const blocked = Boolean(pagination?.loading) || pagination?.connected === false;
    const view: TranscriptHeaderView = {
      ...(!contextHidden() &&
        pagination && {
          history: {
            loading: pagination.loading,
            blocked,
            error: blocked ? null : pagination.error || null,
            showEarlier: () => {
              if (!blocked) {
                pagination.onShowEarlier();
              }
            },
          },
        }),
      ...(!contextHidden() && supplement && { supplement }),
      ...(ownMessages() &&
        !search().open && {
          context: {
            expanded: contextExpanded(),
            toggle: () => expandedContextOf.set(contextExpanded() ? undefined : sessionKey),
          },
        }),
    };
    const height =
      (view.history ? TRANSCRIPT_HISTORY_HEADER_HEIGHT_PX : (view.supplement?.height ?? 0)) +
      (view.context ? TRANSCRIPT_CONTEXT_HEADER_HEIGHT_PX : 0);
    return height === 0 ? null : { view, height };
  });

  const noSearchMatches = computed(() => projection()?.noSearchMatches() ?? false);
  const placeholder = computed((): TranscriptBody | undefined => {
    const input = props();
    const current = projection();
    if (!ready() || !rendering() || !current) {
      const hidden = !ready() && holdsWarmFrame;
      return {
        kind: "loading",
        skeleton:
          input.selectedSession?.hasMessages === true && !hidden ? "conversation" : undefined,
      };
    }
    if (current.isLoading) {
      return {
        kind: "loading",
        skeleton: !current.showLoadingSkeleton
          ? undefined
          : input.routeLoadingSkeleton
            ? "route"
            : "panel",
      };
    }
    return current.isEmpty
      ? {
          kind: "empty",
          header: header()?.view,
          noMessages: !contextHidden() && !noSearchMatches(),
        }
      : undefined;
  });
  const body: WritableSignal<TranscriptBody> = signal(
    untracked(placeholder) ?? { kind: "loading", skeleton: undefined },
  );
  const announcement = signal<TranscriptAnnouncementState["current"]>(null);
  effect(
    () => {
      const waiting = placeholder();
      const current = projection();
      if (waiting || !current) {
        body.set(waiting ?? { kind: "loading", skeleton: undefined });
      } else {
        // The engine asks for a render by publishing, such as for the rows of another position.
        transcript.revision();
        const element = current.renderRows(header());
        const shown = untracked(body);
        if (shown.kind !== "rows" || shown.element !== element) {
          body.set({ kind: "rows", element });
        }
      }
      announcement.set(untracked(session)?.liveAnnouncement ?? null);
    },
    { injector },
  );
  effect(
    () => {
      projection();
      transcript.revision();
      transcript.history?.rendered();
    },
    { injector },
  );
  effect(
    () => {
      // A search goes on through older pages while the transcript is on screen.
      if (projection() && presented()) {
        const { paneId } = untracked(props);
        void getTranscriptState(paneId).search.resumeEarlierHistory?.();
      }
    },
    { injector },
  );

  /** Shows the frame around the transcript first, unless the reader waits for this one. */
  function revealWhenPresented(): Signal<boolean> {
    const shown = signal(Boolean((restoring && !holdsWarmFrame) || initialSubmission));
    const show = () => {
      if (!destroyed && untracked(presented)) {
        shown.set(true);
      }
    };
    const reveal = createTimeout(show, 0, adapter);
    effect(
      (onCleanup) => {
        if (shown() || !presented()) {
          return;
        }
        if (holdsWarmFrame) {
          void yieldChatTask().then(show);
          return;
        }
        scheduleLayout(reveal, () => () => reveal.schedule());
        onCleanup(() => {
          cancelLayout(reveal);
          reveal.cancel();
        });
      },
      { injector },
    );
    return shown;
  }

  /** The cards of automations need a module that most transcripts do not. */
  function followAutomations(): Signal<AutomationProjection | undefined> {
    const loaded = signal<{ value: AutomationProjection } | undefined>(undefined);
    const needed = computed(() => {
      const { messages, toolMessages } = props();
      return messages.some(hasAutomationActivity) || toolMessages.some(hasAutomationActivity);
    });
    effect(
      () => {
        if (needed() && !untracked(loaded)) {
          // Without the module the transcript shows the plain tool calls.
          loadAutomationProjection().then(
            (value) => loaded.set({ value }),
            () => undefined,
          );
        }
      },
      { injector },
    );
    return computed(() => (needed() ? loaded()?.value : undefined));
  }

  function expansionVersion(source: () => ReadonlyMap<string, unknown> | undefined) {
    return ownerSignal(
      source,
      {
        read: (values) => (values ? getExpansionStateVersion(values) : 0),
        subscribe: (values, notify) => values && subscribeExpansionState(values, notify),
        equal: Object.is,
      },
      adapter,
    );
  }

  return {
    presented,
    body: body.asReadonly(),
    directThread: computed(() => {
      const source: ChatThreadProps = props();
      return (
        projection()?.isDirectThread ?? resolveTranscriptAvatarPlacement(source, []).isDirectThread
      );
    }),
    noSearchMatches,
    announcement: announcement.asReadonly(),
    pendingDeliveryKeys: computed(() => projection()?.pendingDeliveryKeys ?? []),
    positions: computed(() => projection()?.positionIndex ?? NO_MARKERS),
    session: session.asReadonly(),
  };
}
