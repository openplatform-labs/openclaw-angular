import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  type DetailsSubagent,
  type DetailsSubagents,
  detailsSubagentCollection,
  isDetailsSubagentWorking,
  projectDetailsSubagents,
} from "@ui/pages/chat/chat-details-snapshot.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import { ElapsedTime } from "../../../shared/ui/elapsed-time";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import { SubagentAvatarBadge } from "../../tools/cards/subagent-badge";
import { useDetailsSubagentsStyles } from "./subagent-styles";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

const STATUS_KEYS = {
  queued: "common.queued",
  waiting: "chat.waitingOnSubagents",
  done: "activity.status.done",
  failed: "common.failed",
  stopped: "chat.sessionDetails.stopped",
} as const;

const statusText = (status: DetailsSubagent["status"], workingLabel: string) =>
  status === "running" ? workingLabel : t(STATUS_KEYS[status]);

@Component({
  selector: "button[appChatDetailsSubagentRow]",
  imports: [ElapsedTime, IconDirective, ScrollStateDirective, SubagentAvatarBadge],
  template: `
    <app-subagent-avatar-badge class="chat-details-subagents__avatar" [sessionKey]="row().key">
      @if (working()) {
        <span class="chat-details-subagents__badge">
          <span class="chat-details-subagents__spinner"></span>
        </span>
      } @else if (row().status === "done") {
        <span class="chat-details-subagents__badge">
          <svg class="chat-details-subagents__check" [appIcon]="icons.check"></svg>
        </span>
      }
    </app-subagent-avatar-badge>
    <span
      class="chat-details-subagents__name"
      [class.text-shimmer]="working()"
      appScrollState="horizontal"
      >{{ row().label }}</span
    >
    <span
      class="chat-details-subagents__status"
      [class.sr-only]="row().status === 'done' || row().status === 'running'"
      >{{ status() }}</span
    >
    <span class="chat-subagent-activity__elapsed-compact" aria-hidden="true">
      @if (row().status !== "queued" && row().session?.startedAt; as startedAt) {
        <app-elapsed-time [startMs]="startedAt" [endMs]="row().session?.endedAt ?? null" />
      }
    </span>
    @if (mobile()) {
      <svg class="chat-details-subagents__chevron" [appIcon]="icons.chevronRight"></svg>
    }
  `,
  host: {
    type: "button",
    class: "chat-details-subagents__row",
    "[class.chat-details-subagents__row--finished]": "finished()",
    "[attr.data-subagent-session-key]": "row().key",
    "[attr.aria-label]": "row().label + ' ' + status()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SubagentRow {
  readonly row = input.required<DetailsSubagent>();
  readonly mobile = input.required<boolean>();
  readonly workingLabel = input.required<string>();

  protected readonly icons = iconData;
  protected readonly working = computed(() => isDetailsSubagentWorking(this.row()));
  protected readonly status = computed(() => statusText(this.row().status, this.workingLabel()));
  protected readonly finished = computed(() =>
    ["done", "failed", "stopped"].includes(this.row().status),
  );
}

/**
 * The subagents of a session in its details: a row for each, or one row with all of them when they
 * are many, or only how many work while the section is closed.
 */
@Component({
  selector: "app-chat-details-subagents",
  imports: [IconDirective, SessionRunSpinner, SubagentAvatarBadge, SubagentRow, TranslatePipe],
  template: `
    @let view = presentation();
    @if (view.total > 0) {
      @if (collapsed()) {
        @if (workingCount() > 0) {
          <span class="chat-details-subagents__collapsed" role="img" [attr.aria-label]="running()">
            <span class="session-run-spinner" aria-hidden="true"></span>
            <span class="chat-details-subagents__count"
              >{{ workingCount() }} {{ workingLabel() }}</span
            >
          </span>
        }
      } @else {
        <div class="chat-details-subagents" [class.chat-details-subagents--mobile]="mobile()">
          @if (view.total > (mobile() ? 3 : 5)) {
            <button
              type="button"
              class="chat-details-subagents__row chat-details-subagents__summary"
              [attr.aria-label]="summary()"
              (click)="openSubagents.emit()"
            >
              <span class="chat-details-subagents__stack" aria-hidden="true">
                @for (row of view.rows; track row.key) {
                  <app-subagent-avatar-badge
                    class="chat-details-subagents__avatar"
                    [sessionKey]="row.key"
                  />
                }
              </span>
              <span class="chat-details-subagents__counts">
                @for (entry of view.counts; track entry.status) {
                  <span
                    class="chat-details-subagents__count"
                    [class.text-shimmer]="entry.status === 'running'"
                    [attr.data-status]="entry.status"
                    ><span>{{ entry.count }}</span
                    >&ngsp;<span class="chat-details-subagents__count-label">{{
                      countLabel(entry.status)
                    }}</span></span
                  >
                }
              </span>
              @if (mobile()) {
                <svg class="chat-details-subagents__chevron" [appIcon]="icons.chevronRight"></svg>
              }
            </button>
          } @else {
            <div
              class="chat-details-subagents__list"
              role="list"
              [attr.aria-label]="'chat.sessionDetails.subagents' | t"
            >
              @for (row of view.rows; track row.key) {
                <div role="listitem">
                  <button
                    appChatDetailsSubagentRow
                    [row]="row"
                    [mobile]="mobile()"
                    [workingLabel]="workingLabel()"
                    (click)="openSubagent.emit(row.key)"
                  ></button>
                </div>
              }
            </div>
          }
        </div>
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsSubagents {
  readonly rows = input.required<readonly DetailsSubagent[]>();
  /** What the last visit showed, in place of `rows`. */
  readonly saved = input<DetailsSubagents | undefined>(undefined, { alias: "presentation" });
  readonly mobile = input.required({ transform: flag });
  readonly collapsed = input(false, { transform: flag });
  readonly workingLabel = input.required<string>();
  readonly openSubagent = output<string>();
  readonly openSubagents = output();

  protected readonly icons = iconData;
  protected readonly presentation = computed(() => {
    const saved = this.saved();
    const view = saved
      ? detailsSubagentCollection(saved)
      : projectDetailsSubagents(this.rows(), this.mobile());
    return { ...view, counts: view.counts.slice(0, 2) };
  });
  protected readonly workingCount = computed(() =>
    this.presentation().counts.reduce(
      (sum, entry) => sum + (isDetailsSubagentWorking(entry) ? entry.count : 0),
      0,
    ),
  );
  protected readonly running = computed(() =>
    this.workingCount() === 1
      ? t("chat.subagentsRunningOne")
      : t("chat.subagentsRunning", { count: String(this.workingCount()) }),
  );
  protected readonly summary = computed(() => {
    const counts = this.presentation().counts.map(
      (entry) => `${entry.count} ${this.countLabel(entry.status)}`,
    );
    return `${t("chat.sessionDetails.allSubagents")}. ${counts.join(", ")}`;
  });

  constructor() {
    useDetailsSubagentsStyles();
  }

  protected countLabel(status: DetailsSubagent["status"]): string {
    return statusText(status, this.workingLabel());
  }
}
