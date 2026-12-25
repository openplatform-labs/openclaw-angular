import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  viewChildren,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { sessionAutomationNextRun } from "@ui/lib/cron/session-automation-schedule-non-cron.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type {
  DetailsAutomation,
  DetailsSnapshotPatch,
} from "@ui/pages/chat/chat-details-snapshot.ts";
import type { ChatDetailsSnapshot } from "@ui/pages/chat/session-details-snapshot-schema.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { HoverMarquee } from "../../../shared/identity/hover-marquee";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { ReportDesktopDetailsContent } from "../shell/chat-details-content-presence";
import {
  ChatDetailsDesktopSection,
  DetailsSectionContent,
} from "../shell/chat-details-desktop-section";
import { writeDetailsSnapshot } from "../shell/details-snapshot";
import { useSummaryAutomationsStyles } from "./environment-styles";
import {
  createSessionAutomationInventory,
  readCachedSessionAutomations,
  type SessionAutomationInventory,
} from "./session-automation-inventory";
import {
  AutomationIcon,
  automationState,
  SessionAutomationActions,
  SessionAutomationError,
} from "./session-automation-parts";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

const PAGE = 10;

/** The automations of a session in its details, ten at a time. Each opens its page. */
@Component({
  selector: "openclaw-chat-summary-automations",
  imports: [
    AutomationIcon,
    ChatDetailsDesktopSection,
    DetailsSectionContent,
    HoverMarquee,
    IconDirective,
    NgTemplateOutlet,
    ReportDesktopDetailsContent,
    SessionAutomationActions,
    SessionAutomationError,
    SessionRunSpinner,
    TextOverflowDirective,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./chat-summary-automations.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSummaryAutomations {
  /** Without one it reads the list itself, from `gateway` and `sessionKey`. */
  readonly inventory = input<SessionAutomationInventory>();
  readonly gateway = input<ApplicationGateway>();
  readonly sessionKey = input.required<string>();
  readonly presented = input.required({ transform: flag });
  /** Keep the list up to date although it is not presented. */
  readonly observing = input<boolean>();
  /** Another object means another session: the list starts with its first page again. */
  readonly presentationIdentity = input<object>();
  readonly cached = input<ChatDetailsSnapshot["automations"]>();
  readonly onDetailsSnapshot = input<(patch: DetailsSnapshotPatch) => void>();
  readonly desktop = input<{
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
  }>();
  readonly onNavigate = input<(jobId: string) => void>();

  protected readonly icons = iconData;
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly links = viewChildren<ElementRef<HTMLAnchorElement>>("link");
  private readonly ownInventory = createSessionAutomationInventory(
    () => ({
      gateway: this.inventory() ? undefined : this.gateway(),
      sessionKey: this.sessionKey(),
      presented: !this.inventory() && (this.observing() ?? this.presented()),
    }),
    () => this.host,
  );
  protected readonly source = computed(() => this.inventory() ?? this.ownInventory);

  private readonly shown = linkedSignal({
    source: () => [this.presentationIdentity(), this.presented(), this.sessionKey()] as const,
    computation: () => PAGE,
  });
  protected readonly saved = computed(() =>
    readCachedSessionAutomations(this.source(), this.gateway(), this.cached()),
  );
  protected readonly pending = computed(() =>
    this.saved() ? this.source().loading() : this.source().read().pending,
  );
  private readonly jobs = computed((): readonly DetailsAutomation[] => {
    const inventory = this.source();
    if (!inventory.loaded()) {
      return this.saved()?.rows ?? [];
    }
    const desktop = this.desktop();
    const connected = inventory.connected();
    return inventory
      .jobs()
      .slice(0, desktop && !desktop.expanded ? PAGE : this.shown())
      .map((job) => {
        const active = job.enabled && !job.autoDisabled;
        return {
          id: job.id,
          name: job.name,
          disabled: !job.enabled || undefined,
          autoDisabled: job.autoDisabled ? true : undefined,
          running: (job.runningAtMs !== undefined && connected && active) || undefined,
          state: automationState(job, connected),
          nextRunAtMs: active ? job.nextRunAtMs : null,
        };
      });
  });
  protected readonly rows = computed(() => {
    const desktop = this.desktop();
    return desktop && !desktop.expanded
      ? []
      : this.jobs().map((job) => {
          const search = `?${new URLSearchParams({ job: job.id })}`;
          return {
            ...job,
            title: job.name.trim() || job.id,
            search,
            href: `${pathForRoute("cron", this.context.basePath)}${search}`,
            nextRun:
              job.nextRunAtMs === undefined ? undefined : sessionAutomationNextRun(job.nextRunAtMs),
          };
        });
  });
  protected readonly hasRows = computed(
    () => this.source().jobs().length > 0 || (this.saved()?.rows.length ?? 0) > 0,
  );
  private readonly hasLoadedMore = computed(() => this.source().jobs().length > this.shown());
  protected readonly cannotRevealMore = computed(
    () =>
      !this.hasLoadedMore() &&
      (this.source().error() || this.source().loading() || !this.source().connected()),
  );
  protected readonly more = computed(
    () =>
      this.saved()?.more ??
      (this.hasLoadedMore() || (this.source().hasMore() && !this.source().error())),
  );

  constructor() {
    useSummaryAutomationsStyles();
    writeDetailsSnapshot(this.onDetailsSnapshot, () => {
      const inventory = this.source();
      return inventory.loaded()
        ? {
            automations: {
              rows: this.jobs().slice(0, PAGE),
              more: inventory.jobs().length > PAGE || inventory.hasMore(),
            },
          }
        : undefined;
    });
  }

  protected openJob(event: MouseEvent, job: { id: string; search: string }): void {
    if (!shouldHandleNavigationClick(event)) {
      return;
    }
    event.preventDefault();
    const navigate = this.onNavigate();
    if (navigate) {
      navigate(job.id);
    } else {
      this.context.navigate("cron", { search: job.search });
    }
  }

  protected async reveal(button: HTMLButtonElement): Promise<void> {
    const inventory = this.source();
    const isCurrent = this.currentPresentation();
    const first = this.jobs().length;
    const count = this.shown() + PAGE;
    if (!this.hasLoadedMore()) {
      if (this.cannotRevealMore() || !inventory.hasMore()) {
        return;
      }
      await inventory.loadMore();
      if (inventory.error()) {
        return;
      }
    }
    if (!isCurrent()) {
      return;
    }
    this.shown.set(Math.min(count, inventory.jobs().length));
    const page = this.host.ownerDocument;
    if (page.activeElement === button) {
      this.focusAfterRender(
        inventory.jobs()[first]?.id,
        () => isCurrent() && [button, page.body].some((element) => element === page.activeElement),
      );
    }
  }

  protected async retry(button: HTMLButtonElement): Promise<void> {
    const inventory = this.source();
    const isCurrent = this.currentPresentation();
    const page = this.host.ownerDocument;
    const focused = page.activeElement === button;
    await inventory.refresh();
    if (focused && !inventory.error() && isCurrent()) {
      this.focusAfterRender(
        inventory.jobs()[0]?.id,
        () => isCurrent() && page.activeElement === page.body,
      );
    }
  }

  /** Whether the reader still looks at the list that they acted on. */
  private currentPresentation(): () => boolean {
    const identity = this.presentationIdentity();
    const sessionKey = this.sessionKey();
    const gateway = this.gateway();
    return () =>
      this.presentationIdentity() === identity &&
      this.sessionKey() === sessionKey &&
      this.gateway() === gateway &&
      this.presented() &&
      this.host.isConnected;
  }

  private focusAfterRender(jobId: string | undefined, wanted: () => boolean): void {
    afterNextRender(
      () => {
        const target = this.links().find(
          ({ nativeElement }) => nativeElement.dataset["jobId"] === jobId,
        )?.nativeElement;
        if (target && wanted()) {
          target.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
