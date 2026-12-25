import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { UpdateRunServingIdentity } from "@openclaw-src/infra/update-run-history-projection.ts";
import type { UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import type { UpdateAvailable, UpdateScheduleState } from "@ui/api/types.ts";
import { canReloadControlUiDocument } from "@ui/app/document-reload-guard.ts";
import {
  hasNativeUpdateBridge,
  NATIVE_UPDATE_AVAILABILITY_CHANGED_EVENT,
} from "@ui/app/native-link-routing.ts";
import {
  confirmAndStartUpdate,
  type ConfirmAndStartUpdateParams,
  type UpdateProgress,
} from "@ui/app/update-confirmation.ts";
import type { ApplicationStatusBanner } from "@ui/app/update-overlay-helpers.ts";
import { projectUpdateRun } from "@ui/app/update-run-projection.ts";
import {
  formatUpdateCampaignLabel,
  formatUpdateTargetLabel,
  isFinishingUpdateCampaign,
  isUpdateActionable,
} from "@ui/app/update-schedule-projection.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import { isUpdateRunAttentionVisible } from "@ui/components/sidebar-attention-update.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createVisibleTime } from "../../core/adapters/visible-clock";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Tooltip } from "../../shared/floating/tooltip.directive";
import { Button } from "../../shared/ui/button";
import { iconFor } from "../../shared/ui/icons";
import { Spinner } from "../../shared/ui/spinner";
import {
  SidebarAttentionFocus,
  SidebarAttentionFocusTarget,
} from "../approvals/sidebar-attention-focus";
import { UpdateGitRevisions } from "../updates/update-git-revisions.component";
import { SidebarNotificationCard } from "./sidebar-notification-card";

registerEnglishCatalog(registerSidebarAttentionEnglish);
registerEnglishCatalog(registerUpdateActionsEnglish);

export type SidebarUpdateCardProps = {
  /** A row of the inbox instead of a card. */
  compact: boolean;
  updateAvailable: UpdateAvailable | null;
  updateSchedule: UpdateScheduleState | null;
  heldUpdateCampaignId: string | null;
  updateBusy: boolean;
  updateRun: UpdateRunRecord | null;
  updateRunAcknowledged: boolean;
  connected: boolean;
  serving?: UpdateRunServingIdentity;
  onCheckStatus?: () => Promise<boolean>;
  prepareRetry?: ConfirmAndStartUpdateParams["prepareRetry"];
  onAcknowledge?: () => void;
  statusBanner: ApplicationStatusBanner | null;
  watchUpdateProgress?: (listener: (progress: UpdateProgress) => void) => () => void;
  canUpdate: boolean;
  canNativeUpdate: boolean;
  canStartNativeUpdate?: ConfirmAndStartUpdateParams["canStartNativeUpdate"];
  canHoldUpdate: boolean;
  onUpdate: () => void;
  captureUpdateTarget?: () => () => boolean;
  /** The gateway serves a newer build than this page. Then the card only offers to reload. */
  refreshRequired: boolean;
  onRefresh: () => Promise<boolean>;
  onHoldUpdate: () => Promise<boolean>;
  onReviewUpdate: () => void;
  onDismiss?: () => void;
};

type Summary = {
  title: string;
  detail: string;
  icon: IconName;
  severity: "error" | "warning";
  timestampMs?: number | null;
};

const runIconName = ({ status }: UpdateRunRecord): IconName =>
  status === "running" ? "refresh" : status === "succeeded" ? "check" : "alertTriangle";

/**
 * An update of the gateway: offered, planned with a countdown, running or done, or a newer build
 * that this page has to be reloaded for.
 */
