import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { detailsEnvironmentChanges } from "@ui/pages/chat/components/chat-details-environment-data.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import {
  type ChatPanePlacementProps,
  createChatEnvironmentPlacement,
} from "../../header/menu/machine-presentation";
import {
  EnvironmentChangeCounts,
  EnvironmentRow,
  requestUncommittedWhile,
} from "./chat-environment-content";
import { useEnvironmentStyles } from "./environment-styles";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

/** The computer, the folder and the changes of a session in the details on a phone. */
@Component({
  selector: "app-chat-details-environment-mobile",
  imports: [EnvironmentChangeCounts, EnvironmentRow, IconDirective, TranslatePipe],
  template: `
    @if (host() || project() || branch() || worktree() || changes()) {
      <section
        class="chat-environment-mobile"
        [attr.aria-label]="'chat.sessionDetails.environment' | t"
      >
        <h3>{{ "chat.sessionDetails.environment" | t }}</h3>
        <div class="chat-environment-mobile__group">
          @if (host(); as host) {
            <div
              appEnvironmentRow
              class="chat-environment-mobile__row"
              [attr.aria-label]="host"
              [presented]="presented()"
              [open]="onOpenMachine()"
            >
              <svg [appIcon]="machineIcon()"></svg>
              <span>{{ host }}</span>
            </div>
          }
          @if (!branch() && project(); as project) {
            <div
              appEnvironmentRow
              class="chat-environment-mobile__row"
              [attr.aria-label]="project"
              [presented]="presented()"
              [open]="onOpenProject()"
            >
              <svg [appIcon]="icons.folder"></svg>
              <span>{{ project }}</span>
            </div>
          }
          @if (branch(); as branch) {
            <div class="chat-environment-mobile__row" [attr.aria-label]="branch">
              <svg [appIcon]="icons.gitBranch"></svg>
              <span>{{ branch }}</span>
              @if (worktree()) {
                <small>{{ "chat.sessionDetails.worktree" | t }}</small>
              }
            </div>
          } @else if (worktree()) {
            <div class="chat-environment-mobile__row">
              <svg [appIcon]="icons.folder"></svg>
              <span>{{ "chat.sessionDetails.worktree" | t }}</span>
            </div>
          }
          @if (changes(); as changes) {
            <div
              appEnvironmentRow
              class="chat-environment-mobile__row"
              [presented]="presented()"
              [open]="onOpenUncommitted()"
            >
              <svg [appIcon]="icons.diff"></svg>
              <span>{{ "chat.sessionDetails.changes" | t }}</span>
              <span [appEnvironmentChangeCounts]="changes"></span>
            </div>
          }
        </div>
      </section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsEnvironmentMobile {
  readonly details =
    input.required<Pick<ChatDetailsProps, "detailsWorkspace" | "selectedSession">>();
  readonly presented = input.required<boolean>();
  readonly placement = input<ChatPanePlacementProps>();
  readonly uncommitted = input<SessionsDiffResult>();
  readonly onOpenProject = input<() => void>();
  readonly onOpenMachine = input<() => void>();
  readonly onOpenUncommitted = input<(source: HTMLButtonElement) => void>();
  readonly onRequestUncommitted = input<() => void | (() => void)>();

  protected readonly icons = iconData;
  private readonly environment = createChatEnvironmentPlacement(
    () => this.details().selectedSession,
    this.placement,
  );
  protected readonly host = this.environment.host;
  protected readonly machineIcon = computed(() =>
    this.environment.machine()?.machineIcon === "cloud" ? iconData.server : iconData.monitor,
  );
  protected readonly branch = computed(() => this.details().detailsWorkspace?.branch);
  protected readonly worktree = computed(() => Boolean(this.details().selectedSession?.worktree));
  protected readonly changes = computed(() => detailsEnvironmentChanges(this.uncommitted()));
  protected readonly project = computed(() => {
    const workspace = this.details().detailsWorkspace;
    return (
      workspace?.label ||
      workspace?.root
        ?.replace(/[\\/]+$/, "")
        .split(/[\\/]/)
        .pop()
    );
  });

  constructor() {
    useEnvironmentStyles();
    requestUncommittedWhile(this.presented, this.onRequestUncommitted);
  }
}
