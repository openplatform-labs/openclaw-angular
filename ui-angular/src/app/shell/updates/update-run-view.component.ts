import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import circleDash from "@carbon/icons/es/circle-dash/16.js";
import close from "@carbon/icons/es/close/16.js";
import warning from "@carbon/icons/es/warning/16.js";
import type { UpdateRunServingIdentity } from "@openclaw-src/infra/update-run-history-projection.ts";
import type { UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import { formatUpdateRunDuration, projectUpdateRun } from "@ui/app/update-run-projection.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../core/adapters/visible-clock";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { createStreamAutoFollow } from "./stream-auto-follow";
import { formatUpdateRunStepLabel, UpdateRunStepRow } from "./update-run-step.component";

function describeSilentStep(startedAtMs: number | undefined, nowMs: number): string {
  return startedAtMs !== undefined && nowMs >= startedAtMs
    ? t("updates.run.runningNoOutputFor", { time: formatUpdateRunDuration(nowMs - startedAtMs) })
    : t("updates.run.runningNoOutput");
}

/**
 * The report of one update: its phases and steps while it runs, then its outcome. Port of
 * ui/src/components/update-run-view.tsx.
 */
@Component({
  selector: "openclaw-update-run-view",
  imports: [IconDirective, NgTemplateOutlet, TranslatePipe, UpdateRunStepRow],
  template: `
    @if (view(); as view) {
      <section
        class="update-run-view"
        [attr.data-run-id]="run()?.runId"
        [attr.data-run-status]="run()?.status"
        [attr.aria-label]="'updates.run.title' | t"
      >
        <header class="update-run-view__heading">
          <h3 role="status" aria-live="polite">
            @if (view.terminal) {
              <ng-container
                [ngTemplateOutlet]="headline"
                [ngTemplateOutletContext]="{ $implicit: view.headline }"
              />
            } @else {
              <span>{{
                restartScheduled() ? ("updates.run.restartScheduled" | t) : view.headline
              }}</span>
            }
          </h3>
          @if (view.compactLabel) {
            <span class="update-run-view__progress">{{ view.compactLabel }}</span>
          }
        </header>
        @if (!connected() && !view.terminal) {
          <p class="update-run-view__connection">{{ "updates.run.reconnecting" | t }}</p>
        }
        @if (view.phases.length) {
          <ol class="update-run-view__phases" [attr.aria-label]="'updates.run.phases' | t">
            @for (phase of view.phases; track $index) {
              <li
                [appUpdateRunStep]="phase"
                [label]="
                  phase.step === 'restarting' && restartScheduled()
                    ? ('updates.run.waitingToRestart' | t)
                    : phase.label
                "
                [nowMs]="nowMs()"
              ></li>
            }
          </ol>
        }
        @if (view.steps.length) {
          <details #stepList class="update-run-view__step-list" (toggle)="showSteps()">
            <summary>{{ "updates.run.steps" | t }}</summary>
            <ol
              #steps
              class="update-run-view__step-scroll"
              tabindex="0"
              [attr.aria-label]="'updates.run.steps' | t"
              (scroll)="stepsFollow.handleScroll()"
            >
              @for (step of view.steps; track $index) {
                <li [appUpdateRunStep]="step" [nowMs]="nowMs()"></li>
              }
            </ol>
          </details>
        }
        <details
          #diagnostics
          class="update-run-view__diagnostics"
          [open]="!view.terminal"
          (toggle)="showDiagnostics()"
        >
          <summary>
            {{ "updates.run.details" | t }}
            @if (view.detailStep; as step) {
              <span [title]="step">{{ stepLabel(step) }}</span>
            }
          </summary>
          <pre
            #details
            class="update-run-view__details"
            tabindex="0"
            [attr.aria-label]="'updates.run.details' | t"
            (scroll)="detailsFollow.handleScroll()"
            >{{ output() }}</pre>
        </details>
        @if (view.oracles.length) {
          @if (view.historicalVerificationLabel; as label) {
            <strong>{{ label }}</strong>
          }
          <ul
            class="update-run-view__oracles"
            [attr.aria-label]="view.historicalVerificationLabel ?? ('updates.run.verification' | t)"
          >
            @for (oracle of view.oracles; track oracle.name) {
              <li
                class="update-run-view__oracle"
                [attr.data-oracle]="oracle.name"
                [attr.data-state]="oracle.state"
              >
                <svg [appIcon]="oracleIcons[oracle.state]"></svg>
                <span>{{ "updates.run.oracle." + oracle.name | t }}</span>
                <small>{{ "updates.run.oracleState." + oracle.state | t }}</small>
              </li>
            }
          </ul>
        }
        @if (view.terminal) {
          <section
            class="update-run-view__report"
            [class.update-run-view__report--rollback]="view.report.startupRollback"
            [attr.aria-label]="'updates.run.report' | t"
          >
            <h4>
              <ng-container
                [ngTemplateOutlet]="headline"
                [ngTemplateOutletContext]="{ $implicit: view.report.headline }"
              />
            </h4>
            <div class="update-run-view__report-body" tabindex="0">
              @for (line of view.report.lines; track $index) {
                <p>{{ line }}</p>
              }
              @for (advisory of view.report.advisories; track $index) {
                <aside class="update-run-view__advisory" [attr.aria-label]="advisory.title">
                  <h4>
                    <span class="update-run-view__headline-mark" aria-hidden="true">⚠️</span
                    >{{ advisory.title }}
                  </h4>
                  <p>{{ advisory.message }}</p>
                </aside>
              }
            </div>
          </section>
        }
      </section>
    }
    <!-- A report starts with a sign, such as a check mark, and a space. -->
    <ng-template #headline let-text>
      @let end = text.indexOf(" ");
      <span class="update-run-view__headline-mark">{{ text.slice(0, end) }}</span>{{
        text.slice(end)
      }}
    </ng-template>
  `,
  styleUrl: "./update-run-view.component.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateRunView {
  readonly run = input.required<UpdateRunRecord | null>();
  readonly connected = input.required<boolean>();
  /** The gateway still serves this page and restarts later. */
  readonly restartScheduled = input(false);
  /** The run is reported as it happens. A run that was read before a reconnect is not. */
  readonly live = input(false);
  /** What the gateway runs now, for a run of the past. */
  readonly serving = input<UpdateRunServingIdentity>();

  protected readonly oracleIcons = {
    pass: checkmark,
    warn: warning,
    fail: close,
    pending: circleDash,
  };
  protected readonly stepLabel = formatUpdateRunStepLabel;
  protected readonly view = computed(() => {
    const run = this.run();
    return run ? projectUpdateRun(run, this.connected(), this.serving()) : null;
  });

  private readonly followed = computed(() => this.connected() && this.live());
  private readonly running = computed(() => this.run()?.status === "running");
  private readonly clock = createVisibleTime(1_000, {
    active: () => this.followed() && this.running(),
  });
  protected readonly nowMs = computed(() => (this.followed() ? this.clock() : undefined));
  protected readonly output = computed(() => {
    const view = this.view();
    const nowMs = this.nowMs();
    if (view?.details) {
      return view.details;
    }
    if (view?.detailStep === "updater-runtime-retention") {
      return t("updates.run.prepareUpdaterDetails");
    }
    return view?.detailRunning && nowMs !== undefined
      ? describeSilentStep(view.detailRunning.startedAtMs, nowMs)
      : t("updates.run.noDetails");
  });

  private readonly stepList = viewChild<ElementRef<HTMLDetailsElement>>("stepList");
  private readonly steps = viewChild<ElementRef<HTMLElement>>("steps");
  private readonly diagnostics = viewChild<ElementRef<HTMLDetailsElement>>("diagnostics");
  private readonly details = viewChild<ElementRef<HTMLElement>>("details");
  protected readonly stepsFollow = createStreamAutoFollow({
    container: () => this.steps()?.nativeElement,
    content: this.run,
    identity: () => this.run()?.runId,
    enabled: () => this.stepList()?.nativeElement.open === true,
  });
  protected readonly detailsFollow = createStreamAutoFollow({
    container: () => this.details()?.nativeElement,
    content: this.run,
    identity: () => this.run()?.runId,
    enabled: this.running,
  });

  protected showSteps(): void {
    if (this.stepList()?.nativeElement.open) {
      this.stepsFollow.schedule(true);
    }
  }

  /** A finished run is read from the start, a running one is followed. */
  protected showDiagnostics(): void {
    const details = this.details()?.nativeElement;
    if (!details || !this.diagnostics()?.nativeElement.open) {
      return;
    }
    if (this.view()?.terminal) {
      details.scrollTop = 0;
    } else {
      this.detailsFollow.schedule(true);
    }
  }
}
