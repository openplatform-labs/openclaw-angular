import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
  viewChildren,
  ViewEncapsulation,
  type ElementRef,
} from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { startOpenClawIdFeatureLifetime } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import { buildLocalUserMessage } from "@ui/pages/chat/user-message-content.ts";
import { APPLICATION_GATEWAY, GatewayService } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { ChatComposerNotices } from "../../app/pages/chat/conversation/chat-composer-notices";
import { ChatConversationNotices } from "../../app/pages/chat/conversation/chat-conversation-notices";
import { ChatProviderReviewDialog } from "../../app/pages/chat/conversation/chat-provider-review";
import { ChatTopbarNotices } from "../../app/pages/chat/conversation/chat-topbar-notices";
import { ChatGPTUsageLimit } from "../../app/pages/chat/conversation/chatgpt-usage-limit";
import { ChatDialogs } from "../../app/pages/chat/page-view/chat-dialogs";
import { ChatDropPreview } from "../../app/pages/chat/page-view/drop-preview";
import { PendingSessionBody } from "../../app/pages/chat/page-view/pending-session-body";
import { ChatRouteState } from "../../app/pages/chat/page-view/route-state";
import { UnboundPane } from "../../app/pages/chat/page-view/split-cell";
import { ChatBoardResetConfirmation } from "../../app/pages/chat/pane-view/board-reset-confirmation";
import type {
  ChatRouteView,
  DropIndicator,
  PendingSessionView,
} from "../../app/pages/chat/route-page";
import {
  createUsageLimit,
  type ProviderReview,
  type ProviderReviewView,
} from "../../app/pages/chat/session-features";
import { createChatNotices, type ChatNoticeProps } from "../../app/pages/chat/view/chat-notices";
import { showMentionInviteDialog } from "../../app/pages/new-session/composer/menus/mention-invite";
import { DialogHost } from "../../app/shared/dialogs/dialog-host";
import { Button } from "../../app/shared/ui/button";
import { GalleryState } from "../gallery-state";
import { app } from "./composer-shell-fixtures";

const nothing = () => undefined;
const context = Object.assign(Object.create(app.context), {
  agents: {
    state: { agentsList: { agents: [{ id: "main", name: "Molty" }] } },
    subscribe: () => nothing,
  },
});
const LONG_ERROR =
  "Worker enrollment failed because the machine did not answer in time\n  at enroll (worker.ts:42:1)\n  at start (session.ts:118:7)";

const NO_NOTICE: ChatNoticeProps = {
  diskSpace: undefined,
  workerRuntimeInstall: undefined,
  error: null,
  errorDetail: undefined,
  onDismissError: nothing,
  providerPolicyNotice: null,
  runError: null,
  messages: [],
  disabledBanner: undefined,
  workspaceConflict: undefined,
  onDismissWorkspaceConflict: undefined,
  placementStartup: null,
  connected: true,
  onRetrySessionPlacementStartup: undefined,
  onDiscardSessionPlacementStartup: undefined,
  participantApproval: null,
};

const REVIEW: ProviderReviewView = {
  review: {
    explanation:
      "The request asks for a working exploit of a third-party server.\n\nThe first two steps, reading the advisory and writing a test for your own server, are fine.",
    continuationMessage: "Continue with the defensive part only.",
  } as ProviderReviewView["review"],
  title: "Session paused as a precaution",
  body: "Review what the provider found before you continue.",
  hasFindings: true,
  canContinue: true,
  available: true,
  canWrite: true,
  open: false,
  pending: false,
  refreshing: false,
  submitted: false,
  error: null,
};

const failedStart = (more: object): NonNullable<ChatNoticeProps["placementStartup"]> => ({
  sessionKey: "agent:main:failed-start",
  phase: "failed",
  startedAt: 1,
  retryable: true,
  ...more,
});

