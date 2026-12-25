import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import type { ProgressCard, ProgressCardStep, SessionRunStatus } from "@openclaw/gateway-protocol";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import {
  progressCardPresentation,
  STATUS_LABEL_KEYS,
  TERMINAL_RUN_OUTCOMES,
  type PresentedProgressStepStatus,
} from "@ui/components/session-progress-card.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionProgressCardRuntime } from "@ui/lib/session-progress-runtime.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { IconDirective } from "../../carbon/icon.directive";
import { iconFor, type IconName } from "../../ui/icons";
import { SessionRunSpinner } from "../session-run-spinner";

export type ProgressCardView = ReturnType<typeof progressCardPresentation>;

export type ProgressCardState = {
  card: ProgressCard;
  sessionStatus?: SessionRunStatus;
  startedAt?: number;
  endedAt?: number;
  hasActiveRun?: boolean;
  runtime?: SessionProgressCardRuntime;
};

export function presentProgressCard(state: ProgressCardState): ProgressCardView {
  i18nRevision();
  return progressCardPresentation(
    state.card,
    state.sessionStatus,
    state.startedAt,
    state.endedAt,
    state.hasActiveRun ?? true,
    state.runtime,
  );
}

/** When the card changed last, and how far it is. */
@Component({
  selector: "span[appCardActivity]",
  template: `{{ composer() ? count() : ""
    }}<time
      [attr.datetime]="datetime()"
      [attr.aria-label]="label()"
      [attr.title]="hideTooltip() ? null : label()"
      >{{ label() }}</time
    >{{ composer() ? "" : count() }}`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardActivity {
  readonly view = input.required<ProgressCardView>({ alias: "appCardActivity" });
  readonly composer = input(false, { transform: booleanAttribute });
  readonly hideCount = input(false, { transform: booleanAttribute });
  readonly hideTooltip = input(false, { transform: booleanAttribute });
  /** False stops the clock while nobody sees the card. */
  readonly presented = input(true);

  private readonly now = createVisibleTime(30_000, { active: this.presented });
  protected readonly datetime = computed(() =>
    new Date(this.view().activityTimestamp).toISOString(),
  );
  protected readonly label = computed(() => {
    this.now();
    const { activityKey, activityTimestamp } = this.view();
    return t(activityKey, { time: formatRelativeTimestamp(activityTimestamp) });
  });
  protected readonly count = computed(() => {
    const { counts, currentPosition } = this.view();
    if (!counts || this.hideCount()) {
      return "";
    }
    return this.composer()
      ? `${t("sessionProgressCard.stepCount", {
          current: String(currentPosition),
          total: String(counts.total),
        })} · `
      : ` · ${counts.completed}/${counts.total}`;
  });
}

/**
 * Draws the state of a step into the element: `<span class="session-progress-card__step-marker"
 * [appStepMarker]="status" [outcome]="outcome" aria-hidden="true"></span>`.
 */
@Component({
  selector: "[appStepMarker]",
  imports: [IconDirective, SessionRunSpinner],
  template: `
    @if (icon(); as name) {
      <svg [appIcon]="iconFor(name)"></svg>
    } @else {
      <span class="session-run-spinner"></span>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepMarker {
  readonly status = input.required<PresentedProgressStepStatus>({ alias: "appStepMarker" });
  readonly outcome = input<ProgressCardView["terminalOutcome"]>();

  protected readonly iconFor = iconFor;
  protected readonly icon = computed((): IconName | null => {
    const status = this.status();
    if (this.outcome()) {
      return "circleX";
    }
    switch (status) {
      case "in_progress":
        return null;
      case "completed":
        return "check";
      case "pending":
        return "circleDashed";
      default:
        return "clock";
    }
  });
}

/** `<ol appProgressSteps [steps]="card.steps" …>`: leave the element out without steps. */
@Component({
  selector: "ol[appProgressSteps]",
  imports: [StepMarker],
  template: `
    @for (step of presented(); track $index) {
      <li
        class="session-progress-card__step"
        [class]="'session-progress-card__step--' + step.status"
        [attr.aria-label]="step.label"
      >
        <span
          class="session-progress-card__step-marker"
          aria-hidden="true"
          [attr.data-status]="step.status"
          [attr.data-outcome]="step.outcome ? sessionStatus() : null"
          [appStepMarker]="step.status"
          [outcome]="step.outcome"
        ></span>
        <span class="session-progress-card__step-text">{{ step.text }}</span>
      </li>
    }
  `,
  host: { class: "session-progress-card__steps" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Steps {
  readonly steps = input.required<readonly ProgressCardStep[]>();
  readonly hasActiveRun = input(true);
  readonly sessionStatus = input<SessionRunStatus>();

  protected readonly presented = computed(() => this.steps().map((step) => this.present(step)));

  private present({ status, step: text }: ProgressCardStep) {
    const session = this.sessionStatus();
    const running = status === "in_progress";
    const outcome = running && session ? TERMINAL_RUN_OUTCOMES[session] : undefined;
    const presented: PresentedProgressStepStatus =
      running && !this.hasActiveRun() && !outcome ? "paused" : status;
    const label = t(
      outcome
        ? `sessionProgressCard.status.${outcome}`
        : presented === "paused"
          ? "sessionProgressCard.status.paused"
          : STATUS_LABEL_KEYS[status],
    );
    return {
      text,
      outcome,
      status: presented,
      label: t("sessionProgressCard.stepLabel", { status: label, step: text }),
    };
  }
}

const CHILD_STATES = ["running", "queued", "waiting", "failed", "stopped"] as const;

/** What the session and its helpers do now: `<span [appProgressRuntime]="runtime" …></span>`. */
@Component({
  selector: "span[appProgressRuntime]",
  template: `
    <span>{{ label() }}</span>
    @if (detail(); as detail) {
      <span class="session-progress-card__runtime-detail">{{ detail }}</span>
    }
  `,
  host: {
    class: "session-progress-card__runtime",
    role: "status",
    "[attr.data-error]": "failed()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressRuntime {
  readonly runtime = input.required<SessionProgressCardRuntime>({ alias: "appProgressRuntime" });
  readonly hasActiveRun = input<boolean>();
  readonly sessionStatus = input<SessionRunStatus>();
  readonly terminalOutcome = input<"failed" | "stopped">();

  private readonly unavailable = computed(() => {
    const { connected, known } = this.runtime();
    return connected === false || known === false;
  });
  protected readonly failed = computed(
    () =>
      !this.unavailable() &&
      (this.terminalOutcome() === "failed" || Boolean(this.runtime().children?.failed)),
  );
  protected readonly label = computed(() => {
    const { connected, known, children, waitingOn, hasActiveSubagentRun } = this.runtime();
    const outcome = this.terminalOutcome();
    if (connected === false) {
      return t("sessionProgressCard.runtime.offline");
    }
    if (known === false) {
      return t("sessionProgressCard.runtime.unknown");
    }
    const parts = CHILD_STATES.filter((state) => children?.[state]).map((state) =>
      state === "waiting" && waitingOn
        ? t("sessionProgressCard.runtime.waitingOn", { names: waitingOn })
        : t(`sessionProgressCard.runtime.${state}`, { count: String(children?.[state]) }),
    );
    if (parts.length) {
      return (outcome ? [t(`sessionProgressCard.outcome.${outcome}`), ...parts] : parts).join(
        " · ",
      );
    }
    if (hasActiveSubagentRun) {
      return t("sessionProgressCard.runtime.delegated");
    }
    if (outcome) {
      return t(`sessionProgressCard.outcome.${outcome}`);
    }
    if (this.sessionStatus() === "queued") {
      return t("sessionProgressCard.runtime.queuedSelf");
    }
    return t(
      this.hasActiveRun() && this.sessionStatus() !== "done"
        ? "sessionProgressCard.runtime.working"
        : "sessionProgressCard.runtime.idle",
    );
  });
  protected readonly detail = computed(() => {
    if (this.unavailable()) {
      return "";
    }
    const { lastRunError, children, childError } = this.runtime();
    const error =
      this.terminalOutcome() === "failed"
        ? lastRunError
        : children?.failed
          ? childError
          : undefined;
    return truncateUtf16Safe(formatUiExternalText(error), 240);
  });
}
