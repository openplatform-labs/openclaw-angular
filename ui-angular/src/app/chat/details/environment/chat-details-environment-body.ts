import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { iconData } from "@ui/components/icon-data.ts";
import type { ChatDetailsEnvironmentDesktopProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionGitDiff } from "../../../shared/session-view/session-git-diff";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { ChatBranchActions } from "../../header/menu/chat-branch-actions";
import {
  ChatPanePlacement,
  type ChatPanePlacementTrigger,
} from "../../header/menu/chat-pane-placement";
import type {
  ChatMachinePresentation,
  ChatPanePlacementProps,
} from "../../header/menu/machine-presentation";
import type { PullRequestListProps } from "../../questions-approvals/delivery/pull-requests/pull-request-list";
import { EnvironmentChangeCounts, EnvironmentRow } from "./chat-environment-content";
import { MachineIcon } from "./chat-machine-icon";
import { useEnvironmentStyles } from "./environment-styles";

/** What the environment section shows when it is open. It loads with the section. */
export type ChatDetailsEnvironmentBodyView = {
  readonly placement: ChatPanePlacementProps;
  readonly expanded: boolean;
  readonly presented: boolean;
  /** The computer has a menu to move, restart or stop it. */
  readonly machineMenu: boolean;
  readonly machine: ChatMachinePresentation | null;
  readonly host: string | undefined;
  readonly branchName: string | undefined;
  readonly worktree: boolean;
  readonly diff: { additions?: number; deletions?: number } | undefined;
  readonly changes: SessionsDiffResult | undefined;
  /** The work of this branch that is not in a pull request yet. */
  readonly work: PullRequestListProps | undefined;
  readonly fallbackWork: PullRequestListProps | undefined;
  readonly onOpenMachine: ChatDetailsEnvironmentDesktopProps["onOpenMachine"];
  readonly onOpenUncommitted: ChatDetailsEnvironmentDesktopProps["onOpenUncommitted"];
};

@Component({
  selector: "app-chat-details-environment-body",
  imports: [
    ChatBranchActions,
    ChatPanePlacement,
    EnvironmentChangeCounts,
    EnvironmentRow,
    IconDirective,
    MachineIcon,
    SessionGitDiff,
    TextOverflowDirective,
    TranslatePipe,
  ],
  template: `
    @let state = view();
    <ng-template #machineTrigger let-machine>
      <span [appMachineIcon]="state.machine"></span>
      <span appTextOverflow [attr.title]="state.host ?? machine.label">{{
        state.host ?? machine.label
      }}</span>
      <svg [appIcon]="icons.moreHorizontal"></svg>
    </ng-template>
    @if (state.machineMenu && state.presented) {
      <div class="chat-environment__machine">
        <app-chat-pane-placement [placement]="state.placement" [trigger]="trigger()" />
      </div>
    } @else if (state.host) {
      <div
        appEnvironmentRow
        class="chat-details__row chat-environment__row"
        [presented]="state.presented"
        [open]="state.onOpenMachine"
      >
        <span [appMachineIcon]="state.machine"></span>
        <span appTextOverflow [attr.title]="state.host">{{ state.host }}</span>
      </div>
    }
    @if (state.branchName || state.work) {
      <div class="chat-environment__branch">
        <div class="chat-details__row chat-environment__row" [attr.title]="state.branchName">
          <svg [appIcon]="state.branchName ? icons.gitBranch : icons.gitPullRequest"></svg>
          <span appTextOverflow class="chat-environment__branch-name">{{
            state.branchName ?? ("chat.pullRequests.publishPr" | t)
          }}</span>
          @if (state.worktree) {
            <small class="chat-details__badge">{{ "chat.sessionDetails.worktree" | t }}</small>
          }
        </div>
        @if (state.diff || state.work) {
          <div class="chat-environment__branch-controls">
            @if (state.diff; as diff) {
              <app-session-git-diff classPrefix="chat-pr" [item]="diff" [open]="openDiff()" />
            }
            @if (state.work; as work) {
              <app-chat-branch-actions
                [branch]="work.branch"
                [branchName]="state.branchName ?? ('chat.pullRequests.publishPr' | t)"
                [status]="work.status"
                [publication]="work.publication"
                [presented]="state.presented && state.expanded"
                [dismiss]="work.onDismissBranch"
              />
            }
          </div>
        }
      </div>
    }
    @if (state.worktree && !state.branchName) {
      <div class="chat-details__row chat-environment__row chat-environment__worktree">
        <svg [appIcon]="icons.folder"></svg>
        <span>{{ "chat.sessionDetails.worktree" | t }}</span>
      </div>
    }
    @if (!state.branchName && !state.work && state.changes; as changes) {
      <div
        appEnvironmentRow
        class="chat-details__row chat-environment__row"
        [presented]="state.presented"
        [open]="state.onOpenUncommitted ?? state.fallbackWork?.onOpenSessionDiff"
      >
        <svg [appIcon]="icons.diff"></svg>
        <span>{{ "chat.sessionDetails.changes" | t }}</span>
        <span [appEnvironmentChangeCounts]="changes"></span>
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsEnvironmentBody {
  readonly view = input.required<ChatDetailsEnvironmentBodyView>();

  private readonly machineTrigger =
    viewChild.required<TemplateRef<{ $implicit: ChatMachinePresentation }>>("machineTrigger");
  protected readonly icons = iconData;
  protected readonly trigger = computed((): ChatPanePlacementTrigger => ({
    class: "chat-details__row chat-environment__machine-trigger",
    content: this.machineTrigger(),
    label: (machine) => {
      const { host } = this.view();
      return host ? `${host} · ${machine.label}` : machine.label;
    },
  }));
  protected readonly openDiff = computed(() => {
    const { work, onOpenUncommitted } = this.view();
    return work?.branch ? work.onOpenSessionDiff : onOpenUncommitted;
  });

  constructor() {
    useEnvironmentStyles();
  }
}
