import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import type { CronCompactJob } from "@ui/api/types.ts";
import type { IconData } from "@ui/components/icon-data-types.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import {
  progressCardNoteSummary,
  progressCardPresentation,
} from "@ui/components/session-progress-card.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerSessionProgressEnglish } from "@ui/i18n/locales/en-session-progress.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionDisplayPullRequest } from "@ui/lib/session-pull-request-presentation.ts";
import type { MobileDetailsRoute } from "@ui/pages/chat/chat-mobile-host.ts";
import type { ChatMobilePeople } from "@ui/pages/chat/chat-mobile-people.ts";
import { projectProgressCardRuntime } from "@ui/pages/chat/chat-progress-card-runtime.ts";
import { listSubagents } from "@ui/pages/chat/chat-subagent-wait.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { getChatOutputsCount } from "@ui/pages/chat/components/chat-outputs-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { type CarbonIcon, IconDirective } from "../../../shared/carbon/icon.directive";
import { StepMarker } from "../../../shared/session-view/progress";
import { Button } from "../../../shared/ui/button";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { ChatSessionSharingOptions } from "../../header/sharing";
import type { ChatSessionSharingMobileAdapter } from "../../header/sharing/chat-session-sharing-mobile-adapter";
import { ChatAuthorAvatar } from "../../messages/bubble/chat-author-avatar";
import {
  type PullRequestRecoveryProps,
  resolvePullRequestCollection,
} from "../../questions-approvals/delivery/pull-requests";
import {
  ChatPullRequestMobileRecovery,
  ChatPullRequestMobileRow,
} from "../../questions-approvals/delivery/views/chat-pull-request-mobile";
import {
  ChatDetailsMobileProcesses,
  type ChatDetailsMobileProcessesData,
} from "../agents-processes/chat-details-mobile-processes";
import { ChatDetailsSubagents } from "../agents-processes/chat-details-subagents";
import { ChatDetailsEnvironmentMobile } from "../environment/chat-details-environment-mobile";
import type { SessionAutomationInventory } from "../environment/session-automation-inventory";
import { automationState } from "../environment/session-automation-parts";
import { useDetailsStyles } from "./details-styles";
import { useDetailsMobileStyles } from "./mobile-styles";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);
registerEnglishCatalog(registerSessionProgressEnglish);

/** Where a row of the first page leads. */
export type ChatDetailsMobileRootDestination =
  | {
      kind: Extract<
        MobileDetailsRoute["kind"],
        | "people"
        | "task-progress"
        | "pull-requests"
        | "publication"
        | "automations"
        | "outputs"
        | "versions"
      >;
    }
  | { kind: "automation"; jobId: CronCompactJob["id"] };

export type MobilePullRequests = PullRequestRecoveryProps & {
  readonly retrying: boolean;
  readonly pullRequests: readonly SessionDisplayPullRequest[];
  readonly onOpen: (pullRequest: ControlUiSessionPullRequest) => void;
  readonly onRetry: () => void;
};

export type ChatDetailsMobileRootContent = {
  readonly people?: ChatMobilePeople;
  readonly sharing?: ChatSessionSharingMobileAdapter;
  readonly pullRequests?: MobilePullRequests;
  /** There is a publication to review. */
  readonly publication: boolean;
  /** Undefined while the number of branches is not known. */
  readonly versions?: { readonly count: number | undefined };
  readonly inventory: SessionAutomationInventory;
  readonly processes?: ChatDetailsMobileProcessesData;
  readonly onNavigate: (destination: ChatDetailsMobileRootDestination) => void;
  readonly onOpenSubagent: (key: string) => void;
  readonly onOpenSubagents: () => void;
};

