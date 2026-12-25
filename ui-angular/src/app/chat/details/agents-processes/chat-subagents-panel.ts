import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import type { ChatInputRegion } from "@ui/app/chat-input-owner.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { isSessionRunStateActive } from "@ui/lib/session-run-state.ts";
import type { PaneSessionChangeOptions } from "@ui/pages/chat/chat-pane-shared.ts";
import {
  endedWithoutFinishing,
  isUnfinishedSubagent,
} from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { ChildView } from "@ui/pages/chat/subagents-panel-children.ts";
import type { SubagentsPanelData, SubagentsPanelRow } from "@ui/pages/chat/subagents-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createSubagentsPanel } from "../../../pages/chat/panels/session-panels";
import { flag } from "../../../shared/carbon/carbon-element";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import { ScrollPortDirective } from "../../side-panel/region/mobile-panel-launcher";
import { SessionPanelGroups } from "../../side-panel/region/session-panel";
import { ChatSubagentsMobileList, type ChatSubagentMobileItem } from "./chat-subagents-mobile";
import { ChatSubagentsNative } from "./chat-subagents-native";
import { ChatSubagentsPanelDesktop } from "./chat-subagents-panel-desktop";
import { createSubagentsPresentation } from "./chat-subagents-presentation";
import { SubagentListItem } from "./subagent-list-item";
import { isUnfinishedRow, pausedSubagentStatus } from "./subagent-elapsed";
import { SubagentReader } from "./subagent-pane";
import { useSubagentsDesktopStyles } from "./subagent-styles";
import { SubagentsPageNotice } from "./subagents-page-notice";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

let instances = 0;

/**
 * The subagents of a session, and the conversation of one of them in place of the list. `mobile`
 * chooses the list for a phone or for a computer; without it the panel is a plain list for a narrow
 * column. The rows come from `createSubagentsPanel`.
 */
