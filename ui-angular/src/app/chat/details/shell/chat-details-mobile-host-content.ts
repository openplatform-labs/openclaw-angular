import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  untracked,
} from "@angular/core";
import type {
  ControlUiSessionPullRequest,
  ControlUiSessionPullRequestSnapshot,
} from "@openclaw-src/gateway/control-ui-contract.js";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerSessionProgressEnglish } from "@ui/i18n/locales/en-session-progress.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionDisplayPullRequest } from "@ui/lib/session-pull-request-presentation.ts";
import { scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import type { MobileDetailsRoute } from "@ui/pages/chat/chat-mobile-host.ts";
import type { ChatMobilePeopleMentions } from "@ui/pages/chat/chat-mobile-people-mentions.ts";
import type { ChatMobilePeople } from "@ui/pages/chat/chat-mobile-people.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import {
  chatPullRequestId,
  publicationPullRequest,
  retainedPublication,
} from "@ui/pages/chat/components/chat-pull-requests.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createProcessesPanel } from "../../../pages/chat/panels/session-panels";
import { flag } from "../../../shared/carbon/carbon-element";
import type { PaneMobileHost } from "../../contracts/pane-panels";
import type { ChatSessionVersionsMobileProps } from "../../header/menu/chat-session-versions-mobile";
import { type PreparedChatSessionSharing } from "../../header/sharing";
import { createChatSessionSharingMobileAdapter } from "../../header/sharing/chat-session-sharing-mobile-adapter";
import {
  createProcessesPresentation,
  isProcessesPresentationReady,
  runningProcesses,
} from "../agents-processes/chat-processes-presentation";
import { createSessionAutomationInventory } from "../environment/session-automation-inventory";
import type { ChatDetailsGoalBinding } from "./chat-details-goal";
import type { ChatDetailsMobilePage } from "./chat-details-mobile-content";
import { ChatDetailsMobilePageView } from "./chat-details-mobile-page";
import type {
  ChatDetailsMobileRootDestination,
  MobilePullRequests,
} from "./chat-details-mobile-root";
import { retainWhile } from "./details-snapshot";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);
registerEnglishCatalog(registerSessionProgressEnglish);

/** What the pages of a phone show besides the details themselves. */
export type MobileDetailsBindings = {
  readonly sharing?: PreparedChatSessionSharing;
  readonly people?: ChatMobilePeople;
  readonly peopleMentions?: ChatMobilePeopleMentions;
  readonly goal?: ChatDetailsGoalBinding;
  readonly versions?: ChatSessionVersionsMobileProps;
  readonly pullRequests?: {
    readonly snapshot: ControlUiSessionPullRequestSnapshot | undefined;
    requestRefresh(): boolean;
  };
};

/**
 * The details in the sheet of a phone. The first page has a row for everything, and most rows open
 * a page of their own. Which one is shown says the destination of the host.
 */
