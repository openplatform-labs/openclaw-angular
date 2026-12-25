import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  type TemplateRef,
  untracked,
  viewChild,
} from "@angular/core";
import type { ProgressCard, SessionRunStatus } from "@openclaw/gateway-protocol";
import { iconData } from "@ui/components/icon-data.ts";
import {
  progressCardPresentation,
  type SessionProgressCardRefreshAction,
} from "@ui/components/session-progress-card.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerSessionProgressEnglish } from "@ui/i18n/locales/en-session-progress.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionProgressCardRuntime } from "@ui/lib/session-progress-runtime.ts";
import { projectProgressCardRuntime } from "@ui/pages/chat/chat-progress-card-runtime.ts";
import { hasLoadedDetailsSubagents } from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import type { ChatDetailsSnapshot } from "@ui/pages/chat/session-details-snapshot-schema.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import type { MenuItemContext } from "../../../shared/floating/menu-types";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import {
  ProgressDetailsContent,
  ProgressDetailsRefresh,
  ProgressDetailsRefreshStatus,
  SessionProgressCard,
  SessionProgressStyles,
} from "../../../shared/session-view/progress";
import { SwitchIndicator } from "../../../shared/ui/switch-indicator";
import { useDetailsStyles } from "./details-styles";
import { writeDetailsSnapshot } from "./details-snapshot";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerSessionProgressEnglish);