const NOTICES: readonly { label: string; props: Partial<ChatNoticeProps> }[] = [
  { label: "Error of an action", props: { error: "The session could not be archived." } },
  { label: "Error with details", props: { error: LONG_ERROR } },
  {
    label: "Disk almost full",
    props: {
      diskSpace: { status: "warning", availableBytes: 4e9, totalBytes: 2e10, observedAtMs: 1 },
    },
  },
  {
    label: "Disk full",
    props: {
      diskSpace: { status: "critical", availableBytes: 2e8, totalBytes: 2e10, observedAtMs: 1 },
    },
  },
  {
    label: "The provider blocked the answer",
    props: { providerPolicyNotice: { runId: "r", seq: 1, state: "blocked", model: "m" } },
  },
  {
    label: "Another model answers",
    props: {
      providerPolicyNotice: {
        runId: "r",
        seq: 1,
        state: "fallback",
        model: "m",
        fallbackModel: "gpt-daybreak",
      },
    },
  },
  {
    label: "The worker did not start",
    props: {
      placementStartup: failedStart({ targetKind: "profile", error: LONG_ERROR }),
      onRetrySessionPlacementStartup: nothing,
    },
  },
  {
    label: "Unsaved start of a session",
    props: {
      placementStartup: failedStart({
        retryable: false,
        error: "Page not reloaded. Reloading would discard an unsaved session start.",
        discardAndReload: nothing,
      }),
    },
  },
  {
    label: "Files that the cloud changed too",
    props: {
      workspaceConflict: {
        paths: ["src/[path]-1.ts", "src/path-2.ts", "src/a/much/longer/path/of/a/file-3.ts"],
        stagedResultRef: "refs/openclaw/worker-results/claim-123",
        totalCount: 9,
      },
      onDismissWorkspaceConflict: nothing,
    },
  },
  {
    label: "Archived session",
    props: {
      disabledBanner: {
        kind: "conversation",
        icon: "archive",
        title: "This session is archived",
        text: "Restore it to go on with the conversation.",
        actionLabel: "Restore",
        onAction: nothing,
      },
    },
  },
  {
    label: "Another participant approves",
    props: {
      participantApproval: {
        approvalId: "approval-1",
        runId: "run-1",
        participantId: "profile:pat",
        expiresAtMs: Date.now() + 3_600_000,
      },
    },
  },
  { label: "Paused by the provider", props: { readProviderReview: createReview(REVIEW) } },
];

function createReview(initial: ProviderReviewView): ProviderReview {
  const view = signal(initial);
  const set = (next: Partial<ProviderReviewView>) =>
    view.update((current) => ({ ...current, ...next }));
  return {
    view,
    open: () => set({ open: true }),
    close: () => set({ open: false }),
    acknowledge: async () => set({ submitted: true }),
    refresh: async () =>
      set({ error: "Couldn’t check whether continuation was accepted. Check again." }),
    reset: async () => set({ open: false }),
  };
}

const ROUTES: readonly { label: string; view: ChatRouteView }[] = [
  {
    label: "The address can mean several sessions",
    view: {
      kind: "ambiguous",
      title: "Choose a session",
      explanation: "More than one session matches this link.",
      note: "There may be more matches.",
      candidates: ["a", "b"].map((id) => ({
        agentId: "main",
        displayName: `Release preparation ${id}`,
        href: `/chat/main/release-1234567${id}`,
        idPrefix: `1234567${id}`,
      })),
    },
  },
  {
    label: "The session is not there",
    view: {
      kind: "missing-session",
      title: "This session is not available",
      explanation: "It may be deleted, or you may not have access to it.",
      actions: [
        { label: "Start a conversation", run: nothing },
        { label: "Open the main session", run: nothing },
      ],
    },
  },
  {
    label: "The address could not be read",
    view: { kind: "route-error", message: "The Gateway did not answer in time." },
  },
];

