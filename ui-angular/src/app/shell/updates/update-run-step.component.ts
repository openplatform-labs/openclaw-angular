import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import checkmarkOutline from "@carbon/icons/es/checkmark--outline/16.js";
import circleDash from "@carbon/icons/es/circle-dash/16.js";
import closeOutline from "@carbon/icons/es/close--outline/16.js";
import incomplete from "@carbon/icons/es/incomplete/16.js";
import subtractAlt from "@carbon/icons/es/subtract--alt/16.js";
import type { UpdateRunStep } from "@openclaw-src/infra/update-run-record.ts";
import { UPDATE_RUN_PHASES } from "@openclaw/gateway-protocol/update-run-vocabulary";
import { formatUpdateRunDuration, updateRunStepOwner } from "@ui/app/update-run-projection.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective, type CarbonIcon } from "../../shared/carbon/icon.directive";

registerEnglishCatalog(registerUpdateActionsEnglish);

const STEP_LABELS = new Map([
  ["snapshot-space-preflight", "snapshotSpace"],
  ["updater-runtime-retention", "prepareUpdater"],
  ["candidate-snapshot", "snapshot"],
  ["git fetch", "fetch"],
  ["git fetch tags", "fetch"],
  ["git fetch target tag", "fetch"],
  ["global update", "update"],
  ["global update (omit optional)", "update"],
  ["fetch", "fetch"],
  ["worktree", "checkout"],
  ["pack", "download"],
  ["install", "install"],
  ["build", "build"],
  ["build:iroh", "buildIroh"],
  ["ui:build", "buildUi"],
  ["doctor", "doctor"],
]);

const STEP_ICONS: Record<UpdateRunStep["status"], CarbonIcon> = {
  completed: checkmarkOutline,
  in_progress: incomplete,
  pending: circleDash,
  failed: closeOutline,
  skipped: subtractAlt,
};

/** Steps without a translation keep the name that the updater gave them. */
export function formatUpdateRunStepLabel(step: string): string {
  const owner = updateRunStepOwner(step);
  if (UPDATE_RUN_PHASES.some((phase) => phase === owner)) {
    return t(`updates.run.phase.${owner}`);
  }
  const key = STEP_LABELS.get(owner.replace(/^prepare:/u, ""));
  const label = key
    ? t(`updates.run.stepLabel.${key}`)
    : owner.replace(/[-_:]+/gu, " ").replace(/^./u, (letter) => letter.toUpperCase());
  return step.startsWith("warning:") ? t("updates.run.stepWarning", { step: label }) : label;
}

/** One row of UpdateRunView: a phase, or a step with the output that it recorded. */
@Component({
  selector: "li[appUpdateRunStep]",
  imports: [IconDirective],
  template: `
    <svg class="update-run-view__mark" [appIcon]="icon()"></svg>
    @if (step().detail; as detail) {
      <details class="update-run-view__step-detail">
        <summary>{{ name() }}</summary>
        <pre class="update-run-view__step-output" tabindex="0" [attr.aria-label]="name()">{{
          detail
        }}</pre>
      </details>
    } @else {
      <span>{{ name() }}</span>
    }
    <span class="update-run-view__step-status">{{ status() }}{{ elapsed() }}</span>
  `,
  host: {
    class: "update-run-view__step",
    "[attr.data-step]": "step().step",
    "[attr.data-status]": "step().status",
    "[title]": "step().step",
    "[attr.aria-label]": "name() + ': ' + status()",
  },
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      padding: 5px 8px;
      border-radius: var(--radius-sm);
      font-size: 12px;
      overflow-wrap: anywhere;
    }

    :host([data-status="in_progress"]) {
      background: var(--accent-subtle);
      color: var(--text-strong);
    }

    :host([data-status="failed"]) {
      color: var(--danger);
    }

    :host(:is([data-status="skipped"], [data-status="pending"])) {
      color: var(--muted);
    }

    .update-run-view__mark {
      flex: none;
      width: 14px;
      height: 14px;
    }

    :host([data-status="completed"]) .update-run-view__mark {
      color: var(--ok);
    }

    .update-run-view__step-status {
      flex: none;
      margin-inline-start: auto;
      color: var(--muted);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }

    .update-run-view__step-detail {
      flex: 1;
      min-width: 0;
    }

    summary {
      padding: 4px 0;
    }

    .update-run-view__step-output {
      max-height: 144px;
      margin: 0;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg);
      color: var(--text);
      overflow: auto;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      font-family: var(--mono);
      font-size: 11px;
      line-height: 1.5;
    }

    @media (forced-colors: active) {
      :host([data-status="in_progress"]) {
        outline: 1px solid Highlight;
        outline-offset: -1px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateRunStepRow {
  readonly step = input.required<UpdateRunStep>({ alias: "appUpdateRunStep" });
  readonly label = input<string>();
  /** The current time while the run is followed live. Without it no elapsed time is shown. */
  readonly nowMs = input<number>();

  protected readonly name = computed(
    () => this.label() ?? formatUpdateRunStepLabel(this.step().step),
  );
  protected readonly status = computed(() => t(`updates.run.step.${this.step().status}`));
  protected readonly icon = computed(() => STEP_ICONS[this.step().status]);
  protected readonly elapsed = computed(() => {
    const { status, startedAtMs } = this.step();
    const nowMs = this.nowMs();
    return status === "in_progress" &&
      startedAtMs !== undefined &&
      nowMs !== undefined &&
      nowMs >= startedAtMs
      ? ` · ${formatUpdateRunDuration(nowMs - startedAtMs)}`
      : "";
  });
}
