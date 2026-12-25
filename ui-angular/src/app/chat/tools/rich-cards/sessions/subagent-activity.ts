import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.js";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { DetailsSubagent } from "@ui/pages/chat/chat-details-snapshot.ts";
import type { ChatSubagentActivity as ChatSubagentActivityRow } from "@ui/pages/chat/chat-subagent-wait.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { ElapsedTime } from "../../../../shared/ui/elapsed-time";
import { iconFor } from "../../../../shared/ui/icons";
import { TextOverflowDirective } from "../../../../shared/ui/scroll-state";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

const STATUS_KEYS = {
  queued: "common.queued",
  running: "common.running",
  waiting: "chat.waitingOnSubagents",
  done: "common.completed",
  failed: "common.failed",
  stopped: "chat.sessionDetails.stopped",
} as const;

/** The subagents of a session with their state, what they do and their plan. */
@Component({
  selector: "app-subagent-activity",
  imports: [ElapsedTime, IconDirective, NgTemplateOutlet, TextOverflowDirective, TranslatePipe],
  template: `
    @if (shown().length > 0) {
      <div
        class="chat-subagent-activity"
        role="list"
        [attr.aria-label]="'chat.subagentsPanel.title' | t"
      >
        @for (row of shown(); track row.key) {
          <div role="listitem" [attr.data-subagent-session-key]="row.key">
            @if (row.open; as open) {
              <button
                type="button"
                class="chat-subagent-activity__row"
                [class.chat-subagent-activity__row--preview]="row.activity"
                [attr.title]="row.description"
                [attr.aria-label]="row.description"
                (click)="open(row.key)"
              >
                <ng-container [ngTemplateOutlet]="cells" />
              </button>
            } @else {
              <div
                class="chat-subagent-activity__row"
                [class.chat-subagent-activity__row--preview]="row.activity"
                [attr.title]="row.description"
              >
                <ng-container [ngTemplateOutlet]="cells" />
              </div>
            }
            <ng-template #cells>
              <span
                class="chat-details__agent-avatar"
                [attr.data-status]="row.status"
                [style.--chat-details-avatar-hue]="row.hue"
                aria-hidden="true"
                ><svg [appIcon]="bot"></svg
              ></span>
              <span class="chat-subagent-activity__name" appTextOverflow [attr.title]="row.label">{{
                row.label
              }}</span>
              <span class="chat-subagent-activity__status">{{ row.activity || row.state }}</span>
              <span class="chat-subagent-activity__elapsed-compact" aria-hidden="true">
                @if (row.startedAt; as startedAt) {
                  <app-elapsed-time [startMs]="startedAt" [endMs]="row.endedAt" />
                }
              </span>
              @if (row.progress; as progress) {
                <span class="chat-subagent-activity__steps" aria-hidden="true">
                  <meter
                    class="chat-details__meter"
                    min="0"
                    [max]="progress.total"
                    [value]="progress.completed"
                  ></meter
                  >{{ progress.completed }}/{{ progress.total }}
                </span>
              }
            </ng-template>
          </div>
        }
      </div>
    }
  `,
  styleUrl: "../styles/subagent-activity.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentActivity {
  readonly rows = input.required<readonly ChatSubagentActivityRow[]>();
  /** Facts from an earlier visit, shown until the rows are loaded. They open nothing. */
  readonly presentation = input<readonly DetailsSubagent[]>();
  /** Functions, because without them a row is not a button. */
  readonly onOpenSubagent = input<(key: string) => void>();
  readonly onOpenSession = input<(key: string) => void>();
  readonly limit = input<number>();

  protected readonly bot = iconFor("bot");
  protected readonly shown = computed(() => {
    const presentation = this.presentation();
    const rows: readonly DetailsSubagent[] = presentation ?? this.rows();
    return rows.slice(0, this.limit() ?? rows.length).map((row) => {
      const state = t(STATUS_KEYS[row.status]);
      const { progress } = row;
      const steps =
        progress &&
        t("chat.sessionDetails.planSteps", {
          completed: String(progress.completed),
          total: String(progress.total),
        });
      return {
        key: row.key,
        label: row.label,
        status: row.status,
        state,
        activity: row.activity,
        progress: progress && {
          completed: progress.completed,
          total: progress.total,
        },
        startedAt: row.status === "queued" ? undefined : row.session?.startedAt,
        endedAt: row.session?.endedAt ?? null,
        hue: fnv1aUtf16(row.key) % 360,
        description: [row.label, state, row.activity, steps].filter(Boolean).join(". "),
        open: presentation
          ? undefined
          : row.listed
            ? (this.onOpenSubagent() ?? this.onOpenSession())
            : this.onOpenSession(),
      };
    });
  });
}