@Component({
  selector: "openclaw-chat-details-mobile-host-content",
  imports: [ChatDetailsMobilePageView],
  template: `
    @for (page of pages(); track page.kind) {
      <div
        [appChatDetailsMobilePage]="page"
        [details]="details()"
        [host]="host()"
        [presented]="presented()"
        [peopleMentions]="bindings()?.peopleMentions"
        [ready]="processesReady()"
      ></div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsMobileHostContent {
  readonly details = input.required<ChatDetailsProps>();
  readonly host = input.required<PaneMobileHost>();
  readonly bindings = input<MobileDetailsBindings>();
  readonly presented = input(false, { transform: flag });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = inject(GatewayService);

  private readonly sessionKey = computed(() =>
    scopedSessionArtifactKey(this.details().sessionKey, this.details().currentAgentId ?? undefined),
  );
  private readonly route = computed(() => this.host().destination.page?.details);

  // Processes

  private readonly processes = createProcessesPanel(this.context, () => ({
    sessionKey: this.details().sessionKey,
    agentId: this.details().currentAgentId ?? "main",
    presented: this.presented() && Boolean(this.details().onOpenProcesses),
  }));
  private readonly processPresentation = createProcessesPresentation(this.processes.data, true);
  protected readonly processesReady = computed(() =>
    isProcessesPresentationReady(this.processes.data(), this.gateway.snapshot()),
  );
  private readonly processData = computed(() => {
    const data = this.processes.data();
    const { error, errorKind, loading, hasResult, rows } = data.snapshot;
    return {
      rows: runningProcesses(rows),
      presentation: this.processPresentation,
      error,
      errorKind,
      loading,
      hasResult,
      refresh: () => data.refresh(),
    };
  });

  // Sharing and automations

  private readonly sharing = createChatSessionSharingMobileAdapter(() => this.bindings()?.sharing, {
    onOpenSharing: () => this.open({ kind: "sharing" }, t("chat.sessionSharing.sharingOptions")),
    onOpenAccess: () =>
      this.open({ kind: "session-access" }, t("chat.sessionSharing.sessionAccess")),
    onApplied: () => this.host().back(),
    accessTarget: () =>
      this.presented() && this.route()?.kind === "session-access"
        ? this.host().destination
        : undefined,
  });
  private readonly inventory = createSessionAutomationInventory(
    () => ({
      gateway: this.context.gateway,
      sessionKey: this.sessionKey(),
      presented: this.presented(),
    }),
    () => this.element,
  );

  // Pull requests

  private readonly snapshot = computed(() => this.bindings()?.pullRequests?.snapshot);
  /** The snapshot that a retry is to replace. */
  private readonly requested = linkedSignal<
    readonly [string, string | null | undefined],
    { snapshot: ControlUiSessionPullRequestSnapshot | undefined } | undefined
  >({
    source: computed(() => [this.details().sessionKey, this.details().currentAgentId] as const, {
      equal: sameScope,
    }),
    computation: () => undefined,
  });
  private readonly recovery = computed(() => {
    const snapshot = this.snapshot();
    const requested = this.requested();
    return {
      status: snapshot?.status ?? ("ready" as const),
      hasSnapshot: snapshot !== undefined,
      retrying: requested !== undefined && requested.snapshot === snapshot,
      onRetry: () => {
        const before = this.snapshot();
        if (this.bindings()?.pullRequests?.requestRefresh()) {
          this.requested.set({ snapshot: before });
        }
      },
    };
  });
  private readonly publicationVisible = computed(() => {
    const { githubPublication, pullRequestsBranchDismissed } = this.details();
    return Boolean(
      githubPublication && (!pullRequestsBranchDismissed || retainedPublication(githubPublication)),
    );
  });

  // Pages

  private readonly root = computed((): ChatDetailsMobilePage => {
    const details = this.details();
    const bindings = this.bindings();
    const versions = bindings?.versions;
    return {
      kind: "root",
      content: {
        people: bindings?.people,
        sharing: this.sharing,
        pullRequests: bindings?.pullRequests && this.requests("root"),
        publication:
          this.publicationVisible() &&
          !publicationPullRequest(details.githubPublication, details.pullRequests ?? []),
        versions: versions && {
          count:
            versions.query.status === "ready" || versions.branches.length > 0
              ? versions.branches.length
              : undefined,
        },
        inventory: this.inventory,
        processes: this.processData(),
        onNavigate: (destination) => this.navigate(destination),
        onOpenSubagent: (key) => {
          const current = this.details();
          if (current.subagentSessions?.some((session: { key: string }) => session.key === key)) {
            current.onOpenSubagent?.(key);
          } else {
            current.onSessionSelect?.(key);
          }
        },
        onOpenSubagents: () => this.details().onOpenSubagents?.(),
      },
    };
  });

  protected readonly pages = computed((): readonly ChatDetailsMobilePage[] => {
    const details = this.details();
    const bindings = this.bindings();
    const pages: ChatDetailsMobilePage[] = [
      this.root(),
      { kind: "sharing", content: this.sharing },
      { kind: "session-access", content: this.sharing },
      { kind: "outputs" },
      {
        kind: "automations",
        content: {
          inventory: this.inventory,
          basePath: this.context.basePath,
          onOpenAutomation: (jobId) => this.openAutomation(jobId),
        },
      },
    ];
    if (bindings?.people) {
      pages.push({
        kind: "people",
        content: {
          people: bindings.people,
          sharing: this.sharing,
          onMention: (person) => {
            if (this.bindings()?.peopleMentions?.insert(person.profileId)) {
              this.host().close();
            }
          },
        },
      });
    }
    if (details.onShowTaskProgressChange) {
      pages.push({
        kind: "task-progress",
        content: {
          showTaskProgress: details.showTaskProgress !== false,
          onShowTaskProgressChange: details.onShowTaskProgressChange,
        },
      });
    }
    if (bindings?.goal) {
      pages.push({ kind: "goal", content: bindings.goal });
    }
    if (bindings?.versions) {
      pages.push({ kind: "versions", content: bindings.versions });
    }
    if (details.githubPublication && this.publicationVisible()) {
      pages.push(this.publicationPage(details, details.githubPublication));
    }
    if (bindings?.pullRequests) {
      pages.push({ kind: "pull-requests", content: this.requests("pull-requests") });
      pages.push(...this.pullRequestPages());
    }
    return pages;
  });

  constructor() {
    retainWhile(() =>
      this.host().open && this.route()?.kind === "people"
        ? this.bindings()?.peopleMentions?.activate
        : undefined,
    );
    const sharingTarget = computed(() => {
      const kind = this.route()?.kind;
      return this.presented() && (kind === "sharing" || kind === "session-access")
        ? this.host().destination
        : undefined;
    });
    effect(() => {
      if (sharingTarget()) {
        untracked(() => this.sharing.prepare());
      }
    });
  }

  private open(details: MobileDetailsRoute, title: string): void {
    const host = this.host();
    host.navigate({
      area: "details",
      page: {
        key: "id" in details ? `${details.kind}:${details.id}` : details.kind,
        title,
        details,
      },
      backTo: host.destination,
    });
  }

  private openAutomation(jobId: string): void {
    this.context.navigate("cron", { search: `?${new URLSearchParams({ job: jobId })}` });
  }

  private navigate(destination: ChatDetailsMobileRootDestination): void {
    switch (destination.kind) {
      case "people":
        this.open({ kind: "people" }, t("chat.sessionHeader.people"));
        break;
      case "outputs":
        this.open({ kind: "outputs" }, t("chat.mobileDetails.outputs"));
        break;
      case "automations":
        this.open({ kind: "automations" }, t("chat.sessionDetails.automations"));
        break;
      case "automation":
        this.openAutomation(destination.jobId);
        break;
      case "task-progress":
        this.open({ kind: "task-progress" }, t("sessionProgressCard.composerTitle"));
        break;
      case "versions":
        this.open({ kind: "versions" }, t("chat.sessionHeader.branches"));
        break;
      case "publication":
        this.open({ kind: "publication" }, t("chat.pullRequests.publishPr"));
        break;
      case "pull-requests":
        this.open({ kind: "pull-requests" }, t("sessionHovercard.pullRequests"));
        break;
    }
  }

  /** What is on screen now, and whether it still is when somebody acts on it. */
  private capturePresentation() {
    const details = this.details();
    const host = this.host();
    const { destination, scopeKey } = host;
    return {
      details,
      host,
      destination,
      current: () => {
        const now = this.host();
        return (
          this.element.isConnected &&
          this.presented() &&
          this.details() === details &&
          now.scopeKey === scopeKey &&
          now.open &&
          !now.suspended &&
          now.destination === destination
        );
      },
      /** Goes back, unless the action already went somewhere else. */
      leave: () => {
        const now = this.host();
        if (now.scopeKey === scopeKey && now.destination === destination) {
          now.navigate(destination.backTo ?? { area: "details" });
        }
      },
    };
  }

  private requests(origin: "root" | "pull-requests"): MobilePullRequests {
    const owner = this.capturePresentation();
    const listed = owner.details.displayPullRequests ?? owner.details.pullRequests;
    return {
      ...this.recovery(),
      pullRequests: listed ?? [],
      onOpen: (request: ControlUiSessionPullRequest) => {
        if (
          owner.current() &&
          (owner.destination.page?.details?.kind ?? "root") === origin &&
          listed?.includes(request)
        ) {
          this.open({ kind: "pull-request", id: chatPullRequestId(request) }, request.title);
        }
      },
    };
  }

  private publicationPage(
    details: ChatDetailsProps,
    publication: NonNullable<ChatDetailsProps["githubPublication"]>,
  ): ChatDetailsMobilePage {
    const owner = this.capturePresentation();
    const branch = details.pullRequestsBranch;
    const canDismissBranch = () =>
      Boolean(
        branch &&
        !details.pullRequestsBranchDismissed &&
        !retainedPublication(details.githubPublication) &&
        details.githubPublication?.activity === null &&
        details.onDismissPullRequestsBranch,
      );
    return {
      kind: "publication",
      content: {
        publication,
        onDismissBranch: canDismissBranch()
          ? (request) => {
              if (
                owner.current() &&
                owner.destination.page?.details?.kind === "publication" &&
                request === branch &&
                canDismissBranch()
              ) {
                details.onDismissPullRequestsBranch?.(request);
                owner.leave();
              }
            }
          : undefined,
      },
    };
  }

  /** The page of the pull request that is open, and those about its checks and its monitoring. */
  private pullRequestPages(): ChatDetailsMobilePage[] {
    const owner = this.capturePresentation();
    const { details } = owner;
    const selected = owner.destination.page?.details;
    if (
      selected?.kind !== "pull-request" &&
      selected?.kind !== "pull-request-checks" &&
      selected?.kind !== "pull-request-monitoring"
    ) {
      return [];
    }
    const listed: readonly SessionDisplayPullRequest[] | undefined =
      details.displayPullRequests ?? details.pullRequests;
    const pullRequest = listed?.find(
      (request): request is ControlUiSessionPullRequest & { taskOnly?: true } =>
        request.state !== undefined && chatPullRequestId(request) === selected.id,
    );
    // Without a checkout there is no gateway that could watch its checks.
    const checkoutRequest = pullRequest?.taskOnly ? undefined : pullRequest;
    const isCurrent = () => owner.current() && pullRequest !== undefined;
    const openCi = (kind: "pull-request-checks" | "pull-request-monitoring", title: string) => {
      if (checkoutRequest && isCurrent() && selected.kind === "pull-request") {
        this.open({ kind, id: selected.id }, title);
      }
    };
    const ci = {
      ...this.recovery(),
      pullRequest: checkoutRequest,
      gateway: details.pullRequestsGateway,
      sessionKey: this.sessionKey(),
      sessionId: details.pullRequestsSessionId,
    };
    return [
      {
        kind: "pull-request",
        content: {
          ...this.recovery(),
          pullRequest,
          onOpenChecks:
            checkoutRequest &&
            (() => openCi("pull-request-checks", t("chat.pullRequests.checksTitle"))),
          onOpenMonitoring:
            checkoutRequest &&
            (() => openCi("pull-request-monitoring", t("chat.pullRequests.ciMonitoring"))),
          dismissDisabled: !details.onDismissPullRequest,
          onDismiss: (request) => {
            if (
              !isCurrent() ||
              selected.kind !== "pull-request" ||
              request !== pullRequest ||
              !details.onDismissPullRequest
            ) {
              return;
            }
            if (publicationPullRequest(details.githubPublication, [request])) {
              void details.githubPublication?.onNewAction?.();
            }
            details.onDismissPullRequest(request);
            owner.leave();
          },
        },
      },
      { kind: "pull-request-checks", content: ci },
      { kind: "pull-request-monitoring", content: ci },
    ];
  }
}
