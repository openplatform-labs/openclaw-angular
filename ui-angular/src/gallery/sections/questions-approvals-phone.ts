import { ChangeDetectionStrategy, Component } from "@angular/core";
import {
  ChatPullRequestMobileChecks,
  ChatPullRequestMobileCollection,
  ChatPullRequestMobileDetail,
  ChatPullRequestMobileMonitoring,
  GitHubPublicationMobile,
} from "../../app/chat/questions-approvals/delivery";
import {
  interrupted,
  options,
  requestId,
} from "../../app/chat/questions-approvals/delivery/testing/publication-state";
import {
  checkDetails,
  publication,
  pullRequest,
  sessionBranch,
} from "../../app/chat/questions-approvals/delivery/testing/pull-requests";
import { createApprovalContext } from "../../app/shell/approvals/testing/approval-fixture";
import { GalleryState } from "../gallery-state";

const noop = () => undefined;
const REQUEST = pullRequest({
  headSha: "a".repeat(40),
  changedFiles: 3,
  author: { login: "octo-cat" },
});

/** What the details of a session show on a phone: pull requests and publications. */
@Component({
  imports: [
    ChatPullRequestMobileChecks,
    ChatPullRequestMobileCollection,
    ChatPullRequestMobileDetail,
    ChatPullRequestMobileMonitoring,
    GalleryState,
    GitHubPublicationMobile,
  ],
  templateUrl: "./questions-approvals-phone.html",
  styles: `
    .columns {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
      gap: var(--space-4);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class QuestionsApprovalsPhoneSection {
  protected readonly noop = noop;
  protected readonly sessionKey = "agent:main:main";
  protected readonly request = REQUEST;
  protected readonly branch = sessionBranch();
  protected readonly requests = [
    REQUEST,
    pullRequest({
      number: 103471,
      url: "https://github.com/openclaw/openclaw/pull/103471",
      state: "merged",
      title: "feat(control-ui): keep the draft, the attachments and the queue after a restart",
      checks: { state: "failing", passed: 12, failed: 2, skipped: 1, running: 0 },
    }),
  ];
  protected readonly gateway = createApprovalContext({
    request: (method) =>
      method === "controlUi.sessionPullRequests.checks"
        ? checkDetails()
        : method === "cron.status"
          ? { enabled: true, triggersEnabled: true, jobs: 0 }
          : {
              jobs: [],
              total: 0,
              limit: 200,
              offset: 0,
              hasMore: false,
              nextOffset: null,
              snapshotRevision: "gallery",
            },
  }).context.gateway;
  protected readonly publications = [
    { label: "Publish", publication: publication() },
    {
      label: "Publish as one of two accounts",
      publication: publication({ options, onSelect: noop }),
    },
    { label: "Confirm", publication: publication({ ...interrupted, onConfirm: noop }) },
    {
      label: "Failed",
      publication: publication({
        result: {
          requestId,
          status: "failed",
          code: "unavailable",
          message: "GitHub publication failed.",
          nextAction: "Check repository read access before retrying publication.",
        },
        onNewAction: noop,
      }),
    },
    {
      label: "Accounts unknown",
      publication: publication({ optionsUnavailable: true, error: "GitHub is not reachable." }),
    },
  ];
}
