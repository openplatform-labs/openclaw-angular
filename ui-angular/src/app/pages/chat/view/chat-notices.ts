import { computed, runInInjectionContext, type Signal } from "@angular/core";
import { readRunFailureNotice } from "@openclaw-src/shared/run-failure-notice.js";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatComposerDisabledBanner } from "@ui/pages/chat/components/chat-composer-types.ts";
import { isProviderPolicyError } from "@ui/pages/chat/tool-stream-contract.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import type { PaneChatProps } from "../pane";
import { pendingApproval, type ProviderReview } from "../session-features";
import {
  diskSpaceNotice,
  errorNotice,
  placementFailure,
  providerPolicyStatus,
  reconnectingTurn,
  workerRuntimeInstallNotice,
  workspaceConflictNotice,
  type ErrorNotice,
  type NoticeAction,
  type ReconnectingTurn,
  type StatusNotice,
  type WorkspaceConflictNotice,
} from "./notice-content";

registerEnglishCatalog(registerApprovalsEnglish);

export type ChatNoticeProps = Pick<
  PaneChatProps,
  | "diskSpace"
  | "workerRuntimeInstall"
  | "error"
  | "errorDetail"
  | "onDismissError"
  | "providerPolicyNotice"
  | "messages"
  | "disabledBanner"
  | "workspaceConflict"
  | "onDismissWorkspaceConflict"
  | "placementStartup"
  | "connected"
  | "onRetrySessionPlacementStartup"
  | "onDiscardSessionPlacementStartup"
  | "participantApproval"
  | "runError"
> &
  Partial<Pick<PaneChatProps, "guestWelcome" | "readProviderReview">>;

/** A reason why the user cannot write here, with what to do about it. */
export type BannerNotice = {
  readonly kind: ChatComposerDisabledBanner["kind"];
  readonly compact: boolean;
  readonly neutral: boolean;
  readonly icon: ChatComposerDisabledBanner["icon"];
  readonly title: string | undefined;
  readonly text: string;
  readonly action:
    | {
        readonly label: string;
        readonly primary: boolean;
        readonly busy: boolean;
        readonly disabled: boolean;
        /** Permission is being checked: the button keeps its focus and does nothing. */
        readonly pending: boolean;
        readonly title: string | undefined;
        readonly run: () => void;
      }
    | undefined;
  /** Stops the run of a subagent. */
  readonly stop: { readonly onAbort: () => void } | undefined;
};

/** Text such as "waiting", drawn small above the composer. */
export type ComposerStatus = {
  readonly tone: "info" | "danger";
  readonly role: "alert" | "status";
  readonly busy: boolean;
  readonly text: string;
  readonly tooltip: string | undefined;
  readonly action: NoticeAction | undefined;
};

export type ChatNotices = {
  /** Above the conversation, or in the gutter beside it when the details are there. */
  readonly topbar: Signal<{
    readonly diskSpace: StatusNotice | undefined;
    readonly workerRuntimeInstall: StatusNotice | undefined;
    readonly error: ErrorNotice | undefined;
  }>;
  /** Over the transcript. Undefined when there is nothing to show. */
  readonly conversation: Signal<
    | {
        /** Role "status". */
        readonly pendingInputError: string | undefined;
        readonly providerReview: ProviderReview | undefined;
        readonly providerPolicy: StatusNotice | undefined;
        readonly banner: BannerNotice | undefined;
        readonly workspaceConflict: WorkspaceConflictNotice | undefined;
        readonly placementFailure: ErrorNotice | undefined;
      }
    | undefined
  >;
  /** Directly above the composer. */
  readonly composer: Signal<{
    /** Role "status": another participant has to approve. */
    readonly participantApproval: string | undefined;
    readonly providerPolicy: StatusNotice | undefined;
    readonly reconnecting: ReconnectingTurn | undefined;
    readonly guestWelcome: ComposerStatus | undefined;
  }>;
};

export function bannerNotice(banner: ChatComposerDisabledBanner): BannerNotice {
  const { onAction, actionPending = false, busy = false, disabledReason } = banner;
  const blocked = Boolean(disabledReason) || busy;
  return {
    kind: banner.kind,
    compact: banner.presentation === "compact",
    neutral: banner.tone === "neutral",
    icon: banner.icon,
    title: banner.title,
    text: banner.text,
    action: onAction && {
      label: busy ? (banner.busyLabel ?? banner.actionLabel) : banner.actionLabel,
      primary: banner.actionStyle === "primary",
      busy,
      disabled: !actionPending && blocked,
      pending: actionPending,
      title: disabledReason,
      run: () => {
        if (!actionPending && !blocked) {
          onAction();
        }
      },
    },
    stop: banner.stop,
  };
}

