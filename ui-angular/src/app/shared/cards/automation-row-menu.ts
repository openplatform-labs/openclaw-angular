import { DOCUMENT } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import type { CronCompactJob } from "@ui/api/types.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { confirmCronJobRemoval } from "@ui/components/confirm-cron-job-removal.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { resolveSidebarAttentionKey } from "@ui/components/sidebar-attention-dismissals.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { patchCronJobDefinition } from "@ui/lib/cron/job-definition.ts";
import { cronRunNotStartedMessage, isCronRunNotStartedNotice } from "@ui/lib/cron/run-feedback.ts";
import {
  watchCronJobDefinition,
  type CronJobObservation,
} from "@ui/lib/cron/watch-job-definition.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { ToastService } from "../../core/toasts/toast.service";
import { Menu, type MenuItem } from "../floating/menu";

registerEnglishCatalog(registerCronEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** The row that a menu belongs to, and where in the window it opens. */
export type AutomationMenuPoint = {
  readonly id: string;
  /** Gets the focus back. */
  readonly anchor: HTMLElement;
  readonly x: number;
  readonly y: number;
};

const LOADING: CronJobObservation = { loading: true, writable: false };

/**
 * The actions for one row of a list of automations. One menu serves the whole list:
 *
 *     <app-automation-row-menu [(point)]="menu" [job]="menuJob()" [currentJob]="findJob"
 *       [unread]="..." (navigate)="open($event)" (removed)="..." />
 *
 * Setting `point` opens it, and it becomes null when the menu closes. While the menu is open it
 * follows the definition of the automation, so an action is only on offer while it is possible. The
 * button of the row needs `aria-haspopup="menu"` and `aria-expanded`.
 */
@Component({
  selector: "app-automation-row-menu",
  imports: [Menu],
  template: `
    <app-menu
      transient
      [label]="label()"
      [items]="items()"
      (itemSelect)="select($event.detail.id)"
      (openChange)="openChanged($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationRowMenu {
  readonly point = model.required<AutomationMenuPoint | null>();
  /** The automation at `point`. The menu closes when it leaves the list. */
  readonly job = input.required<CronCompactJob | undefined>();
  /** The automation as the inventory has it now, also when a filter hides its row. */
  readonly currentJob = input.required<(id: string) => CronCompactJob | undefined>();
  /** The last result has not been read, so the menu offers to mark it. */
  readonly unread = input(false);

  /** The query of the automations page that shows what was chosen. */
  readonly navigate = output<string>();
  /** The id of an automation that was removed here. */
  readonly removed = output<string>();

  private readonly app = inject(APPLICATION_CONTEXT);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly menu = viewChild.required(Menu);
  private readonly observed = signal(LOADING);
  private readonly snapshot = storeSignal(this.app.gateway, () => this.app.gateway.snapshot);
  private watch: ReturnType<typeof watchCronJobDefinition> | undefined;
  private shownAt: AutomationMenuPoint | null = null;
  private readonly closedAt = signal<AutomationMenuPoint | null>(null);
  private focusedBefore: Element | null = null;

  protected readonly label = computed(() => {
    const job = this.job();
    return t("cron.actions.moreJob", { name: job?.displayName ?? job?.name ?? "" });
  });

  protected readonly items = computed((): readonly MenuItem[] => {
    const { job, writable, runnable, running } = this.observed();
    const enabled = job?.enabled ?? this.job()?.enabled ?? false;
    const locked = !writable;
    const { canAdmin } = readGatewayOperatorAccess(this.snapshot());
    const items: (MenuItem | false)[] = [
      (enabled || job?.payloadSource?.kind !== "scriptCopy") && {
        id: "run",
        label: t("cron.actions.runNow"),
        icon: iconData.zap,
        disabled: !runnable || running === true,
      },
      {
        id: "toggle",
        label: t(enabled ? "cron.actions.disable" : "cron.actions.enable"),
        icon: enabled ? iconData.pause : iconData.play,
        disabled: locked || (!enabled && !runnable),
      },
      { id: "edit", label: t("cron.detail.edit"), icon: iconData.pencil, disabled: locked },
      {
        id: "clone",
        label: t("cron.actions.clone"),
        icon: iconData.copy,
        disabled: locked || !canAdmin,
      },
      this.unread() && {
        id: "read",
        label: t("cron.actions.markRead"),
        icon: iconData.checkCheck,
        disabled: !resolveSidebarAttentionKey(this.app.gateway),
      },
      {
        id: "remove",
        label: t("cron.actions.remove"),
        icon: iconData.trash,
        disabled: locked,
        variant: "danger",
      },
    ];
    return items.filter((item) => item !== false);
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.point()?.id;
      if (id === undefined) {
        return;
      }
      const watch = untracked(() =>
        watchCronJobDefinition(this.app.gateway, id, (state) => this.observed.set(state)),
      );
      this.watch = watch;
      onCleanup(() => watch.dispose());
    });
    // After a render, because the list may have moved `point` to another row by now.
    afterRenderEffect(() => {
      const point = this.job() ? this.point() : null;
      const closedAt = this.closedAt();
      untracked(() => {
        if (closedAt) {
          this.closedAt.set(null);
        }
        if (closedAt && closedAt === this.point()) {
          this.point.set(null);
        } else {
          this.show(point);
        }
      });
    });
    // The rows are disabled until the definition is there, so the menu opens without a row that
    // could take the focus.
    afterRenderEffect(() => {
      if (this.menu().isOpen() && this.items().some((item) => !item.disabled)) {
        untracked(() => this.focusRows());
      }
    });
  }

  protected openChanged(open: boolean): void {
    if (!open && this.shownAt) {
      this.closedAt.set(this.shownAt);
      this.shownAt = null;
    }
  }

  protected async select(id: string): Promise<void> {
    const row = this.job();
    if (id === "read") {
      if (row?.lastMeaningfulResult) {
        this.app.sidebarAttention.markAutomationResultRead(row.id, row.lastMeaningfulResult.atMs);
      }
      return;
    }
    const { gateway } = this.app;
    const { job, writable, runnable } = this.observed();
    const { client } = gateway.snapshot;
    if (!client || !job || !writable) {
      return;
    }
    const scope = gatewayPresentationScope(gateway);
    const isCurrent = () =>
      scope === gatewayPresentationScope(gateway) && client === gateway.snapshot.client;
    const search = `?job=${encodeURIComponent(job.id)}`;
    try {
      switch (id) {
        case "edit":
          this.navigate.emit(`${search}&tab=settings`);
          break;
        case "clone":
          this.navigate.emit(`${search}&clone`);
          break;
        case "toggle":
          if (job.enabled || runnable) {
            await patchCronJobDefinition(client, job, { enabled: !job.enabled });
          }
          break;
        case "run":
          await this.run(job.displayName ?? job.name, isCurrent);
          break;
        case "remove":
          await this.remove(job, isCurrent, () => client.request("cron.remove", { id: job.id }));
          break;
      }
    } catch (error) {
      if (isCurrent()) {
        this.toasts.show({ severity: "error", message: formatUiError(error) });
      }
    }
  }

  private show(point: AutomationMenuPoint | null): void {
    const menu = this.menu();
    if (!point) {
      if (this.shownAt) {
        menu.close();
      }
      return;
    }
    if (point === this.shownAt) {
      return;
    }
    // Opening closes the menu of another row first. That is not the end of this one.
    this.shownAt = null;
    if (!menu.openAt(point, { returnTarget: point.anchor, focus: "first" })) {
      this.point.set(null);
      return;
    }
    this.shownAt = point;
    this.focusedBefore = this.document.activeElement;
    menu.overlay.surface.dataset["chatAutotypeExempt"] = "";
  }

  private focusRows(): void {
    if (this.focusedBefore && this.document.activeElement === this.focusedBefore) {
      this.menu().focusFirst();
    }
    this.focusedBefore = null;
  }

  private async run(name: string, isCurrent: () => boolean): Promise<void> {
    const result = await this.watch?.run();
    if (!result || !isCurrent()) {
      return;
    }
    if (!result.ok || ("ran" in result && !result.ran)) {
      this.toasts.show({
        severity: isCronRunNotStartedNotice(result) ? "info" : "error",
        message: cronRunNotStartedMessage(result),
      });
      return;
    }
    this.toasts.show({
      severity: "success",
      message:
        "enqueued" in result && result.enqueued
          ? t("cron.runQueued", { runId: result.runId })
          : t("chat.sessionAutomation.runStarted", { name }),
    });
  }

  private async remove(
    job: NonNullable<CronJobObservation["job"]>,
    isCurrent: () => boolean,
    request: () => Promise<unknown>,
  ): Promise<void> {
    const currentJob = this.currentJob();
    if (
      !(await confirmCronJobRemoval(job)) ||
      !isCurrent() ||
      currentJob(job.id)?.updatedAtMs !== job.updatedAtMs
    ) {
      return;
    }
    await request();
    if (isCurrent() && !this.destroyRef.destroyed) {
      this.removed.emit(job.id);
    }
  }
}