@Component({
  selector: "openclaw-chat-subagents-panel",
  imports: [
    Button,
    ChatSubagentsMobileList,
    ChatSubagentsNative,
    ChatSubagentsPanelDesktop,
    NgTemplateOutlet,
    PanelEmptyState,
    PanelLoadingSkeleton,
    ScrollPortDirective,
    SessionPanelGroups,
    SubagentListItem,
    SubagentReader,
    SubagentsPageNotice,
    TranslatePipe,
  ],
  templateUrl: "./chat-subagents-panel.html",
  host: { "[attr.presented]": "presented() ? '' : null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSubagentsPanel {
  readonly sessionKey = input("");
  readonly agentId = input("main");
  readonly presented = input(true, { transform: flag });
  readonly paneId = input("single");
  readonly presentationId = input("single");
  readonly inputRegion = input<ChatInputRegion>("page");
  readonly mobile = input<boolean>();
  readonly onScrollPortRef = input<(element: HTMLElement) => () => void>();
  readonly doneExpanded = input<boolean>();
  /** Gives the key of the subagent to open, once. Null shows the list. */
  readonly showRequest = input<() => string | null | undefined>();
  readonly onSessionSelect =
    input<(sessionKey: string, options?: PaneSessionChangeOptions) => boolean | void>();
  readonly doneExpandedChange = output<boolean>();

  private readonly panel = createSubagentsPanel(inject(APPLICATION_CONTEXT), () => ({
    sessionKey: this.sessionKey(),
    agentId: this.agentId(),
    presented: this.presented(),
    mobile: this.mobile() === true,
    showRequest: this.showRequest(),
  }));
  protected readonly source: () => SubagentsPanelData = this.panel.data;
  protected readonly readiness = createSubagentsPresentation(this.panel.data);
  private readonly mobileList = viewChild(ChatSubagentsMobileList);
  private readonly mobileRetry = viewChild<string, ElementRef<HTMLButtonElement>>("mobileRetry", {
    read: ElementRef,
  });
  private mobileReturn: { scrollTop: number; focus: HTMLElement | null } | undefined;

  protected readonly icons = iconData;
  protected readonly finishedId = `chat-subagents-finished-${++instances}`;
  protected readonly finishedOpen = linkedSignal({
    source: () => JSON.stringify([this.sessionKey(), this.agentId()]),
    computation: () => true,
  });
  /** A copy, since the data changes in place. */
  protected readonly data = computed(() => {
    const data = this.panel.data();
    return {
      rows: data.rows,
      loading: data.loading,
      hasResult: data.hasResult,
      hasMore: data.hasMore,
      nextPageViews: data.nextPageViews,
      loadingMore: data.loadingMore,
      pageError: data.pageError,
      stopError: data.stopError,
      nativeSnapshot: data.nativeSnapshot,
      nativeError: data.nativeError,
      complete: data.hasCompleteRoster,
    };
  });
  protected readonly selected = computed(() => this.panel.data().selection.target);
  protected readonly listPresented = computed(() => !this.selected() && this.presented());
  protected readonly readerId = computed(() => {
    const target = this.selected();
    return target ? `${this.presentationId()}:subagent:${target.key}` : undefined;
  });
  protected readonly emptyLoading = computed(() => {
    const { hasResult, rows, nativeSnapshot, nativeError, stopError, loading } = this.data();
    return !hasResult && !rows.length && !nativeSnapshot && !nativeError && !stopError && loading;
  });
  protected readonly canShowEmpty = computed(() => {
    const { hasResult, hasMore, pageError, stopError } = this.data();
    return hasResult && !hasMore && !pageError && !stopError;
  });
  protected readonly running = computed(() => this.data().rows.filter(isUnfinishedRow));
  protected readonly finished = computed(() =>
    this.data().rows.filter((row) => !isUnfinishedRow(row)),
  );
  protected readonly mobileRunning = computed(() => this.running().map((row) => this.item(row)));
  protected readonly mobileFinished = computed(() => this.finished().map((row) => this.item(row)));
  protected readonly formatCount = computed(() => {
    const { complete } = this.data();
    return (count: number) =>
      complete ? String(count) : t("chat.subagentsPanel.loadedCount", { count: String(count) });
  });

  constructor() {
    useSubagentsDesktopStyles();
    const inspected = computed(() => this.selected()?.key);
    effect((onCleanup) => {
      const key = inspected();
      if (key) {
        const owner = untracked(this.panel.data);
        owner.inspect(key);
        onCleanup(() => owner.inspect(null));
      }
    });
    effect(() => {
      this.sessionKey();
      this.agentId();
      this.mobileReturn = undefined;
    });
    afterRenderEffect(() => {
      const list = this.mobileList()?.element;
      const retry = this.mobileRetry()?.nativeElement;
      if (this.mobile() !== true || !this.listPresented() || !this.mobileReturn) {
        return;
      }
      if (!list && !retry) {
        return;
      }
      const { scrollTop, focus } = this.mobileReturn;
      this.mobileReturn = undefined;
      if (list) {
        list.scrollTop = scrollTop;
      }
      const target =
        focus?.isConnected && list?.contains(focus)
          ? focus
          : (retry ?? this.mobileList()?.firstButton());
      target?.focus({ preventScroll: true });
    });
  }

  protected readonly formatError = formatUiError;

  protected readonly moreLabel = (view: ChildView) =>
    t(
      view === "working"
        ? "chat.subagentsPanel.showMoreWorking"
        : "chat.subagentsPanel.showMoreFinished",
    );

  protected readonly loadMore = (view: ChildView) => this.panel.data().loadMore(view);

  protected readonly createMobileStop = (key: () => string) =>
    this.readiness.createStop(() =>
      this.panel.data().rows.find((row) => row.session.key === key()),
    );

  protected readonly rowKey = (row: SubagentsPanelRow) => row.session.key;

  protected refresh(): void {
    void this.panel.data().refresh();
  }

  protected showMore(view: ChildView): void {
    if (view === "finished") {
      this.finishedOpen.set(true);
    }
    void this.loadMore(view);
  }

  protected open(key: string): void {
    this.panel.select(key);
  }

  protected openMobile(key: string): void {
    const list = this.mobileList()?.element;
    const focus = list?.ownerDocument.activeElement;
    this.mobileReturn = {
      scrollTop: list?.scrollTop ?? 0,
      focus: focus instanceof HTMLElement ? focus : null,
    };
    this.panel.select(key);
  }

  protected showList(): void {
    this.panel.select(null);
  }

  private item(row: SubagentsPanelRow): ChatSubagentMobileItem {
    const owner = this.panel.data();
    const { session } = row;
    const active = isSessionRunStateActive(session);
    const status =
      session.status === "queued"
        ? "queued"
        : active
          ? "running"
          : isUnfinishedSubagent(session)
            ? "waiting"
            : (endedWithoutFinishing(session) ?? "finished");
    const labels = {
      queued: "common.queued",
      running: "common.running",
      waiting: "chat.waitingOnSubagents",
      failed: "common.failed",
      stopped: "chat.sessionDetails.stopped",
      finished: "common.completed",
    } as const;
    const title = resolveSessionDisplayName(session.key, session);
    return {
      key: session.key,
      title,
      modelLabel: row.modelLabel,
      modelCompactLabel: row.modelCompactLabel,
      modelProvider: row.modelProvider,
      status,
      statusLabel:
        (status === "waiting" ? pausedSubagentStatus(session) : undefined) ?? t(labels[status]),
      session,
      stop:
        active && session.activeRunIds?.length === 1
          ? {
              target: JSON.stringify([session.key, session.sessionId, session.activeRunIds]),
              label: t(row.stopping ? "chat.subagentsPanel.stopping" : "chat.runControls.stop"),
              accessibleLabel: row.stopping
                ? t("chat.subagentsPanel.stopping")
                : t("chat.subagentsPanel.stop", { name: title }),
              disabled: !row.canStop,
              pending: row.stopping,
              disabledReason: row.stopAccess.allowed ? undefined : row.stopAccess.reason,
              confirmation: {
                title: t("chat.subagentsPanel.stopConfirmTitle"),
                message: t("chat.subagentsPanel.stopConfirmMessage"),
                confirmLabel: t("chat.subagentsPanel.stopConfirmAction"),
                cancelLabel: t("common.cancel"),
              },
              onConfirm: () => owner.stop(row),
            }
          : undefined,
    };
  }
}
