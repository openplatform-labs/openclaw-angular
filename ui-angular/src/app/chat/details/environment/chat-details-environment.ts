import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  detailsEnvironmentChanges,
  detailsEnvironmentLive,
  detailsEnvironmentWork,
  hasEnvironmentTextChanges,
} from "@ui/pages/chat/components/chat-details-environment-data.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ScrollStateDirective, TextOverflowDirective } from "../../../shared/ui/scroll-state";
import {
  type ChatPanePlacementProps,
  createChatEnvironmentPlacement,
} from "../../header/menu/machine-presentation";
import type { PullRequestListProps } from "../../questions-approvals/delivery/pull-requests/pull-request-list";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { DETAILS_ENVIRONMENT } from "../shell/chat-details-loader";
import {
  ChatDetailsDesktopSection,
  DetailsSectionContent,
} from "../shell/chat-details-desktop-section";
import { animateDetailsDesktopEntrance } from "../shell/details-section-reveal";
import { writeDetailsSnapshot } from "../shell/details-snapshot";
import type { ChatDetailsEnvironmentBodyView } from "./chat-details-environment-body";
import { requestUncommittedWhile } from "./chat-environment-content";
import { MachineIcon } from "./chat-machine-icon";
import { useEnvironmentStyles } from "./environment-styles";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

/** The computer, the branch and the changes of a session, as a section of its details. */
@Component({
  selector: "app-chat-details-environment",
  imports: [
    ChatDetailsDesktopSection,
    DetailsSectionContent,
    ChatImportBoundary,
    MachineIcon,
    ScrollStateDirective,
    TextOverflowDirective,
    TranslatePipe,
  ],
  template: `
    @if (hasContent()) {
      <div #shell class="chat-details-desktop-environment">
        <details
          appChatDetailsDesktopSection
          section="environment"
          [title]="'chat.sessionDetails.environment' | t"
          [expanded]="isExpanded()"
          [presented]="presented()"
          [animateContentResize]="true"
          (expandedChange)="changeExpanded($event)"
        >
          @if (!isExpanded()) {
            <span class="chat-environment-desktop__summary">
              @if (summaryHost(); as host) {
                <span [appMachineIcon]="environment.machine()"></span>
                <span appTextOverflow [attr.title]="host">{{ host }}</span>
              } @else if (details().detailsWorkspace?.branch; as branch) {
                <span appScrollState="horizontal" class="chat-environment-desktop__branch">{{
                  branch
                }}</span>
              }
            </span>
          }
          <ng-template appDetailsContent>
            <app-chat-import-boundary [source]="body" [inputs]="bodyInputs()" />
          </ng-template>
        </details>
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsEnvironment {
  readonly details = input.required<ChatDetailsProps>();
  readonly presented = input.required<boolean>();
  /** Keep what it shows up to date although it is not presented. */
  readonly observing = input<boolean>();
  readonly work = input<PullRequestListProps>();
  readonly placement = input<ChatPanePlacementProps>();
  readonly uncommitted = input<SessionsDiffResult>();
  readonly onOpenMachine = input<() => void>();
  readonly onOpenUncommitted = input<(source: HTMLButtonElement) => void>();
  readonly onRequestUncommitted = input<() => void | (() => void)>();
  /** Without it the section opens and closes by itself. */
  readonly expanded = input<boolean>();
  readonly expandedChange = output<boolean>();

  protected readonly body = DETAILS_ENVIRONMENT;
  private readonly shell = viewChild<ElementRef<HTMLElement>>("shell");
  private readonly localExpanded = signal(true);
  protected readonly isExpanded = computed(() => this.expanded() ?? this.localExpanded());
  protected readonly environment = createChatEnvironmentPlacement(
    () => this.details().selectedSession,
    this.placement,
  );
  protected readonly summaryHost = computed(() =>
    this.environment.machine()?.placementState === "active" ? this.environment.host() : undefined,
  );
  private readonly changes = computed(() => detailsEnvironmentChanges(this.uncommitted()));
  private readonly currentWork = computed(() => {
    const work = this.work();
    return detailsEnvironmentWork(
      work && {
        ...work,
        branch: work.branch,
        branchDismissed: work.branchDismissed,
        publication: work.publication,
      },
    );
  });
  private readonly live = computed(
    () => detailsEnvironmentLive(this.details(), this.currentWork()?.branch?.branch),
    { equal: (a, b) => a.branch === b.branch && a.worktree === b.worktree },
  );
  private readonly facts = computed(
    () =>
      (!this.details().sessionFactsReady && this.details().cachedDetails?.environment) ||
      this.live(),
  );
  protected readonly hasContent = computed(() =>
    Boolean(
      this.placement() ||
      this.environment.host() ||
      this.facts().branch ||
      this.currentWork() ||
      this.facts().worktree ||
      this.changes(),
    ),
  );
  protected readonly bodyInputs = computed(() => {
    const work = this.currentWork();
    const diff = work?.branch ?? this.changes();
    const view: ChatDetailsEnvironmentBodyView = {
      placement: this.environment.placement(),
      expanded: this.isExpanded(),
      presented: this.presented(),
      machineMenu: Boolean(this.placement()),
      machine: this.environment.machine(),
      host: this.environment.host(),
      branchName: this.facts().branch,
      worktree: this.facts().worktree,
      diff: diff && hasEnvironmentTextChanges(diff) ? diff : undefined,
      changes: this.changes(),
      work,
      fallbackWork: this.work(),
      onOpenMachine: this.onOpenMachine(),
      onOpenUncommitted: this.onOpenUncommitted(),
    };
    return { view };
  });

  constructor() {
    useEnvironmentStyles();
    DETAILS_ENVIRONMENT.load();
    requestUncommittedWhile(
      () => (this.observing() ?? this.presented()) && (this.isExpanded() || !this.hasContent()),
      this.onRequestUncommitted,
    );
    writeDetailsSnapshot(
      () => this.details().onDetailsSnapshot,
      () => (this.details().sessionFactsReady ? { environment: this.live() } : undefined),
    );
    let initiallyEmpty: boolean | undefined;
    effect(() => {
      initiallyEmpty ??= !this.hasContent();
    });
    afterRenderEffect({
      write: (onCleanup) => {
        const shell = this.shell()?.nativeElement;
        if (shell && initiallyEmpty && untracked(this.presented)) {
          onCleanup(animateDetailsDesktopEntrance(shell));
        }
      },
    });
  }

  protected changeExpanded(expanded: boolean): void {
    if (this.expanded() === undefined) {
      this.localExpanded.set(expanded);
    }
    this.expandedChange.emit(expanded);
  }
}