const PENDING: PendingSessionView = {
  title: "New conversation",
  titlePending: true,
  incognito: false,
  close: undefined,
  agentId: "main",
  assistantName: "Molty",
  connected: true,
  submitting: true,
  statusLabel: "Starting",
  message: buildLocalUserMessage({
    text: "Look at the failing nightly build and say what changed since Monday.",
    createdAt: Date.now(),
    runId: "first",
  }),
  userId: null,
  error: null,
  completion: undefined,
  composer: undefined,
};
const CREATIONS: readonly { label: string; view: PendingSessionView }[] = [
  { label: "Session is being created", view: PENDING },
  {
    label: "The creation failed",
    view: {
      ...PENDING,
      submitting: false,
      completion: "The session was not created.",
      error: {
        message: "The Gateway refused the session: no free worker.",
        action: { label: "Try again", disabled: false, run: nothing },
      },
    },
  },
];

const ZONES = [
  { label: "Split", x: 0.05, y: 0.5 },
  { label: "Open here", x: 0.5, y: 0.5 },
] as const;

@Component({
  selector: "gallery-chat-notices",
  imports: [ChatComposerNotices, ChatConversationNotices, ChatTopbarNotices, GalleryState],
  template: `
    @for (state of states; track state.label) {
      <gallery-state [label]="state.label">
        <div class="place" [class.place--topbar]="state.topbar">
          <app-chat-topbar-notices [notices]="state.notices.topbar()" />
          <app-chat-conversation-notices [notices]="state.notices.conversation()" />
          <div class="agent-chat__composer-notices">
            <app-chat-composer-notices [notices]="state.notices.composer()" />
          </div>
        </div>
      </gallery-state>
    }
  `,
  styles: `
    .place {
      position: relative;
      width: 100%;
    }

    .place--topbar {
      height: 120px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class NoticeStates {
  private readonly injector = inject(Injector);
  protected readonly states = NOTICES.map(({ label, props }) => ({
    label,
    topbar: Boolean(props.error || props.diskSpace),
    notices: createChatNotices({
      injector: this.injector,
      props: () => ({ ...NO_NOTICE, ...props }),
    }),
  }));
}

/** The styles of the page, which the page itself gives to the parts below. */
@Component({
  selector: "gallery-chat-page-styles",
  template: "",
  styleUrls: [
    "../../app/pages/chat/page-view/styles/split-view.css",
    "../../app/pages/chat/page-view/styles/drop-preview.css",
    "../../app/pages/chat/page-view/styles/pending-session.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PageStyles {}

/** What the chat page shows around a conversation, and in the place of one. */
@Component({
  imports: [
    Button,
    ChatBoardResetConfirmation,
    ChatDropPreview,
    ChatGPTUsageLimit,
    ChatProviderReviewDialog,
    ChatRouteState,
    DialogHost,
    GalleryState,
    NoticeStates,
    PageStyles,
    PendingSessionBody,
    UnboundPane,
  ],
  template: `
    <gallery-chat-page-styles />
    <gallery-chat-notices />
    @for (state of routes; track state.label) {
      <gallery-state [label]="state.label">
        <app-chat-route-state [view]="state.view" />
      </gallery-state>
    }
    @for (state of creations; track state.label) {
      <gallery-state [label]="state.label">
        <div class="frame">
          <app-pending-session-body
            [view]="state.view"
            [messageKey]="state.label"
            [startedAt]="started"
            [openImage]="nothing"
          />
        </div>
      </gallery-state>
    }
    <gallery-state label="A pane whose session is not known">
      <div class="frame">
        <div appUnboundPane paneId="p1" [onClosePane]="nothing"></div>
      </div>
    </gallery-state>
    @for (zone of zones; track zone.label; let index = $index) {
      <gallery-state [label]="'A session is dragged over a pane: ' + zone.label">
        <div #frame class="frame">
          @if (drops()[index]; as drop) {
            <app-chat-drop-preview [indicator]="drop" [container]="frame" />
          }
        </div>
      </gallery-state>
    }
    <gallery-state label="Dialogs">
      <button appButton id="review" (click)="review.open()">Provider findings</button>
      <button appButton id="limit" (click)="shown.set('business')">Usage limit, work</button>
      <button appButton id="limit-own" (click)="shown.set('consumer')">Usage limit, own</button>
      <button appButton id="reset" (click)="shown.set('reset')">Reset</button>
      <button appButton id="invite" (click)="invite()">Invite</button>
    </gallery-state>
    <app-chat-provider-review-dialog [owner]="review" />
    <app-chatgpt-usage-limit [limit]="limits.business" [open]="shown() === 'business'" />
    <app-chatgpt-usage-limit [limit]="limits.consumer" [open]="shown() === 'consumer'" />
    @if (shown() === "reset") {
      <app-chat-board-reset-confirmation (resolved)="shown.set(undefined)" />
    }
    <openclaw-dialog-host />
  `,
  styles: `
    .frame {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 320px;
      border: 1px solid var(--border);
    }
  `,
  providers: [
    { provide: APPLICATION_CONTEXT, useValue: context },
    { provide: APPLICATION_GATEWAY, useValue: app.gateway },
    GatewayService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatPaneSection {
  protected readonly routes = ROUTES;
  protected readonly creations = CREATIONS;
  protected readonly zones = ZONES;
  protected readonly nothing = nothing;
  protected readonly started = Date.now();
  protected readonly review = createReview(REVIEW);
  protected readonly shown = signal<"business" | "consumer" | "reset" | undefined>(undefined);
  protected readonly limits = {
    business: this.limit("business"),
    consumer: this.limit("consumer"),
  };
  private readonly frames = viewChildren<ElementRef<HTMLElement>>("frame");
  protected readonly drops = computed(() =>
    this.frames().map(({ nativeElement: pane }, index): DropIndicator => {
      const { left, top, width, height } = pane.getBoundingClientRect();
      const zone = ZONES[index] ?? ZONES[0];
      return {
        pane,
        paneId: "p1",
        x: left + width * zone.x,
        y: top + height * zone.y,
      } as DropIndicator;
    }),
  );

  constructor() {
    inject(ChatDialogs);
    inject(DestroyRef).onDestroy(startOpenClawIdFeatureLifetime());
  }

  private limit(plan: "business" | "consumer") {
    const error = {
      kind: `chatgpt_${plan}_usage_limit` as const,
      runId: "run-1",
      summary: "Usage limit reached",
    };
    return createUsageLimit(signal({ sessionKey: "agent:main:main", error }));
  }

  protected invite(): void {
    const role = (name: string, admin: boolean) => ({
      name,
      defined: true,
      sessions: "invited",
      admin,
      requiresSandbox: false,
    });
    const created = { inviteId: "new", profileId: "profile-a" };
    const request = async (method: string, params: Record<string, unknown> = {}) =>
      method === "openclawId.status"
        ? { link: { linked: true, clawId: "claw-2" } }
        : params["action"] === "list"
          ? {
              clawId: "claw-2",
              role: "owner",
              members: [],
              invites: [{ ...created, kind: "member", expiresAtMs: Date.now() + 86_400_000 }],
              revision: 1,
              digest: "current",
              roles: [role("guest", false), role("operator", true)],
            }
          : {
              ...created,
              url: "https://claw.example.test/join#synthetic-invitation-of-a-friend",
              expiresAt: Math.floor(Date.now() / 1000) + 86_400,
            };
    void showMentionInviteDialog({
      // SAFETY: the dialog only calls request().
      client: { request } as unknown as GatewayBrowserClient,
      email: "friend@example.test",
      resolvePerson: async () => ({
        profileId: "profile-a",
        displayName: "friend@example.test",
        online: false,
        invitePending: true,
      }),
      subscribeEvents: () => nothing,
      subscribeDirectory: () => nothing,
    });
  }
}
