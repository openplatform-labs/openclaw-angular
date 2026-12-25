import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { CronCompactJob } from "@ui/api/types.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { createSessionAutomationSchedule } from "@ui/lib/cron/session-automation-schedule-loader.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { useSummaryAutomationsStyles } from "./environment-styles";
import type {
  AutomationBatchAction,
  SessionAutomationInventory,
} from "./session-automation-inventory";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

const formatSchedule = createSessionAutomationSchedule();

/** Whether an automation runs now, needs attention or is paused, and otherwise when it runs. */
export function automationState(job: CronCompactJob, connected: boolean): string {
  if (job.autoDisabled) {
    return t("chat.sessionDetails.automationAttention");
  }
  if (!job.enabled) {
    return t("chat.sessionDetails.automationPaused");
  }
  if (connected && job.runningAtMs !== undefined) {
    return t("common.running");
  }
  return job.schedule ? formatSchedule(job.schedule) : "";
}

/** Pauses or resumes all automations of the session that the reader may change. */
@Component({
  selector: "[appSessionAutomationActions]",
  template: `
    @for (action of actions(); track action.id) {
      <button
        type="button"
        class="chat-summary__automation-pause-all"
        [attr.aria-label]="action.label"
        [disabled]="inventory().pendingAction() !== undefined || inventory().loading()"
        (click)="change(action.id, $event)"
      >
        {{ action.text }}
      </button>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAutomationActions {
  readonly inventory = input.required<SessionAutomationInventory>({
    alias: "appSessionAutomationActions",
  });

  protected readonly actions = computed(() => {
    const inventory = this.inventory();
    const pending = inventory.pendingAction();
    return (["resume", "pause"] as const)
      .filter((action) => pending === action || inventory.canChange(action))
      .map((id) =>
        id === "resume"
          ? {
              id,
              label: t("chat.sessionAutomation.resumeLabel"),
              text: t(
                pending === id
                  ? "chat.sessionAutomation.resuming"
                  : "chat.sessionAutomation.resume",
              ),
            }
          : {
              id,
              label: t("chat.sessionAutomation.pauseAllLabel"),
              text: t(
                pending === id
                  ? "chat.sessionAutomation.pausing"
                  : "chat.sessionAutomation.pauseAll",
              ),
            },
      );
  });

  constructor() {
    useSummaryAutomationsStyles();
  }

  protected change(action: AutomationBatchAction, event: Event): void {
    // The heading around it opens and closes the section.
    event.stopPropagation();
    event.preventDefault();
    void this.inventory().changeEnabled(action);
  }
}

@Component({
  selector: "app-session-automation-error",
  imports: [TranslatePipe],
  template: `
    @if (inventory().failedAction(); as action) {
      <div class="chat-summary__automation-error" role="alert">
        {{
          (action === "resume"
            ? "chat.sessionAutomation.resumeFailed"
            : "chat.sessionAutomation.pauseFailed"
          ) | t
        }}
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAutomationError {
  readonly inventory = input.required<SessionAutomationInventory>();

  constructor() {
    useSummaryAutomationsStyles();
  }
}

/** The clock of an automation, with a mark when it is paused or needs attention. */
@Component({
  selector: "span[appAutomationIcon]",
  imports: [IconDirective],
  template: `
    <svg [appIcon]="icons.clock"></svg>
    @if (attention()) {
      <span class="chat-summary__automation-attention"></span>
    } @else if (paused()) {
      <span class="chat-summary__automation-paused"><svg [appIcon]="icons.pause"></svg></span>
    }
  `,
  host: { class: "chat-summary__automation-icon", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationIcon {
  readonly attention = input.required<boolean>();
  readonly paused = input.required<boolean>();

  protected readonly icons = iconData;
}
