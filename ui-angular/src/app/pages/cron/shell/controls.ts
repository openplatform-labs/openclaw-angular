import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import arrowLeft from "@carbon/icons/es/arrow--left/16.js";
import locked from "@carbon/icons/es/locked/16.js";
import more from "@carbon/icons/es/overflow-menu--horizontal/16.js";
import type { CronJob } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { canExecuteCronJob } from "@ui/lib/cron/human-owner.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import type { MenuEntry, MenuSelectEvent } from "../../../shared/floating/menu-types";
import { IconButton } from "../../../shared/ui/icon-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { Switch } from "../../../shared/ui/switch";
import { createCurrent, type CronProps } from "../cron-props";

registerEnglishCatalog(registerCronEnglish);

/** What could not be read or done, and what was done. */
@Component({
  selector: "app-cron-banners",
  imports: [InlineAlert],
  template: `
    @if (props().statusError; as message) {
      <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
    }
    @if (error(); as message) {
      <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
    }
    @if (props().notice; as notice) {
      <app-inline-alert tone="info">{{ notice }}</app-inline-alert>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronBanners {
  readonly props =
    input.required<Pick<CronProps, "error" | "statusError" | "notice" | "modelRead">>();
  /** The list of models matters, because the form is open. */
  readonly models = input(false, { transform: flag });

  protected readonly error = computed(() => {
    const { error, modelRead } = this.props();
    if (error) return error;
    return this.models() && modelRead?.phase === "failed" ? formatUiError(modelRead.error) : null;
  });
}

/** Back to the list, where the page shows the list itself. */
@Component({
  selector: "app-cron-back-row",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (props().listsJobs) {
      <button
        type="button"
        data-test-id="cron-back"
        [disabled]="props().busy && !props().toggleSavingJobId"
        (click)="props().onClosePanel()"
      >
        <svg [appIcon]="arrowLeft"></svg>{{ "cron.detail.back" | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;

      &:not(:has(button)) {
        display: none;
      }
    }

    button {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      min-height: 28px;
      padding: 2px 0;
      border: 0;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: var(--control-ui-text-sm);
      font-weight: 600;
      cursor: var(--cursor-action);

      &:hover {
        color: var(--text-strong);
      }

      &:disabled {
        color: var(--cds-text-disabled);
        cursor: default;
      }
    }

    @media (pointer: coarse) {
      button {
        min-height: 40px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronBackRow {
  readonly props =
    input.required<Pick<CronProps, "listsJobs" | "busy" | "toggleSavingJobId" | "onClosePanel">>();

  protected readonly arrowLeft = arrowLeft;
}

/** Why everything is read-only. */
@Component({
  selector: "app-cron-admin-note",
  imports: [IconDirective, TranslatePipe],
  template: `<svg [appIcon]="locked"></svg><span>{{ "cron.adminRequired" | t }}</span>`,
  host: { class: "cron-admin-note", role: "note" },
  styles: `
    :host {
      display: inline-flex;
      gap: var(--space-1);
      align-items: center;
      align-self: flex-end;
      min-width: 0;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }

    svg {
      flex: none;
      width: 12px;
      height: 12px;
    }

    @media (max-width: 560px) {
      :host {
        align-self: flex-start;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronAdminNote {
  protected readonly locked = locked;
}

/** What else can be done with an automation. */
@Component({
  selector: "app-cron-job-menu",
  imports: [IconButton, Menu, MenuTrigger],
  template: `
    <button
      appIconButton
      glyph="row"
      class="cron-job-menu__trigger"
      [size]="28"
      [icon]="more"
      [label]="label()"
      [appMenuTrigger]="menu"
    ></button>
    <app-menu
      #menu
      placement="bottom-end"
      [label]="label()"
      [items]="items()"
      (itemSelect)="select($event)"
    />
  `,
  host: { class: "cron-job-menu" },
  styles: `
    :host {
      display: inline-flex;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronJobMenu {
  readonly props =
    input.required<
      Pick<CronProps, "busy" | "connected" | "canManage" | "canCreate" | "onClone" | "onRemove">
    >();
  readonly job = input.required<CronJob>();

  protected readonly more = more;
  private readonly current = createCurrent(this.props, this.job);
  protected readonly label = computed(() => {
    const job = this.current();
    return t("cron.actions.moreJob", { name: job.displayName ?? job.name });
  });
  private readonly canClone = computed(() => this.props().canCreate ?? this.props().canManage);
  protected readonly items = computed((): readonly MenuEntry[] => {
    const { busy, canManage, connected } = this.props();
    return [
      { id: "clone", label: t("cron.actions.clone"), disabled: busy || !this.canClone() },
      {
        id: "remove",
        label: t("cron.actions.remove"),
        variant: "danger",
        disabled: busy || !connected || !canManage,
      },
    ];
  });

  protected select({ detail: { id } }: MenuSelectEvent): void {
    const { canManage, connected, onClone, onRemove } = this.props();
    if (!canManage) return;
    if (id === "clone" && this.canClone()) onClone(this.job());
    if (id === "remove" && connected) void onRemove(this.job());
  }
}

/** Turns an automation on and off. It changes once the Gateway has said yes. */
@Component({
  selector: "app-cron-enabled-switch",
  imports: [Switch],
  template: `
    <app-switch
      [checked]="current().enabled"
      [label]="stateLabel()"
      [saving]="saving()"
      [disabled]="disabled()"
      [accept]="toggle"
    />
    @if (!compact()) {
      <span aria-hidden="true">{{ stateLabel() }}</span>
    }
  `,
  host: { class: "cron-enabled-toggle", "data-test-id": "cron-toggle-enabled" },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      gap: var(--space-2);
      align-items: center;
    }

    span {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronEnabledSwitch {
  readonly props =
    input.required<
      Pick<
        CronProps,
        | "busy"
        | "connected"
        | "canManage"
        | "gateway"
        | "transferConflict"
        | "toggleSavingJobId"
        | "onToggle"
      >
    >();
  readonly job = input.required<CronJob>();
  /** The state is written beside it already. */
  readonly compact = input(false, { transform: flag });

  protected readonly current = createCurrent(this.props, this.job);
  private readonly canToggle = computed(() => {
    const { canManage, gateway, transferConflict } = this.props();
    const job = this.current();
    return canManage && !transferConflict && (job.enabled || canExecuteCronJob(gateway, job));
  });
  protected readonly saving = computed(() => this.props().toggleSavingJobId === this.job().id);
  protected readonly disabled = computed(() => {
    const { busy, connected } = this.props();
    return !connected || !this.canToggle() || (busy && !this.saving());
  });
  protected readonly stateLabel = computed(() => {
    const job = this.current();
    if (job.state?.autoDisabled) return t("cron.detail.autoDisabled");
    return t(job.enabled ? "cron.detail.active" : "cron.detail.paused");
  });

  protected readonly toggle = (enabled: boolean): boolean => {
    if (this.canToggle()) this.props().onToggle(this.job(), enabled);
    return false;
  };
}
