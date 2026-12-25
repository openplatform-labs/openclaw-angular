import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type {
  ControlUiSessionBranch,
  ControlUiSessionPullRequest,
} from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationGateway } from "@ui/app/context.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import type {
  ChatMobilePeople,
  ChatMobilePeopleMention,
} from "@ui/pages/chat/chat-mobile-people.ts";
import { projectProgressCardRuntime } from "@ui/pages/chat/chat-progress-card-runtime.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import {
  ChatSessionVersionsMobile,
  type ChatSessionVersionsMobileProps,
} from "../../header/menu/chat-session-versions-mobile";
import { ChatSessionSharingOptions } from "../../header/sharing";
import {
  ChatSessionAccessMobile,
  ChatSessionSharingMobile,
} from "../../header/sharing/chat-session-sharing-mobile";
import type { ChatSessionSharingMobileAdapter } from "../../header/sharing/chat-session-sharing-mobile-adapter";
import type { PullRequestRecoveryProps } from "../../questions-approvals/delivery/pull-requests";
import {
  ChatPullRequestMobileChecks,
  ChatPullRequestMobileCollection,
  ChatPullRequestMobileDetail,
  ChatPullRequestMobileMonitoring,
} from "../../questions-approvals/delivery/views/chat-pull-request-mobile";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { SessionAutomationMobileList } from "../environment/chat-automation-mobile";
import type { SessionAutomationInventory } from "../environment/session-automation-inventory";
import { ChatDetailsGoal, type ChatDetailsGoalBinding } from "./chat-details-goal";
import {
  ChatDetailsMobileRoot,
  type ChatDetailsMobileRootContent,
  type MobilePullRequests,
} from "./chat-details-mobile-root";
import {
  MobileTaskProgressContent,
  MobileTaskProgressControls,
  type MobileTaskProgressProps,
} from "./chat-details-progress";
import { ChatMobilePeopleBody } from "./chat-mobile-people";
import { retainWhile } from "./details-snapshot";
import { useDetailsStyles } from "./details-styles";

const OUTPUTS = lazyComponent(() =>
  import("../../side-panel/files/chat-outputs-view").then((file) => file.ChatOutputsMobile),
);
const PUBLICATION = lazyComponent(() =>
  import("../../questions-approvals/delivery/views/github-publication-mobile").then(
    (file) => file.GitHubPublicationMobile,
  ),
);

type Recovery = PullRequestRecoveryProps & {
  readonly retrying: boolean;
  readonly onRetry: () => void;
};

type PullRequestCi = Recovery & {
  readonly pullRequest?: ControlUiSessionPullRequest;
  readonly gateway?: ApplicationGateway;
  readonly sessionKey: string;
  readonly sessionId?: string;
};

export type ChatDetailsMobilePage =
  | { readonly kind: "root"; readonly content: ChatDetailsMobileRootContent }
  | {
      readonly kind: "people";
      readonly content: {
        readonly people: ChatMobilePeople;
        readonly sharing: ChatSessionSharingMobileAdapter;
        readonly onMention: (person: ChatMobilePeopleMention) => void;
      };
    }
  | {
      readonly kind: "task-progress";
      readonly content: Pick<
        MobileTaskProgressProps,
        "showTaskProgress" | "onShowTaskProgressChange"
      >;
    }
  | { readonly kind: "pull-requests"; readonly content: MobilePullRequests }
  | {
      readonly kind: "pull-request";
      readonly content: Recovery & {
        readonly pullRequest?: ControlUiSessionPullRequest;
        readonly dismissDisabled: boolean;
        readonly onOpenChecks?: () => void;
        readonly onOpenMonitoring?: () => void;
        readonly onDismiss: (pullRequest: ControlUiSessionPullRequest) => void;
      };
    }
  | {
      readonly kind: "pull-request-checks" | "pull-request-monitoring";
      readonly content: PullRequestCi;
    }
  | { readonly kind: "versions"; readonly content: ChatSessionVersionsMobileProps }
  | { readonly kind: "outputs" }
  | {
      readonly kind: "automations";
      readonly content: {
        readonly inventory: SessionAutomationInventory;
        readonly basePath: string;
        readonly onOpenAutomation: (jobId: string) => void;
      };
    }
  | {
      readonly kind: "sharing" | "session-access";
      readonly content: ChatSessionSharingMobileAdapter;
    }
  | { readonly kind: "goal"; readonly content: ChatDetailsGoalBinding }
  | {
      readonly kind: "publication";
      readonly content: {
        readonly publication: GitHubPublicationView;
        readonly onDismissBranch?: (branch: ControlUiSessionBranch) => void;
      };
    };