@Component({
  selector: "openclaw-sidebar-update-card",
  imports: [
    Button,
    IconDirective,
    NgTemplateOutlet,
    SidebarAttentionFocusTarget,
    SidebarNotificationCard,
    Spinner,
    Tooltip,
    TranslatePipe,
    UpdateGitRevisions,
  ],
  templateUrl: "./sidebar-update-card.html",
  styleUrls: [
    "./styles/sidebar-issues-rows.css",
    "./styles/sidebar-update-card.css",
    "./styles/refresh-notice.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarUpdateCard {
  readonly props = input.required<Partial<SidebarUpdateCardProps>>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly icon = iconFor;

  private readonly native = signal(hasNativeUpdateBridge());
  private readonly campaign = computed(() => this.props().updateSchedule?.campaign);
  private readonly now = createVisibleTime(1_000, {
    active: () => {
      const state = this.campaign()?.state;
      return state === "countdown" || state === "waiting-for-idle";
    },
  });

  protected readonly expanded = signal(false);
  protected readonly checkingTarget = signal(false);
  /** The last question about the update got no answer. */
  protected readonly targetFailed = signal(false);
  private readonly holding = signal<string | null>(null);

  private readonly refreshRequired = computed(() => this.props().refreshRequired === true);
  private readonly refreshState = signal<"idle" | "refreshing" | "unreachable" | "blocked">("idle");
  /** Another value after every change of `refreshRequired`, which ends what was asked before. */
  private refreshAttempt = 0;

  private readonly revisions = viewChild(UpdateGitRevisions);

  constructor() {
    effect(() => {
      this.refreshRequired();
      this.refreshAttempt += 1;
      untracked(() => this.refreshState.set("idle"));
    });
    const focus = inject(SidebarAttentionFocus, { optional: true });
    if (focus) {
      effect((onCleanup) => {
        const link = this.revisions()?.compareLink();
        if (link) {
          onCleanup(focus.add(link));
        }
      });
    }
    this.destroyRef.onDestroy(
      listen(window, NATIVE_UPDATE_AVAILABILITY_CHANGED_EVENT, () =>
        this.native.set(hasNativeUpdateBridge()),
      ),
    );
  }

  /** The recorded run says more than the banner of the same run. */
  private readonly visibleBanner = computed(() => {
    const { statusBanner, updateRun } = this.props();
    return statusBanner && (statusBanner.source === "read" || !updateRun) ? statusBanner : null;
  });
  protected readonly status = computed(() => {
    const banner = this.visibleBanner();
    if (banner) {
      return { tone: banner.tone, text: banner.text };
    }
    return this.targetFailed() && !this.checkingTarget()
      ? { tone: "warn", text: t("updates.sidebar.checkFailed") }
      : null;
  });

  private readonly visibleRun = computed(() => {
    const { updateRun, updateRunAcknowledged, connected, serving } = this.props();
    return updateRun &&
      isUpdateRunAttentionVisible(
        updateRun,
        updateRunAcknowledged ?? false,
        connected ? serving : undefined,
      )
      ? updateRun
      : null;
  });
  private readonly finishing = computed(() =>
    isFinishingUpdateCampaign(this.props().updateSchedule),
  );
  /** The update is done, and the gateway waits for its restart. */
  protected readonly finishedRunBehindRestart = computed(() => {
    const run = this.visibleRun();
    return run && run.status !== "running" && this.finishing() ? run : null;
  });
  protected readonly leadingRun = computed(() =>
    this.finishedRunBehindRestart() ? null : this.visibleRun(),
  );
  protected readonly recordedRun = computed(() => {
    const run = this.visibleRun();
    if (!run) {
      return null;
    }
    const { headline, compactLabel } = projectUpdateRun(run, this.props().connected ?? true);
    return { headline, compactLabel, icon: iconFor(runIconName(run)) };
  });
  private readonly expansionChecksTarget = computed(
    () =>
      Boolean(this.props().onCheckStatus) &&
      !this.native() &&
      !this.leadingRun() &&
      !this.finishing(),
  );

  protected readonly busy = computed(
    () => this.props().updateBusy === true || this.campaign()?.state === "applying",
  );
  protected readonly checking = computed(
    () =>
      this.checkingTarget() ||
      (this.props().compact === true && !this.expanded() && this.expansionChecksTarget()),
  );
  protected readonly canUpdate = computed(() => {
    const { canUpdate, canNativeUpdate } = this.props();
    return (this.native() ? canNativeUpdate : canUpdate) === true;
  });
  protected readonly actionable = computed(() => {
    const { updateAvailable, updateSchedule } = this.props();
    return isUpdateActionable(updateAvailable, updateSchedule, this.busy());
  });
  protected readonly planned = computed(() => Boolean(this.campaign()));
  protected readonly countdown = computed(() => {
    const state = this.campaign()?.state;
    return state === "countdown" || state === "waiting-for-idle";
  });
  protected readonly actionText = computed(() => {
    const { updateAvailable, updateSchedule } = this.props();
    const target = formatUpdateTargetLabel(updateSchedule, updateAvailable);
    const campaign = formatUpdateCampaignLabel(updateSchedule, this.now());
    if (campaign) {
      return target ? t("updates.sidebar.campaignTarget", { status: campaign, target }) : campaign;
    }
    if (this.busy()) {
      return t("updates.sidebar.updating");
    }
    const title = this.native()
      ? t("chat.sidebar.updateMacAndGateway")
      : t("chat.sidebar.updateGateway");
    return target
      ? `${title} · ${target}${updateAvailable?.channel === "beta" ? " (beta)" : ""}`
      : title;
  });
  /** The planned update that can still be put off. */
  protected readonly holdable = computed(() => {
    const { canUpdate, canHoldUpdate, updateBusy, heldUpdateCampaignId } = this.props();
    const campaign = this.campaign();
    return campaign &&
      campaign.state !== "applying" &&
      canUpdate &&
      canHoldUpdate &&
      !updateBusy &&
      (campaign.holdUntilMs === undefined || campaign.holdUntilMs <= this.now()) &&
      heldUpdateCampaignId !== campaign.id
      ? { id: campaign.id, busy: this.holding() === campaign.id }
      : null;
  });
  /** Why the update waits, in place of the card. */
  protected readonly compactReason = computed(() => {
    const banner = this.visibleBanner();
    return banner && banner.source !== "read" ? banner.text : null;
  });

  protected readonly summary = computed((): Summary | null => {
    const { statusBanner, updateAvailable, updateSchedule, connected } = this.props();
    if (this.refreshRequired()) {
      return {
        title: t("chat.sidebar.serverUpdatedTitle"),
        detail: t("chat.sidebar.serverUpdatedRefresh"),
        icon: "refresh",
        severity: "warning",
      };
    }
    const run = this.leadingRun();
    if (run) {
      const view = projectUpdateRun(run, connected ?? true);
      return {
        title: view.headline.replace(/^[✅⚠ℹ↩⬆]\uFE0F? /u, ""),
        detail:
          statusBanner?.source === "read"
            ? statusBanner.text
            : this.targetFailed()
              ? t("updates.sidebar.checkFailed")
              : view.compactLabel,
        icon: runIconName(run),
        severity: run.status === "failed" ? "error" : "warning",
        timestampMs: run.status === "running" ? run.createdAtMs : run.finishedAtMs,
      };
    }
    const banner = this.visibleBanner();
    if (!banner && !this.actionable()) {
      return null;
    }
    const campaign = this.campaign();
    const target = formatUpdateTargetLabel(updateSchedule, updateAvailable);
    const danger =
      banner?.tone === "danger" || this.finishedRunBehindRestart()?.status === "failed";
    const common = {
      icon: banner ? "alertTriangle" : this.busy() ? "refresh" : "download",
      severity: danger ? "error" : "warning",
      timestampMs: campaign?.announcedAtMs,
    } as const;
    if (banner && banner.tone !== "info") {
      const reason = banner.text.trim() || t("updates.sidebar.blockedSummary");
      return {
        ...common,
        title: t("updates.sidebar.blockedTitle"),
        detail: !target
          ? reason
          : campaign?.state === "waiting-for-idle"
            ? t("updates.sidebar.blockedWaiting", { target })
            : `${target} · ${reason}`,
      };
    }
    const status = formatUpdateCampaignLabel(updateSchedule, this.now());
    return {
      ...common,
      title: this.finishing()
        ? t("updates.sidebar.finishingTitle")
        : this.busy()
          ? t("updates.sidebar.updating")
          : t("updates.sidebar.availableTitle"),
      detail:
        status && target
          ? t("updates.sidebar.campaignTarget", { status, target })
          : (status ?? target ?? banner?.text ?? t("updates.sidebar.availableSummary")),
    };
  });

  protected readonly refresh = computed(() => {
    const state = this.refreshState();
    const title = t("connection.workspace.reload.title");
    const detail = {
      idle: undefined,
      refreshing: t("common.refreshing"),
      unreachable: t("updates.refreshUnreachable"),
      blocked: t("updates.refreshBlocked"),
    }[state];
    return {
      state,
      problem: state === "unreachable" || state === "blocked" ? state : null,
      text: detail ?? title,
      label: `${title}: ${detail ?? t("connection.workspace.reload.description")}`,
      action: state === "unreachable" ? t("common.retry") : t("connection.workspace.reloadAction"),
    };
  });

  protected toggled(open: boolean): void {
    this.expanded.set(open);
    if (open && this.expansionChecksTarget()) {
      void this.checkTarget();
    }
  }

  protected async checkTarget(): Promise<boolean> {
    const { onCheckStatus, connected, updateBusy } = this.props();
    if (!onCheckStatus) {
      return true;
    }
    if (untracked(this.checkingTarget) || connected === false || updateBusy) {
      return false;
    }
    this.checkingTarget.set(true);
    try {
      const ready = await onCheckStatus();
      this.targetFailed.set(!ready);
      return ready;
    } catch {
      this.targetFailed.set(true);
      return false;
    } finally {
      this.checkingTarget.set(false);
    }
  }

  protected async startUpdate(): Promise<void> {
    const viaNativeApp = hasNativeUpdateBridge();
    const canStart = () => {
      const { canNativeUpdate, canUpdate } = this.props();
      return viaNativeApp ? canNativeUpdate : canUpdate;
    };
    if (this.busy() || !canStart() || (!viaNativeApp && !(await this.checkTarget()))) {
      return;
    }
    if (!viaNativeApp && !(await this.rendered())) {
      return;
    }
    const { connected, refreshRequired, updateAvailable, updateSchedule } = this.props();
    if (
      !this.element.isConnected ||
      connected === false ||
      hasNativeUpdateBridge() !== viaNativeApp ||
      !canStart() ||
      refreshRequired ||
      this.busy() ||
      !isUpdateActionable(updateAvailable, updateSchedule, false)
    ) {
      return;
    }
    this.confirm(undefined, viaNativeApp);
  }

  /** What a check found reaches the inputs with the next rendering. False when the card is gone. */
  private rendered(): Promise<boolean> {
    const { injector } = this;
    if (this.destroyRef.destroyed) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      const stop = this.destroyRef.onDestroy(() => resolve(false));
      afterNextRender(
        () => {
          stop();
          resolve(true);
        },
        { injector },
      );
    });
  }

  protected openRun(): void {
    const { updateRun } = this.props();
    if (updateRun) {
      this.confirm(updateRun);
    }
  }

  private confirm(existingRun?: UpdateRunRecord, viaNativeApp = hasNativeUpdateBridge()): void {
    const props = this.props();
    const isCurrentTarget = props.captureUpdateTarget?.();
    if (!isCurrentTarget) {
      return;
    }
    void confirmAndStartUpdate({
      isCurrentTarget,
      existingRun,
      prepareRetry: viaNativeApp ? undefined : props.prepareRetry,
      prepareGatewayFallback: props.prepareRetry,
      canStartNativeUpdate: props.canStartNativeUpdate,
      startGatewayUpdate: props.onUpdate ?? (() => undefined),
      onCheckStatus: props.onCheckStatus,
      onReviewUpdate: props.onReviewUpdate ?? (() => undefined),
      onAcknowledge: props.onAcknowledge,
      watchUpdateProgress: props.watchUpdateProgress,
      updateAvailable: props.updateAvailable ?? null,
      updateSchedule: props.updateSchedule ?? null,
      viaNativeApp,
    });
  }

  protected async hold(campaignId: string): Promise<void> {
    this.holding.set(campaignId);
    try {
      await this.props().onHoldUpdate?.();
    } finally {
      this.holding.update((current) => (current === campaignId ? null : current));
    }
  }

  protected async refreshControlUi(): Promise<void> {
    if (this.refreshState() === "refreshing") {
      return;
    }
    const attempt = this.refreshAttempt;
    this.refreshState.set("refreshing");
    let reloading = false;
    try {
      reloading = (await this.props().onRefresh?.()) ?? false;
    } catch {
      // Shown as an unreachable gateway.
    }
    if (!reloading && attempt === this.refreshAttempt) {
      this.refreshState.set(canReloadControlUiDocument() ? "unreachable" : "blocked");
    }
  }
}