/** A row that leads to another page. */
@Component({
  selector: "button[appMobileRootEntry]",
  imports: [IconDirective, TextOverflowDirective],
  template: `
    @if (icon(); as icon) {
      <span class="chat-details-mobile-root__leading" aria-hidden="true">
        <svg [appIcon]="icon"></svg>
      </span>
    }
    <ng-content select="[leading]" />
    <span class="chat-details-mobile-root__copy">
      @if (kind() === "task-progress") {
        <span appTextOverflow class="chat-details-mobile-root__label">{{ label() }}</span>
      } @else {
        <span class="chat-details-mobile-root__label">{{ label() }}</span>
      }
      @if (description()) {
        <span class="chat-details-mobile-root__description">{{ description() }}</span>
      }
    </span>
    <ng-content />
    @if (metadata() !== undefined) {
      <span class="chat-details-mobile-root__metadata">{{ metadata() }}</span>
    }
    <svg class="chat-details-mobile-root__chevron" [appIcon]="chevron"></svg>
  `,
  host: {
    type: "button",
    class: "chat-details-mobile-root__entry",
    "[attr.data-details-destination]": "kind()",
    "(click)": "open.emit()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MobileRootEntry {
  readonly kind = input.required<ChatDetailsMobileRootDestination["kind"]>({
    alias: "appMobileRootEntry",
  });
  readonly label = input.required<string>();
  readonly description = input<string>();
  readonly metadata = input<string>();
  readonly icon = input<CarbonIcon | IconData>();
  readonly open = output();

  protected readonly chevron = iconData.chevronRight;
}

/** The first page of the details on a phone: a row or a short list for everything there is. */
@Component({
  selector: "app-chat-details-mobile-root",
  imports: [
    Button,
    ChatAuthorAvatar,
    ChatDetailsEnvironmentMobile,
    ChatDetailsMobileProcesses,
    ChatDetailsSubagents,
    ChatPullRequestMobileRecovery,
    ChatPullRequestMobileRow,
    ChatSessionSharingOptions,
    MobileRootEntry,
    StepMarker,
    TranslatePipe,
  ],
  templateUrl: "./chat-details-mobile-root.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsMobileRoot {
  readonly details = input.required<ChatDetailsProps>();
  readonly presented = input.required<boolean>();
  readonly content = input.required<ChatDetailsMobileRootContent>();

  protected readonly icons = iconData;

  protected readonly sharingOptions = computed(() => {
    const sharing = this.content().sharing;
    return sharing?.available() ? sharing.options() : undefined;
  });
  protected readonly peoplePreview = computed(() => {
    const people = this.content().people;
    const members = people
      ? [people.creator, people.owner, ...people.participants].filter(
          (person) => person !== undefined,
        )
      : [];
    const total = members.length + (people?.unlistedParticipantCount ?? 0);
    const visible = members.slice(0, total > 4 ? 3 : 4).map((person, index) => ({
      // The owner is often the creator too.
      key: `${index}:${person.key}`,
      sender: person.sender,
    }));
    return { visible, overflow: total - visible.length };
  });

  protected readonly progress = computed(() => {
    const details = this.details();
    const card = details.progressCard;
    if (!card) {
      return undefined;
    }
    const session = details.selectedSession;
    const view = progressCardPresentation(
      card,
      session?.status,
      session?.startedAt,
      session?.endedAt,
      details.runActive,
      projectProgressCardRuntime(session, details, card.updatedAt, details.connected),
    );
    if (view.counts) {
      return {
        label: view.stepLabel,
        status: view.presentedCurrentStatus ?? "pending",
        outcome: view.terminalOutcome,
        position: `${view.currentPosition} / ${view.counts.total}`,
      };
    }
    const note =
      card.markdown &&
      progressCardNoteSummary(
        toSanitizedMarkdownHtml(card.markdown, { progressBars: true, codeBlockChrome: "none" }),
      );
    return note
      ? { label: note, status: undefined, outcome: undefined, position: undefined }
      : undefined;
  });

  protected readonly subagents = computed(() => listSubagents(this.details()));
  protected readonly hasSubagents = computed(() =>
    this.subagents().some((row) => row.listed !== false),
  );

  protected readonly requestRows = computed(() => {
    const requests = this.content().pullRequests;
    if (!requests) {
      return [];
    }
    const { rows } = resolvePullRequestCollection({ ...requests, hasSnapshot: true });
    return rows.slice(0, rows.length > 3 ? 2 : 3);
  });
  protected readonly publication = computed(
    () => this.content().publication && Boolean(this.details().githubPublication),
  );
  protected readonly hasWork = computed(() => {
    const requests = this.content().pullRequests;
    return Boolean(
      this.publication() ||
      (requests && (requests.pullRequests.length > 0 || requests.status !== "ready")),
    );
  });

  protected readonly automationRows = computed(() => {
    const { inventory } = this.content();
    return inventory.jobs().map((job) => ({
      id: job.id,
      name: job.name.trim() || job.id,
      state: automationState(job, inventory.connected()) || undefined,
    }));
  });
  protected readonly automationsTotal = computed(() => {
    const { inventory } = this.content();
    return inventory.loaded() ? inventory.total() : inventory.jobs().length;
  });
  protected readonly automationNotice = computed(() => {
    const { inventory } = this.content();
    return inventory.read().error?.readDenied && inventory.connected()
      ? t(
          inventory.loaded()
            ? "chat.sessionDetails.automationUpdateError"
            : "chat.sessionDetails.automationError",
        )
      : undefined;
  });

  protected readonly outputsCount = computed(() => {
    const { outputs } = this.details();
    const count = outputs ? getChatOutputsCount(outputs) : null;
    return count === null ? undefined : String(count);
  });

  constructor() {
    useDetailsStyles();
    useDetailsMobileStyles();
  }
}
