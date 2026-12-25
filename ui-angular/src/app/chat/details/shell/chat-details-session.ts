import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { sessionParticipantIdentityKey } from "@ui/lib/chat/sender-label.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import {
  type DetailsSnapshotPatch,
  resolveDetailsSession,
} from "@ui/pages/chat/chat-details-snapshot.ts";
import { projectSessionPeople } from "@ui/pages/chat/chat-mobile-people.ts";
import { detailsEnvironmentWorkInput } from "@ui/pages/chat/components/chat-details-environment-data.ts";
import {
  currentDetailsSharing,
  desktopDetailsPeopleState,
} from "@ui/pages/chat/components/chat-details-people-data.ts";
import type {
  ChatDetailsDesktopSectionId,
  ChatDetailsOutputs,
  ChatDetailsProps,
} from "@ui/pages/chat/components/chat-details-types.ts";
import {
  getChatOutputsCount,
  hasChatDesktopOutputs,
} from "@ui/pages/chat/components/chat-outputs-data.ts";
import { projectChatSessionToolGrants } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import type { ProcessesPanelData } from "@ui/pages/chat/processes-panel-data.ts";
import { getSessionCacheValue, setSessionCacheValue } from "@ui/pages/chat/session-cache.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createProcessesPanel } from "../../../pages/chat/panels/session-panels";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { ChatAuthorAvatar } from "../../messages/bubble/chat-author-avatar";
import type { PullRequestListProps } from "../../questions-approvals/delivery/pull-requests/pull-request-list";
import { ChatPullRequests } from "../../questions-approvals/delivery/views/chat-pull-requests";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { ChatDetailsProcesses } from "../agents-processes/chat-details-processes";
import { isProcessesPresentationReady } from "../agents-processes/chat-processes-presentation";
import { ChatDetailsEnvironment } from "../environment/chat-details-environment";
import { ChatDetailsAutomations } from "./chat-details-automations";
import { ChatDetailsBackground } from "./chat-details-background";
import { ChatDetailsDesktopSection, DetailsSectionContent } from "./chat-details-desktop-section";
import {
  ChatDetailsPeopleSummary,
  type ParticipantMessages,
  ParticipantMessagePreview,
  personName,
} from "./chat-details-people";
import { writeDetailsSnapshot } from "./details-snapshot";
import { useDetailsStyles } from "./details-styles";
import { createRetainedScroll } from "./retained-scroll";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

type SectionChoices = Partial<Record<ChatDetailsDesktopSectionId, boolean>>;

/** Which sections the reader opened, for the next visit of the session. */
const sectionChoicesBySession = new Map<string, SectionChoices>();
const OPEN_AT_FIRST: readonly ChatDetailsDesktopSectionId[] = [
  "environment",
  "subagents",
  "automations",
  "processes",
];

const PEOPLE_LIST = lazyComponent(() =>
  import("./chat-details-people-list").then((file) => file.ChatDetailsPeople),
);
const OUTPUTS_LIST = lazyComponent(() =>
  import("../../side-panel/files/chat-outputs-view").then((file) => file.ChatOutputsDesktop),
);

