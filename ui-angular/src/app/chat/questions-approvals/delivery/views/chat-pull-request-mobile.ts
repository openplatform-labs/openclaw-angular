import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { iconData } from "@ui/components/icon-data.ts";
import type { SessionDisplayPullRequest } from "@ui/lib/session-pull-request-presentation.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../../shared/panel/empty-state";
import { Button } from "../../../../shared/ui/button";
import { iconFor } from "../../../../shared/ui/icons";
import { keepVisited } from "../ci";
import {
  createPullRequestDetail,
  resolvePullRequestCollection,
  resolvePullRequestRecovery,
  type MobilePullRequestRow,
  type PullRequestsStatus,
} from "../pull-requests";
import { ChatCiAutomationPanel, ChatCiDetailsPanel } from "./chat-ci-panels";
import { ChecksRows } from "./check-status";
import { PullRequestDiffText } from "./git-diff-text";

/** GitHub could not be read. Stands above what was read before, or alone in its place. */
@Component({
  selector: "app-chat-pull-request-mobile-recovery",
  imports: [Button, IconDirective],
  template: `
    @if (recovery(); as view) {
      <div
        class="chat-pr-mobile__recovery"
        role="status"
        [class.chat-pr-mobile__recovery--empty]="!hasSnapshot()"
      >
        @if (!hasSnapshot()) {
          <svg class="chat-pr-mobile__illustration" [appIcon]="icon"></svg>
        }
        <div class="chat-pr-mobile__recovery-copy">
          <strong>{{ view.title }}</strong>
          @if (view.hint) {
            <p>{{ view.hint }}</p>
          }
        </div>
        <button
          appButton
          type="button"
          class="chat-pr-mobile__retry"
          [busy]="view.retry.busy"
          [disabled]="view.retry.busy"
          (click)="retry.emit()"
        >
          {{ view.retry.label }}
        </button>
      </div>
    }
  `,
  styleUrl: "./styles/pull-request-mobile.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequestMobileRecovery {
  readonly status = input.required<PullRequestsStatus>();
  /** Something was read before, and is still shown. */
  readonly hasSnapshot = input.required<boolean>();
  readonly retrying = input(false, { transform: booleanAttribute });
  /** About the list, not about one pull request. */
  readonly collection = input(false, { transform: booleanAttribute });

  readonly retry = output();

  protected readonly icon = iconData.gitPullRequest;
  protected readonly recovery = computed(() =>
    resolvePullRequestRecovery(
      { status: this.status(), hasSnapshot: this.hasSnapshot(), retrying: this.retrying() },
      this.collection(),
    ),
  );
}

/** One pull request in the list of a phone. It opens its page, or GitHub without its facts. */
@Component({
  selector: "app-chat-pull-request-mobile-row",
  imports: [IconDirective, NgTemplateOutlet, PullRequestDiffText],
  template: `
    @let view = row();
    @if (view.pullRequest; as pullRequest) {
      <button
        type="button"
        class="chat-pr-mobile__row"
        [attr.data-state]="pullRequest.state"
        (click)="open.emit(pullRequest)"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </button>
    } @else {
      <a
        class="chat-pr-mobile__row"
        target="_blank"
        rel="noopener noreferrer"
        data-link-reader-preview="off"
        [href]="view.href"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </a>
    }
    <ng-template #content>
      <svg class="chat-pr-mobile__state-icon" [appIcon]="iconFor(view.icon)"></svg>
      <span class="chat-pr-mobile__row-copy">
        <span class="chat-pr-mobile__row-title">{{ view.title }}</span>
        <span class="chat-pr-mobile__row-meta">
          <span>{{ view.repository }}</span>
          <span aria-hidden="true"> · </span>
          <span>{{ view.number }}</span>
          @if (view.diff; as diff) {
            <span aria-hidden="true"> · </span>
            <app-pull-request-diff-text [diff]="diff" />
          }
        </span>
      </span>
      <svg
        class="chat-pr-mobile__chevron"
        [appIcon]="view.pullRequest ? icons.chevronRight : icons.externalLink"
      ></svg>
    </ng-template>
  `,
  styleUrls: ["./styles/pull-request-mobile.css", "./styles/pull-request-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequestMobileRow {
  readonly row = input.required<MobilePullRequestRow>();

  readonly open = output<ControlUiSessionPullRequest>();

  protected readonly icons = iconData;
  protected readonly iconFor = iconFor;
}

/** The pull requests of a session on a phone. */
@Component({
  selector: "app-chat-pull-request-mobile-collection",
  imports: [ChatPullRequestMobileRecovery, ChatPullRequestMobileRow, PanelEmptyState],
  template: `
    @let view = collection();
    <div class="chat-pr-mobile" [class.chat-pr-mobile--empty]="view.empty">
      <app-chat-pull-request-mobile-recovery
        collection
        [status]="status()"
        [hasSnapshot]="hasSnapshot()"
        [retrying]="retrying()"
        (retry)="retry.emit()"
      />
      @if (view.empty; as empty) {
        <app-panel-empty-state
          presentation="mobile"
          [icon]="icon"
          [heading]="empty.heading"
          [description]="empty.description"
        />
      } @else if (view.rows.length > 0) {
        <div class="chat-pr-mobile__group">
          @for (row of view.rows; track row.id) {
            <app-chat-pull-request-mobile-row [row]="row" (open)="open.emit($event)" />
          }
        </div>
      }
    </div>
  `,
  styleUrl: "./styles/pull-request-mobile.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequestMobileCollection {
  readonly pullRequests = input.required<readonly SessionDisplayPullRequest[]>();
  readonly status = input.required<PullRequestsStatus>();
  readonly hasSnapshot = input.required<boolean>();
  readonly retrying = input(false, { transform: booleanAttribute });

  readonly open = output<ControlUiSessionPullRequest>();
  readonly retry = output();

  protected readonly icon = iconData.gitPullRequest;
  protected readonly collection = computed(() =>
    resolvePullRequestCollection({
      pullRequests: this.pullRequests(),
      status: this.status(),
      hasSnapshot: this.hasSnapshot(),
      retrying: this.retrying(),
    }),
  );
}

/** The page of one pull request on a phone. */
@Component({
  selector: "app-chat-pull-request-mobile-detail",
  imports: [ChatPullRequestMobileRecovery, ChecksRows, IconDirective, PullRequestDiffText],
  templateUrl: "./chat-pull-request-mobile-detail.html",
  styleUrls: ["./styles/pull-request-mobile.css", "./styles/pull-request-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequestMobileDetail {
  readonly pullRequest = input<ControlUiSessionPullRequest>();
  readonly status = input.required<PullRequestsStatus>();
  readonly hasSnapshot = input.required<boolean>();
  readonly retrying = input(false, { transform: booleanAttribute });
  readonly dismissDisabled = input(false, { transform: booleanAttribute });
  /** Without them the page has no such button. */
  readonly onOpenChecks = input<() => void>();
  readonly onOpenMonitoring = input<() => void>();

  readonly retry = output();
  readonly dismiss = output<ControlUiSessionPullRequest>();

  protected readonly icons = iconData;
  protected readonly iconFor = iconFor;
  protected readonly detail = createPullRequestDetail(
    computed(() => ({
      pullRequest: this.pullRequest(),
      status: this.status(),
      hasSnapshot: this.hasSnapshot(),
      retrying: this.retrying(),
      dismissDisabled: this.dismissDisabled(),
      onDismiss: (pullRequest: ControlUiSessionPullRequest) => this.dismiss.emit(pullRequest),
    })),
  );
}

/** The jobs behind the checks, as a page of a phone. */
@Component({
  selector: "app-chat-pull-request-mobile-checks",
  imports: [ChatCiDetailsPanel, ChatPullRequestMobileRecovery, IconDirective, TranslatePipe],
  template: `
    <div class="chat-pr-mobile">
      <app-chat-pull-request-mobile-recovery
        [status]="status()"
        [hasSnapshot]="hasSnapshot()"
        [retrying]="retrying()"
        (retry)="retry.emit()"
      />
      @if (visited() && pullRequest(); as request) {
        <app-chat-ci-details-panel
          [pullRequest]="request"
          [gateway]="gateway()"
          [sessionKey]="sessionKey()"
          [presented]="presented()"
        />
        @if (request.checksUrl; as url) {
          <a
            class="chat-pr-mobile__checks-link"
            target="_blank"
            rel="noopener noreferrer"
            [href]="url"
          >
            <svg [appIcon]="icon"></svg>
            <span>{{ "chat.pullRequests.openChecks" | t }}</span>
          </a>
        }
      }
    </div>
  `,
  styleUrls: ["./styles/pull-request-mobile.css", "./styles/ci-embedded.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequestMobileChecks {
  readonly pullRequest = input<ControlUiSessionPullRequest>();
  readonly gateway = input<ApplicationGateway>();
  readonly sessionKey = input.required<string>();
  readonly presented = input.required<boolean>();
  readonly status = input.required<PullRequestsStatus>();
  readonly hasSnapshot = input.required<boolean>();
  readonly retrying = input(false, { transform: booleanAttribute });

  readonly retry = output();

  protected readonly icon = iconData.externalLink;
  protected readonly visited = keepVisited(this.presented);
}

/** The automations of a pull request, as a page of a phone. */
@Component({
  selector: "app-chat-pull-request-mobile-monitoring",
  imports: [ChatCiAutomationPanel, ChatPullRequestMobileRecovery],
  template: `
    <div class="chat-pr-mobile">
      <app-chat-pull-request-mobile-recovery
        [status]="status()"
        [hasSnapshot]="hasSnapshot()"
        [retrying]="retrying()"
        (retry)="retry.emit()"
      />
      @if (visited() && pullRequest(); as request) {
        <app-chat-ci-automation-panel
          menuPresentation
          [pullRequest]="request"
          [gateway]="gateway()"
          [sessionKey]="sessionKey()"
          [sessionId]="sessionId()"
          [presented]="presented()"
        />
      }
    </div>
  `,
  styleUrls: ["./styles/pull-request-mobile.css", "./styles/ci-embedded.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequestMobileMonitoring {
  readonly pullRequest = input<ControlUiSessionPullRequest>();
  readonly gateway = input<ApplicationGateway>();
  readonly sessionKey = input.required<string>();
  readonly sessionId = input("");
  readonly presented = input.required<boolean>();
  readonly status = input.required<PullRequestsStatus>();
  readonly hasSnapshot = input.required<boolean>();
  readonly retrying = input(false, { transform: booleanAttribute });

  readonly retry = output();

  protected readonly visited = keepVisited(this.presented);
}