/** The task progress of the session as a card in its details, with a menu of preferences. */
@Component({
  selector: "openclaw-chat-details-progress",
  imports: [PanelLoadingSkeleton, SessionProgressCard, TranslatePipe],
  template: `
    @let details = props();
    @if (details?.progressCard; as card) {
      @let view = presentation();
      <app-session-progress-card
        placement="details"
        [card]="card"
        [desktopDetails]="desktop()"
        [onDismiss]="details?.onDismissProgressCard"
        [onClearSaved]="clearSaved()"
        [sessionStatus]="view?.sessionStatus"
        [startedAt]="view?.startedAt"
        [endedAt]="view?.endedAt"
        [hasActiveRun]="view?.hasActiveRun"
        [runtime]="view?.runtime"
        [collapseComposerByDefault]="details?.collapseTaskProgress"
        [composerDisclosureContext]="disclosure()"
        [refreshAction]="details?.progressCardRefresh"
        [reserveRefresh]="desktop() && details?.progressCardRefreshReserved === true"
        [menuOptions]="menuOptions()"
        [presented]="presented()"
      />
    } @else if (details?.progressCardInitialLoading) {
      <app-panel-loading-skeleton
        compact
        variant="document"
        [label]="'sessionProgressCard.widgetLoading' | t"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsProgress {
  readonly props = input<ChatDetailsProps>();
  readonly presented = input.required({ transform: flag });
  readonly desktop = input(false, { transform: flag });
  readonly menuRef = input<(menu: Menu | undefined) => void>();
  readonly onHideProgress = input<() => void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly progressCard = viewChild(SessionProgressCard);

  private readonly live = computed((): ChatDetailsSnapshot["progress"] => {
    const details = this.props();
    const card = details?.progressCard;
    if (!card) {
      return undefined;
    }
    const session = details.selectedSession;
    return {
      revision: card.revision,
      updatedAt: card.updatedAt,
      sessionStatus: session?.status,
      startedAt: session?.startedAt,
      endedAt: session?.endedAt,
      hasActiveRun: details.runActive,
      runtime: projectProgressCardRuntime(session, details, card.updatedAt, details.connected),
    };
  });
  private readonly liveReady = computed(() => {
    const details = this.props();
    return Boolean(
      details?.connected &&
      !details.progressCardInitialLoading &&
      (hasLoadedDetailsSubagents(details) || details.subagentSessionsUnavailable),
    );
  });
  /** What the last visit showed, as long as it is about the same card. */
  private readonly remembered = computed(() => {
    const details = this.props();
    const saved = details?.cachedDetails?.progress;
    return this.desktop() &&
      saved?.revision === details?.progressCard?.revision &&
      saved?.updatedAt === details?.progressCard?.updatedAt
      ? saved
      : undefined;
  });
  protected readonly presentation = computed(
    () => (!this.liveReady() && this.remembered()) || this.live(),
  );
  protected readonly disclosure = computed(() => {
    const details = this.props();
    return {
      presented: this.presented(),
      gatewayScope: details?.gatewayScope,
      sessionIdentity: details?.progressCardIdentity,
      cardLifetime: details?.progressCardLifetime,
      manualOnly: true,
    };
  });
  protected readonly clearSaved = computed(() => {
    const clear = this.props()?.onClearSavedProgressCard;
    return (
      clear &&
      ((card: ProgressCard) => {
        const panel = this.host.closest<HTMLElement>(".chat-details");
        clear(card);
        // The card goes away, and with it the button that had the focus.
        queueMicrotask(() => {
          const { activeElement, body } = this.host.ownerDocument;
          if (activeElement === body || this.host.contains(activeElement)) {
            panel?.focus({ preventScroll: true });
          }
        });
      })
    );
  });
  protected readonly menuOptions = computed(() => {
    const icon = (name: "eyeOff" | "foldVertical" | "settings") =>
      this.desktop() ? iconData[name] : undefined;
    const collapsed = this.props()?.collapseTaskProgress === true;
    const items: MenuEntry[] = [
      { id: "hide", label: t("chat.sessionDetails.hideProgress"), icon: icon("eyeOff") },
      {
        id: "collapse",
        label: t("chat.sessionDetails.collapseDefault"),
        type: "checkbox",
        checked: collapsed,
        icon: icon("foldVertical"),
      },
      { id: "settings", label: t("chat.sessionDetails.settings"), icon: icon("settings") },
    ];
    return {
      class: "chat-details-progress__menu",
      disabled: !this.presented(),
      items,
      onSelect: (event: MenuSelectEvent) => this.selectOption(event.detail.id),
    };
  });

  constructor() {
    useDetailsStyles();
    writeDetailsSnapshot(
      () => this.props()?.onDetailsSnapshot,
      () => {
        const progress = this.desktop() && this.liveReady() ? this.live() : undefined;
        return progress && { progress };
      },
    );
    effect((onCleanup) => {
      const publish = this.menuRef();
      const menu = this.progressCard()?.menu();
      if (publish && menu) {
        untracked(() => publish(menu));
        onCleanup(() => publish(undefined));
      }
    });
  }

  private selectOption(id: string): void {
    const details = this.props();
    switch (id) {
      case "hide":
        this.onHideProgress()?.();
        details?.onHideTaskProgress?.();
        break;
      case "collapse":
        details?.onCollapseTaskProgressChange?.(!details.collapseTaskProgress);
        break;
      case "settings":
        details?.onOpenTaskProgressSettings?.();
        break;
    }
  }
}

export type MobileTaskProgressProps = {
  readonly card: ProgressCard | null | undefined;
  readonly initialLoading: boolean;
  readonly error?: "access-denied" | "unavailable";
  readonly presented: boolean;
  readonly refreshAction?: SessionProgressCardRefreshAction;
  readonly showTaskProgress: boolean;
  readonly onShowTaskProgressChange: (shown: boolean) => void;
  readonly onClearSavedProgressCard?: (card: ProgressCard) => void;
  readonly sessionStatus?: SessionRunStatus;
  readonly startedAt?: number;
  readonly endedAt?: number;
  readonly hasActiveRun?: boolean;
  readonly runtime?: SessionProgressCardRuntime;
};

/** The task progress as a page of the details on a phone. */
@Component({
  selector: "app-mobile-task-progress-content",
  imports: [
    PanelEmptyState,
    PanelLoadingSkeleton,
    ProgressDetailsContent,
    ProgressDetailsRefreshStatus,
    SessionProgressStyles,
    TranslatePipe,
  ],
  template: `
    @let view = props();
    <div class="task-progress-details task-progress-details--mobile">
      @if (view.card; as card) {
        <app-progress-details-refresh-status
          [card]="card"
          [action]="view.refreshAction"
          [disabled]="!view.presented"
        />
        <app-progress-details-content
          [card]="card"
          [sessionStatus]="view.sessionStatus"
          [startedAt]="view.startedAt"
          [endedAt]="view.endedAt"
          [hasActiveRun]="view.hasActiveRun"
          [runtime]="view.runtime"
        />
      } @else if (view.error) {
        <div class="chat-details__muted" role="status">
          {{
            (view.error === "access-denied"
              ? "sessionProgressCard.widgetAccessDenied"
              : "sessionProgressCard.widgetUnavailable"
            ) | t
          }}
        </div>
      } @else if (view.initialLoading || view.card === undefined) {
        <app-panel-loading-skeleton
          compact
          variant="document"
          [label]="'sessionProgressCard.widgetLoading' | t"
        />
      } @else {
        <app-panel-empty-state
          presentation="mobile"
          [icon]="icons.listChecks"
          [heading]="'sessionProgressCard.detailsEmptyTitle' | t"
          [description]="'sessionProgressCard.detailsEmptyDescription' | t"
        />
      }
    </div>
    <app-session-progress-styles />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileTaskProgressContent {
  readonly props = input.required<MobileTaskProgressProps>();

  protected readonly icons = iconData;

  constructor() {
    useDetailsStyles();
  }
}

/** Below that page: which step it is, a refresh and more in a menu. */
@Component({
  selector: "app-mobile-task-progress-controls",
  imports: [
    IconDirective,
    Menu,
    MenuTrigger,
    ProgressDetailsRefresh,
    SessionProgressStyles,
    SwitchIndicator,
    TranslatePipe,
  ],
  template: `
    @let props = view();
    <div class="task-progress-details__mobile-controls">
      @if (position(); as position) {
        <output
          class="task-progress-details__position"
          [attr.aria-label]="'sessionProgressCard.stepCount' | t: position"
        >
          {{ position.current }} / {{ position.total }}
        </output>
      }
      <div class="task-progress-details__mobile-actions">
        @if (props.card; as card) {
          <app-progress-details-refresh
            hideTooltip
            [card]="card"
            [action]="props.refreshAction"
            [disabled]="!props.presented"
          />
        }
        <button
          type="button"
          class="task-progress-details__mobile-options"
          [appMenuTrigger]="menu"
          [disabled]="!props.presented"
          [attr.aria-label]="'chat.sessionDetails.progressOptions' | t"
        >
          <svg [appIcon]="icons.moreHorizontal"></svg>
        </button>
        <app-menu
          #menu
          transient
          placement="top-end"
          panelClass="task-progress-details__mobile-menu"
          [label]="'chat.sessionDetails.progressOptions' | t"
          [disabled]="!props.presented"
          [items]="items()"
          (itemSelect)="select($event)"
        />
        <ng-template #switch>
          <span class="task-progress-details__switch" inert>
            <app-switch-indicator [checked]="props.showTaskProgress" />
          </span>
        </ng-template>
      </div>
    </div>
    <app-session-progress-styles />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileTaskProgressControls {
  readonly view = input.required<MobileTaskProgressProps>({ alias: "props" });

  protected readonly icons = iconData;
  private readonly menu = viewChild.required(Menu);
  private readonly switch = viewChild.required<TemplateRef<MenuItemContext>>("switch");
  protected readonly position = computed(() => {
    const { card, sessionStatus, startedAt, endedAt, hasActiveRun, runtime } = this.view();
    const shown =
      card &&
      progressCardPresentation(
        card,
        sessionStatus,
        startedAt,
        endedAt,
        hasActiveRun ?? true,
        runtime,
      );
    return shown?.counts
      ? { current: String(shown.currentPosition), total: String(shown.counts.total) }
      : undefined;
  });
  protected readonly items = computed((): MenuEntry[] => {
    const { showTaskProgress, onClearSavedProgressCard, card } = this.view();
    return [
      {
        id: "show-in-chat",
        label: t("sessionProgressCard.showInChat"),
        type: "checkbox",
        checked: showTaskProgress,
        class: "oc-menu-item--switch task-progress-details__show-in-chat",
        details: this.switch(),
      },
      ...(onClearSavedProgressCard && card
        ? [
            {
              kind: "group" as const,
              id: "clear-group",
              class: "task-progress-details__clear-group",
              items: [
                {
                  id: "clear",
                  label: t("sessionProgressCard.clearSaved"),
                  variant: "danger" as const,
                  icon: iconData.trash,
                },
              ],
            },
          ]
        : []),
    ];
  });

  constructor() {
    useDetailsStyles();
    effect(() => {
      if (!this.view().presented) {
        untracked(() => this.menu().close("none"));
      }
    });
  }

  protected select(event: MenuSelectEvent): void {
    const { presented, card, showTaskProgress, ...props } = this.view();
    if (!presented) {
      return;
    }
    if (event.detail.id === "show-in-chat") {
      props.onShowTaskProgressChange(!showTaskProgress);
    } else if (event.detail.id === "clear" && card) {
      props.onClearSavedProgressCard?.(card);
    }
  }
}