/** One page of the details on a phone. */
@Component({
  selector: "app-chat-details-mobile-content",
  imports: [
    ChatDetailsGoal,
    ChatDetailsMobileRoot,
    ChatImportBoundary,
    ChatMobilePeopleBody,
    ChatPullRequestMobileChecks,
    ChatPullRequestMobileCollection,
    ChatPullRequestMobileDetail,
    ChatPullRequestMobileMonitoring,
    ChatSessionAccessMobile,
    ChatSessionSharingMobile,
    ChatSessionSharingOptions,
    ChatSessionVersionsMobile,
    MobileTaskProgressContent,
    SessionAutomationMobileList,
  ],
  template: `
    @let view = page();
    @let chat = details();
    @switch (view.kind) {
      @case ("root") {
        <app-chat-details-mobile-root
          [details]="chat"
          [presented]="presented()"
          [content]="view.content"
        />
      }
      @case ("people") {
        @let sharing = view.content.sharing;
        <app-chat-mobile-people-body
          mentions
          [people]="view.content.people"
          (mention)="view.content.onMention($event)"
        >
          @if (sharing.available()) {
            @let options = sharing.options();
            <app-chat-session-sharing-options
              [visibility]="options.visibility"
              [publicShare]="options.publicShare"
              [openDisabledReason]="options.openDisabledReason"
              (open)="options.onOpen()"
            />
          }
        </app-chat-mobile-people-body>
      }
      @case ("task-progress") {
        <app-mobile-task-progress-content
          [props]="mobileProgressProps(chat, presented(), view.content)"
        />
      }
      @case ("pull-requests") {
        <app-chat-pull-request-mobile-collection
          [pullRequests]="view.content.pullRequests"
          [status]="view.content.status"
          [hasSnapshot]="view.content.hasSnapshot"
          [retrying]="view.content.retrying"
          (open)="view.content.onOpen($event)"
          (retry)="view.content.onRetry()"
        />
      }
      @case ("pull-request") {
        <app-chat-pull-request-mobile-detail
          [pullRequest]="view.content.pullRequest"
          [status]="view.content.status"
          [hasSnapshot]="view.content.hasSnapshot"
          [retrying]="view.content.retrying"
          [dismissDisabled]="view.content.dismissDisabled"
          [onOpenChecks]="view.content.onOpenChecks"
          [onOpenMonitoring]="view.content.onOpenMonitoring"
          (dismiss)="view.content.onDismiss($event)"
          (retry)="view.content.onRetry()"
        />
      }
      @case ("pull-request-checks") {
        <app-chat-pull-request-mobile-checks
          [pullRequest]="view.content.pullRequest"
          [gateway]="view.content.gateway"
          [sessionKey]="view.content.sessionKey"
          [presented]="presented()"
          [status]="view.content.status"
          [hasSnapshot]="view.content.hasSnapshot"
          [retrying]="view.content.retrying"
          (retry)="view.content.onRetry()"
        />
      }
      @case ("pull-request-monitoring") {
        <app-chat-pull-request-mobile-monitoring
          [pullRequest]="view.content.pullRequest"
          [gateway]="view.content.gateway"
          [sessionKey]="view.content.sessionKey"
          [sessionId]="view.content.sessionId ?? ''"
          [presented]="presented()"
          [status]="view.content.status"
          [hasSnapshot]="view.content.hasSnapshot"
          [retrying]="view.content.retrying"
          (retry)="view.content.onRetry()"
        />
      }
      @case ("versions") {
        <app-chat-session-versions-mobile [versions]="view.content" />
      }
      @case ("outputs") {
        @if (chat.outputs; as outputs) {
          <app-chat-import-boundary [source]="outputsList" [inputs]="{ outputs }" />
        }
      }
      @case ("automations") {
        <app-session-automation-mobile-list
          [inventory]="view.content.inventory"
          [basePath]="view.content.basePath"
          (openAutomation)="view.content.onOpenAutomation($event)"
        />
      }
      @case ("sharing") {
        <app-chat-session-sharing-mobile [sharing]="view.content.sharing()" />
      }
      @case ("session-access") {
        <app-chat-session-access-mobile [access]="view.content.access()" />
      }
      @case ("goal") {
        <app-chat-details-goal
          [props]="{
            sessionId: view.content.sessionId,
            connected: view.content.connected,
            canAct: view.content.canAct,
            resumeBusy: view.content.resumeBusy,
            pending: view.content.pending,
            onGoalAction: view.content.onGoalAction,
            onGoalSubmit: view.content.onGoalSubmit,
            getGoalSubmitError: view.content.getGoalSubmitError,
            goal: chat.selectedSession?.goal ?? undefined,
            goalRunState: chat.selectedSession?.goalRunState,
            presented: presented(),
            onScrollPortRef: chat.onScrollPortRef,
          }"
        />
      }
      @case ("publication") {
        <app-chat-import-boundary
          [source]="publication"
          [inputs]="{
            publication: view.content.publication,
            onDismissBranch: view.content.onDismissBranch,
            branch: chat.pullRequestsBranch,
            presented: presented(),
          }"
        />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsMobileContent {
  readonly details = input.required<ChatDetailsProps>();
  readonly presented = input.required<boolean>();
  readonly page = input.required<ChatDetailsMobilePage>();

  protected readonly outputsList = OUTPUTS;
  protected readonly publication = PUBLICATION;
  protected readonly mobileProgressProps = mobileProgressProps;
  private readonly showsOutputs = computed(() => ["root", "outputs"].includes(this.page().kind));

  constructor() {
    useDetailsStyles();
    retainWhile(() => {
      const { outputs, retainOutputs } = this.details();
      return this.presented() && this.showsOutputs() && outputs ? retainOutputs : undefined;
    });
  }
}

/** What stays below a page while its content scrolls. */
@Component({
  selector: "app-chat-details-mobile-controls",
  imports: [MobileTaskProgressControls],
  template: `
    @let view = page();
    @if (view.kind === "task-progress") {
      <app-mobile-task-progress-controls
        [props]="mobileProgressProps(details(), presented(), view.content)"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsMobileControls {
  readonly details = input.required<ChatDetailsProps>();
  readonly presented = input.required<boolean>();
  readonly page = input.required<ChatDetailsMobilePage>();

  protected readonly mobileProgressProps = mobileProgressProps;
}

function mobileProgressProps(
  details: ChatDetailsProps,
  presented: boolean,
  preference: Pick<MobileTaskProgressProps, "showTaskProgress" | "onShowTaskProgressChange">,
): MobileTaskProgressProps {
  const { progressCard, selectedSession } = details;
  return {
    ...preference,
    card: progressCard,
    initialLoading: details.progressCardInitialLoading === true,
    error: details.progressCardError,
    presented,
    refreshAction: details.progressCardRefresh,
    onClearSavedProgressCard: details.onClearSavedProgressCard,
    sessionStatus: selectedSession?.status,
    startedAt: selectedSession?.startedAt,
    endedAt: selectedSession?.endedAt,
    hasActiveRun: details.runActive,
    runtime: progressCard
      ? projectProgressCardRuntime(
          selectedSession,
          details,
          progressCard.updatedAt,
          details.connected,
        )
      : undefined,
  };
}
