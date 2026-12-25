import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { HoverMarquee } from "../../../../shared/identity/hover-marquee";
import { SessionGitDiff } from "../../../../shared/session-view/session-git-diff";
import { iconFor } from "../../../../shared/ui/icons";
import { TextOverflowDirective } from "../../../../shared/ui/scroll-state";
import { Spinner } from "../../../../shared/ui/spinner";
import { injectPresented } from "../../../tools/cards/presented";
import { presentationSignal } from "../../../transcript/view/presentation-signal";
import {
  createPullRequestList,
  resolveCheckCounts,
  type PullRequestListProps,
  type PullRequestMenuProps,
  type PullRequestRow,
} from "../pull-requests";
import { ChatCiAutomationPanel, ChatCiDetailsPanel } from "./chat-ci-panels";
import { ChatPullRequestChecks, PullRequestChecksBody } from "./chat-pull-request-checks";
import { ChecksRows } from "./check-status";
import { GitHubPublicationAction, GitHubPublicationDetails } from "./github-publication";
import { PublicationRecovery } from "./publication-recovery";
import { PullRequestActions } from "./pull-request-actions";
import { StatusWarning } from "./status-warning";

/** The pull requests of a session, or the branch that could become one. */
@Component({
  selector: "app-chat-pull-requests-content",
  imports: [
    ChatCiAutomationPanel,
    ChatCiDetailsPanel,
    ChatPullRequestChecks,
    ChecksRows,
    GitHubPublicationAction,
    GitHubPublicationDetails,
    HoverMarquee,
    IconDirective,
    PublicationRecovery,
    PullRequestActions,
    PullRequestChecksBody,
    SessionGitDiff,
    Spinner,
    StatusWarning,
    TextOverflowDirective,
    TranslatePipe,
  ],
  templateUrl: "./chat-pull-requests-content.html",
  styleUrls: ["./styles/pull-request-row.css", "./styles/pull-request-summary.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPullRequestsContent {
  readonly props = input.required<PullRequestListProps>();

  protected readonly icons = iconData;
  protected readonly iconFor = iconFor;
  protected readonly countsOf = resolveCheckCounts;
  protected readonly list = createPullRequestList(this.props);
  private readonly parentPresented = injectPresented();
  private readonly ownPresented = presentationSignal(() => this.props().presented ?? true);
  protected readonly presented = computed(() => this.parentPresented() && this.ownPresented());

  protected readonly openDiff = computed(() => {
    const open = this.props().onOpenSessionDiff;
    return open && (() => open());
  });
  /** For the menu of each row, by its address. */
  protected readonly menus = computed(
    (): ReadonlyMap<string, PullRequestMenuProps> =>
      new Map((this.list.view()?.rows ?? []).map((row) => [row.url, this.menuProps(row)])),
  );

  private menuProps(row: PullRequestRow): PullRequestMenuProps {
    const { status, dismissed } = this.props();
    return {
      url: row.url,
      pullRequest: row.pullRequest,
      inspectable: row.inspectable,
      status,
      presented: this.presented(),
      dismissed,
      dismissDisabled: row.dismiss.disabled,
    };
  }
}