/** The banner of one place, unless it is hidden. */
export function visibleBanner(
  banner: ChatComposerDisabledBanner | undefined,
  kind: ChatComposerDisabledBanner["kind"],
): BannerNotice | undefined {
  return banner?.kind === kind && banner.presentation !== "hidden"
    ? bannerNotice(banner)
    : undefined;
}

/**
 * Which notices a conversation shows, and where. Port of ui/src/pages/chat/chat-view-notices.tsx
 * and chat-view-notices-content.tsx.
 */
export function createChatNotices(
  options: AdapterOptions & {
    props: () => ChatNoticeProps;
    /** Why the messages that wait in the gateway could not be read or changed. */
    pendingInputError?: () => string | undefined;
  },
): ChatNotices {
  const injector = adapterInjector(createChatNotices, options);
  const props = computed(options.props);
  const participantApproval = computed(() => props().participantApproval);
  const waitsForApproval = runInInjectionContext(injector, () =>
    pendingApproval(participantApproval),
  );
  const welcome = subscribableSignal(
    () => props().guestWelcome,
    (owner) => ({ owner, presentation: owner.presentation }),
    { injector },
  );
  const placement = computed(() => {
    const chat = props();
    return {
      status: chat.placementStartup,
      messages: chat.messages,
      connected: chat.connected,
      onRetry: chat.onRetrySessionPlacementStartup,
      onDiscard: chat.onDiscardSessionPlacementStartup,
    };
  });
  /** A policy error that no failed run explains already. */
  const policyError = computed(() => {
    const { providerPolicyNotice: notice, runError, messages } = props();
    return notice &&
      isProviderPolicyError(notice) &&
      notice.runId !== runError?.runId &&
      !messages.some((message) => readRunFailureNotice(message)?.runId === notice.runId)
      ? notice
      : undefined;
  });
  const guestWelcome = computed((): ComposerStatus | undefined => {
    const current = welcome();
    switch (current?.presentation.kind) {
      case "pending":
        return {
          tone: "info",
          role: "status",
          busy: true,
          text: t("chat.sessionSharing.guestWelcomePending"),
          tooltip: undefined,
          action: undefined,
        };
      case "failed": {
        const { message } = current.presentation;
        const failed = t("chat.sessionSharing.guestWelcomeFailed");
        return {
          tone: "danger",
          role: "alert",
          busy: false,
          text: message ? `${failed} ${message}` : failed,
          tooltip: message ?? undefined,
          action: {
            label: t("chat.sessionSharing.guestWelcomeRetry"),
            run: () => current.owner.retry(),
          },
        };
      }
      default:
        return undefined;
    }
  });

  return {
    topbar: computed(() => {
      const { diskSpace, workerRuntimeInstall, error, errorDetail, onDismissError } = props();
      return {
        diskSpace: diskSpaceNotice(diskSpace),
        workerRuntimeInstall: workerRuntimeInstallNotice(workerRuntimeInstall),
        error: error
          ? errorNotice({ error, detail: errorDetail, onDismiss: onDismissError })
          : undefined,
      };
    }),
    conversation: computed(() => {
      const chat = props();
      const policy = policyError();
      const review = chat.readProviderReview;
      const notices = {
        pendingInputError: options.pendingInputError?.() || undefined,
        providerReview: review?.view().review ? review : undefined,
        providerPolicy: policy && providerPolicyStatus(policy),
        banner: visibleBanner(chat.disabledBanner, "conversation"),
        workspaceConflict:
          chat.workspaceConflict &&
          workspaceConflictNotice(chat.workspaceConflict, chat.onDismissWorkspaceConflict),
        placementFailure: placementFailure(placement()),
      };
      return Object.values(notices).some(Boolean) ? notices : undefined;
    }),
    composer: computed(() => {
      const { providerPolicyNotice } = props();
      return {
        participantApproval: waitsForApproval() ? t("execApproval.participantWaiting") : undefined,
        providerPolicy:
          providerPolicyNotice && !isProviderPolicyError(providerPolicyNotice)
            ? providerPolicyStatus(providerPolicyNotice)
            : undefined,
        reconnecting: reconnectingTurn(placement()),
        guestWelcome: guestWelcome(),
      };
    }),
  };
}
