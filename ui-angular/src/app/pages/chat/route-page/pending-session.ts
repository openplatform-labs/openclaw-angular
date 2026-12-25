import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { isIncognitoSessionKey } from "@openclaw-src/shared/incognito-session-key.ts";
import { readDeletedSessionStartup } from "@ui/app/deleted-session-startup.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { projectOwner, projectSource } from "@ui/lib/reactive/projection.ts";
import { isSessionTitlePending, resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { chatStartupStatusLabel } from "@ui/pages/chat/chat-run-startup.ts";
import { buildLocalUserMessage } from "@ui/pages/chat/user-message-content.ts";
import type { CreationComposer } from "@ui/pages/new-session/creation-composer.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ownerSignal } from "./owner-signal";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type PendingSessionView = {
  readonly title: string;
  /** The title is a placeholder: the first message will name the session. */
  readonly titlePending: boolean;
  readonly incognito: boolean;
  /** Set for a session that nothing was sent to yet: closes its pane and gives it up. */
  readonly close: (() => void) | undefined;
  readonly agentId: string;
  readonly assistantName: string;
  readonly connected: boolean;
  /** The Gateway is creating the session. The page is busy and shows `statusLabel`. */
  readonly submitting: boolean;
  readonly statusLabel: string;
  /** The first message. */
  readonly message: ReturnType<typeof buildLocalUserMessage>;
  /** Profile of the reader, for the author of `message`. */
  readonly userId: string | null;
  readonly error: {
    readonly message: string;
    readonly action:
      { readonly label: string; readonly disabled: boolean; run(): void } | undefined;
  } | null;
  /** Stands under the message in place of the status, once the creation failed or was stopped. */
  readonly completion: string | undefined;
  /** Takes further messages while the session is created. Without it the composer is disabled. */
  readonly composer: CreationComposer | undefined;
};

export type PendingSession = {
  readonly view: Signal<PendingSessionView>;
  readonly startedAt: number;
  /** The picture or video of `message` that is open. */
  readonly image: Signal<ImageLightboxItem | null>;
  openImage(item: ImageLightboxItem): void;
  closeImage(): void;
};

/**
 * What the page shows in place of a pane while a session is created, or when its creation was
 * stopped after the session was deleted. Create it anew for another session key.
 *
 * Source: ui/src/pages/chat/pending-session-create.tsx.
 */
export function createPendingSession(sessionKey: Signal<string>): PendingSession {
  const context = inject(APPLICATION_CONTEXT);
  const { gateway, placementStartup, agents, sessions, chatSubmissions } = context;
  const destroyRef = inject(DestroyRef);
  const sources = [
    projectOwner(gateway, (owner) => owner.snapshot),
    projectOwner(placementStartup, (owner) => owner),
    projectOwner(agents, (owner) => owner.state),
    projectOwner(sessions, (owner) => owner.state),
    projectSource(chatSubmissions, {
      read: (owner) => owner,
      subscribe: (owner, notify) => owner.subscribeCreate(notify),
      equality: "revision",
    }),
  ];
  const readSources = () => {
    for (const source of sources) {
      source.read();
    }
  };

  const composer = ownerSignal(() => {
    readSources();
    return chatSubmissions.readCreateComposer(sessionKey());
  });

  const view = computed<PendingSessionView>(() => {
    readSources();
    const key = sessionKey();
    const { phase, client, selfUser } = gateway.snapshot;
    const connected = phase === "connected";
    const startup = readDeletedSessionStartup(context, key);
    const creation = chatSubmissions.readCreateFor(key);
    const failure = creation?.failure;
    const draft = creation?.draft;
    const failed = startup?.phase === "failed" || failure !== undefined;
    const cancelled = startup?.phase === "cancelled";
    const submitting = !draft && !failed && !cancelled;

    const agentId = parseAgentSessionKey(key)?.agentId ?? "";
    const agent = agents.state.agentsList?.agents.find((entry) => entry.id === agentId);
    const creatingAgent = creation !== undefined && agents.state.pendingAgent?.id === agentId;
    const background = creation !== undefined && creation !== chatSubmissions.readCreate();
    const displayName = creation?.displayName;
    const row = sessions.state.result?.sessions.find((candidate) => candidate.key === key);

    const retry = failure
      ? { label: t("newSession.tryAgain"), run: failure.retry }
      : failed && startup?.discardAndReload
        ? { label: t("newSession.discardUnsavedAndReload"), run: startup.discardAndReload }
        : failed && startup?.retryable
          ? { label: t("common.retry"), run: () => placementStartup.retry(startup.sessionKey) }
          : undefined;
    const turn = startup?.initialTurn;
    const current = composer();
    return {
      title: displayName ?? (row ? resolveSessionDisplayName(key, row) : t("newSession.title")),
      titlePending:
        submitting && !displayName && (row ? isSessionTitlePending(key, row) : !background),
      incognito: isIncognitoSessionKey(key),
      close: draft?.close,
      agentId,
      assistantName: displayName ?? agent?.identity?.name ?? agent?.name ?? t("agentChip.newAgent"),
      connected,
      submitting,
      statusLabel: !connected
        ? t("connection.reconnecting")
        : creatingAgent
          ? t("agentChip.creatingAgent")
          : (chatStartupStatusLabel(null, startup) ?? t("newSession.starting")),
      message: turn
        ? buildLocalUserMessage(
            {
              text: turn.text,
              mentions: turn.mentions,
              attachments: turn.attachments,
              createdAt: turn.createdAt,
            },
            "available",
          )
        : chatSubmissions.readCreateMessage(key),
      userId: selfUser?.identity?.type === "profile" ? selfUser.identity.id : null,
      error: failed
        ? {
            message: failure?.error ?? startup?.error ?? t("newSession.createFailed"),
            action: retry && {
              ...retry,
              disabled: !connected || (!failure && !client?.recoveryScopeReady),
            },
          }
        : null,
      completion: cancelled
        ? (startup.error ?? t("newSession.placementCancelled"))
        : failed
          ? t("chat.queue.notSent")
          : undefined,
      composer: current?.canDisplay() ? current : undefined,
    };
  });

  const image = signal<ImageLightboxItem | null>(null);
  const showImage = (item: ImageLightboxItem | null) => {
    untracked(image)?.release?.();
    image.set(item);
  };
  const closeImage = () => showImage(null);
  // The item reads from a message that the change can have replaced.
  const stops = [gateway.subscribe(closeImage), chatSubmissions.subscribeCreate(closeImage)];

  const key = untracked(sessionKey);
  const draft = chatSubmissions.readCreateFor(key)?.draft;
  const focusDraft = () => chatSubmissions.readCreateComposer(key)?.focusInput?.();
  let focusFrame: number | undefined;
  if (draft) {
    draft.focus.current = focusDraft;
    focusFrame = requestAnimationFrame(() => {
      if (draft.focus.mount()) {
        focusDraft();
      }
    });
  }
  destroyRef.onDestroy(() => {
    for (const stop of stops) {
      stop();
    }
    untracked(image)?.release?.();
    if (draft) {
      if (focusFrame !== undefined) {
        cancelAnimationFrame(focusFrame);
      }
      draft.focus.current = undefined;
      queueMicrotask(draft.unmounted);
    }
  });

  return {
    view,
    startedAt: Date.now(),
    image: image.asReadonly(),
    openImage: showImage,
    closeImage,
  };
}