/** Everything about a session except its progress: people, computer, work and what runs. */
@Component({
  selector: "openclaw-chat-details-session",
  imports: [
    ChatAuthorAvatar,
    ChatDetailsAutomations,
    ChatDetailsBackground,
    ChatDetailsDesktopSection,
    ChatDetailsEnvironment,
    ChatDetailsPeopleSummary,
    ChatDetailsProcesses,
    ChatImportBoundary,
    ChatPullRequests,
    DetailsSectionContent,
    IconDirective,
    NgTemplateOutlet,
    ParticipantMessagePreview,
    TextOverflowDirective,
    TranslatePipe,
  ],
  templateUrl: "./chat-details-session.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsSession {
  readonly props = input<ChatDetailsProps>();
  readonly presented = input(false, { transform: flag });
  /** Keep what it shows up to date although it is not presented. */
  readonly observing = input<boolean>();
  readonly dismissed = input(false, { transform: flag });
  /** The scroll area around it. Its position is kept for the next time. */
  readonly scrollport = input<HTMLElement>();
  /** Without it the processes are read here. */
  readonly processes = input<() => ProcessesPanelData | undefined>();
  /** Somebody else asks for the uncommitted changes. */
  readonly environmentObserved = input(false, { transform: flag });
  readonly desktop = input(false, { transform: flag });

  protected readonly icons = iconData;
  protected readonly peopleList = PEOPLE_LIST;
  protected readonly outputsList = OUTPUTS_LIST;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = inject(GatewayService);

  private readonly identity = computed(() => {
    const details = this.props();
    return JSON.stringify([
      details?.sessionKey,
      details?.currentAgentId,
      details?.selectedSession?.sessionId,
    ]);
  });
  private readonly ownProcesses = createProcessesPanel(this.context, () => ({
    sessionKey: this.props()?.sessionKey ?? "",
    agentId: this.props()?.currentAgentId ?? "main",
    presented:
      !this.processes() &&
      (this.observing() ?? this.presented()) &&
      Boolean(this.props()?.onOpenProcesses),
  }));
  protected readonly readProcesses = () => (this.processes() ?? this.ownProcesses.data)();

  // Sections

  private readonly sectionChoices = linkedSignal(() => ({
    ...getSessionCacheValue(sectionChoicesBySession, this.identity()),
  }));
  protected readonly pullRequestsOpen = linkedSignal({
    source: this.identity,
    computation: () => true,
  });
  protected readonly desktopPresentation = computed(() =>
    this.desktop() ? this.props()?.desktopPresentation : undefined,
  );
  protected readonly requestsExpanded = computed(
    () =>
      (this.desktop() ? this.props()?.desktopDisclosures?.expanded["pull-requests"] : undefined) ??
      this.pullRequestsOpen(),
  );
  protected readonly desktopSubagents = computed(
    () => {
      const presentation = this.desktopPresentation();
      return (
        presentation && {
          expanded: this.sectionExpanded("subagents"),
          onExpandedChange: this.changeSubagents,
          workingLabel: presentation.subagentsWorkingLabel,
        }
      );
    },
    {
      equal: (a, b) => a?.expanded === b?.expanded && a?.workingLabel === b?.workingLabel,
    },
  );

  // People

  protected readonly session = computed(() => resolveDetailsSession(this.props()));
  protected readonly creatorName = computed(() => {
    const creator = this.session()?.createdActor;
    return creator?.label || creator?.id;
  });
  protected readonly ownerActor = computed(() => this.session()?.owner?.actor);
  protected readonly ownerName = computed(() => {
    const owner = this.ownerActor();
    return owner?.label || owner?.id || owner?.type;
  });
  private readonly sharing = computed(() => currentDetailsSharing(this.props())?.result);
  private readonly participants = computed(
    () => this.session()?.expandedParticipants ?? this.session()?.participants ?? [],
  );
  private readonly people = computed(() =>
    projectSessionPeople({ participants: this.participants() }, this.sharing()),
  );
  protected readonly peopleRows = computed(() =>
    this.people().map((person) => {
      const name = personName(person);
      return {
        key: sessionParticipantIdentityKey(person.identity),
        name,
        sender: {
          id: person.identity.id,
          name,
          identity: person.identity,
          profileAvatarUrl: person.avatarUrl,
        },
      };
    }),
  );
  protected readonly count = computed(() => {
    const listed = this.participants().length;
    return (this.session()?.participantCount ?? listed) + this.people().length - listed;
  });
  protected readonly unlisted = computed(() => this.count() - this.people().length);
  protected readonly partialPeople = computed(
    () => (this.session()?.participantCount ?? 0) > this.participants().length,
  );
  protected readonly desktopPeople = computed(() =>
    projectSessionPeople(this.session(), this.sharing()),
  );
  protected readonly peopleShown = computed(
    () =>
      desktopDetailsPeopleState(
        this.props(),
        this.gateway.selfUser(),
        this.session(),
        this.desktopPeople(),
      ) === "shown",
  );
  protected readonly peopleInputs = computed(() => {
    const details = this.props();
    return {
      people: this.desktopPeople(),
      ownerIdentity: this.ownerActor()?.identity,
      personActivity: details?.personActivity,
      toolGrants: projectChatSessionToolGrants(this.sharing()),
      revokeToolGrantDisabledReason: details?.revokeToolGrantDisabledReason,
      onRevokeToolGrant: details?.onRevokeToolGrant,
      onClearToolGrants: details?.onClearToolGrants,
    };
  });
  /** Counting messages is a read of its own, only worth it when several people wrote. */
  private readonly countRequest = computed(
    () => {
      const { phase, client, selfUser } = this.gateway.snapshot();
      const row = this.session();
      return this.desktopPresentation() &&
        this.presented() &&
        phase === "connected" &&
        client &&
        selfUser?.identity &&
        row?.sessionId &&
        !this.partialPeople() &&
        this.desktopPeople().filter((person) => person.identity.type === "profile").length >= 2
        ? ([
            client,
            row.key,
            this.props()?.currentAgentId,
            row.sessionId,
            row.lastRunId,
            row.participantCount,
            row.updatedAt,
          ] as const)
        : undefined;
    },
    { equal: (a, b) => a === b || Boolean(a && b && sameScope(a, b)) },
  );
  private readonly messageCounts = signal<ReadonlyMap<string, number> | undefined>(undefined);
  protected readonly senders = computed((): readonly ParticipantMessages[] | undefined => {
    const counts = this.countRequest() && this.messageCounts();
    if (!counts) {
      return undefined;
    }
    const rows = this.desktopPeople().flatMap((person) => {
      const messages = person.identity.type === "profile" && counts.get(person.identity.id);
      return messages ? [{ person, messages }] : [];
    });
    return rows.length >= 2 ? rows.toSorted((a, b) => b.messages - a.messages) : undefined;
  });

  // Outputs

  private readonly outputs = computed((): ChatDetailsOutputs | undefined => {
    const snapshot = this.props()?.outputs;
    if (!snapshot) {
      return undefined;
    }
    const identity = this.identity();
    const isCurrent = () => this.isOnScreen() && this.props()?.outputs === snapshot;
    const guard = <Args extends unknown[]>(action: ((...args: Args) => void) | undefined) =>
      action &&
      ((...args: Args) => {
        if (isCurrent()) {
          action(...args);
        }
      });
    const { dashboard } = snapshot;
    return {
      ...snapshot,
      onOpenArtifact: guard((id: string) => snapshot.onOpenArtifact(id))!,
      onViewAll: () => {
        if (this.isOnScreen() && this.identity() === identity) {
          this.props()?.outputs?.onViewAll();
        }
      },
      onRetryArtifacts: guard(snapshot.onRetryArtifacts),
      onRetryDashboard: guard(snapshot.onRetryDashboard),
      dashboard: dashboard && {
        title: dashboard.title,
        onOpen: guard(() => dashboard.onOpen())!,
      },
    };
  });
  private readonly liveOutputsCount = computed(() => {
    const outputs = this.outputs();
    return outputs ? getChatOutputsCount(outputs) : null;
  });
  protected readonly outputsCount = computed(
    () => this.liveOutputsCount() ?? this.props()?.cachedDetails?.outputs,
  );
  protected readonly outputsShown = computed(() => {
    const outputs = this.outputs();
    return this.desktopPresentation() &&
      outputs &&
      (hasChatDesktopOutputs(outputs) || (this.outputsCount() ?? 0) > 0)
      ? outputs
      : undefined;
  });

  // Pull requests

  protected readonly pullRequests = computed((): PullRequestListProps | undefined => {
    const details = this.props();
    if (!details) {
      return undefined;
    }
    const isCurrent = () => this.isOnScreen() && this.props() === details;
    const dismissBranch = details.onDismissPullRequestsBranch;
    const openDiff = details.onOpenSessionDiff;
    return {
      ...detailsEnvironmentWorkInput(details),
      gateway: details.pullRequestsGateway,
      sessionId: details.pullRequestsSessionId,
      sessionKey: scopedSessionArtifactKey(details.sessionKey, details.currentAgentId ?? undefined),
      presented: this.presented() && this.requestsExpanded(),
      dismissed: this.dismissed(),
      status: details.pullRequestsStatus ?? "ready",
      onDismiss: (pullRequest) => {
        if (isCurrent()) {
          details.onDismissPullRequest?.(pullRequest);
        }
      },
      onDismissBranch:
        dismissBranch &&
        ((branch) => {
          if (isCurrent()) {
            dismissBranch(branch);
          }
        }),
      onOpenSessionDiff:
        openDiff &&
        (() => {
          if (isCurrent()) {
            openDiff();
          }
        }),
      compact: true,
    };
  });
  protected readonly publishedRequests = computed((): PullRequestListProps | undefined => {
    const requests = this.pullRequests();
    const details = this.props();
    const pullRequests = details?.displayPullRequests ?? details?.pullRequests ?? [];
    return requests &&
      (pullRequests.length > 0 || requests.publication?.result?.status === "published")
      ? { ...requests, pullRequests, publishedOnly: true }
      : undefined;
  });

  private readonly changeSubagents = (expanded: boolean) =>
    this.changeSection("subagents", expanded);

  constructor() {
    useDetailsStyles();
    writeDetailsSnapshot(
      () => this.props()?.onDetailsSnapshot,
      (): DetailsSnapshotPatch | undefined => {
        const outputs = this.liveOutputsCount();
        const session = this.props()?.sessionFactsReady ? this.session() : undefined;
        return outputs !== null || session
          ? {
              ...(outputs !== null ? { outputs } : {}),
              ...(session
                ? {
                    session: {
                      createdActor: session.createdActor,
                      participantCount: session.participantCount,
                    },
                  }
                : {}),
            }
          : undefined;
      },
    );
    effect((onCleanup) => {
      const request = this.countRequest();
      untracked(() => this.messageCounts.set(undefined));
      if (!request) {
        return;
      }
      const [client, key, agentId, sessionId] = request;
      let current = true;
      onCleanup(() => (current = false));
      void untracked(() =>
        this.context.sessions.describe({ key, agentId }, { client, refresh: true }),
      ).then(
        (result) => {
          const counts = result?.participantMessageCounts;
          if (current && counts && result.session?.sessionId === sessionId) {
            this.messageCounts.set(new Map(Object.entries(counts)));
          }
        },
        // Without the numbers the people are shown all the same.
        () => undefined,
      );
    });
    createRetainedScroll(() => {
      const target = this.scrollport();
      return (
        target && {
          identity: [this.identity()],
          target,
          presented: this.presented(),
          ready: isProcessesPresentationReady(this.readProcesses(), this.gateway.snapshot()),
        }
      );
    });
  }

  protected sectionExpanded(section: ChatDetailsDesktopSectionId): boolean {
    return (
      this.props()?.desktopDisclosures?.expanded[section] ??
      this.sectionChoices()[section] ??
      OPEN_AT_FIRST.includes(section)
    );
  }

  protected changeSection(section: ChatDetailsDesktopSectionId, expanded: boolean): void {
    if (!this.isOnScreen() || this.sectionExpanded(section) === expanded) {
      return;
    }
    const choices = { ...this.sectionChoices(), [section]: expanded };
    this.sectionChoices.set(choices);
    setSessionCacheValue(sectionChoicesBySession, this.identity(), choices);
    this.props()?.desktopDisclosures?.onExpandedChange(section, expanded);
  }

  protected changeRequests(expanded: boolean): void {
    this.pullRequestsOpen.set(expanded);
    this.props()?.desktopDisclosures?.onExpandedChange("pull-requests", expanded);
  }

  private isOnScreen(): boolean {
    return this.host.isConnected && this.presented();
  }
}
