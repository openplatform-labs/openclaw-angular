import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { isSessionRunStateActive } from "@ui/lib/session-run-state.ts";
import type { SubagentsPanelRow } from "@ui/pages/chat/subagents-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import type { SubagentsPresentation } from "./chat-subagents-presentation";
import { subagentCalls, SubagentElapsed } from "./subagent-elapsed";

/** A subagent in the plain list of a narrow column. */
@Component({
  selector: "div[appSubagentListItem]",
  imports: [IconDirective, SubagentElapsed, TextOverflowDirective, TranslatePipe],
  template: `
    <div class="chat-subagents__item-heading">
      <button
        class="chat-subagents__open"
        type="button"
        [attr.title]="title()"
        (click)="open.emit()"
      >
        {{ title() }}
      </button>
      @if (active() && row().session.activeRunIds?.length === 1) {
        <button
          class="chat-subagents__stop"
          type="button"
          [attr.aria-label]="stopLabel()"
          [attr.title]="stopTitle()"
          [disabled]="stop().stopping() || !row().canStop"
          (click)="stop().stop()"
        >
          <svg [appIcon]="icon"></svg>
        </button>
      }
    </div>
    <div class="chat-subagents__metadata">
      <span class="chat-subagents__work">
        @if (calls(); as calls) {
          <span class="chat-subagents__calls">{{ calls }}</span>
        }
        @if (calls() && activity()) {
          <span aria-hidden="true">·</span>
        }
        @if (activity(); as activity) {
          <span appTextOverflow class="chat-subagents__activity" [attr.title]="activity">{{
            activity
          }}</span>
        }
      </span>
      <span
        class="chat-subagents__elapsed"
        [attr.title]="
          (active() ? 'chat.subagentsPanel.elapsed' : 'chat.subagentsPanel.duration') | t
        "
        ><app-subagent-elapsed [session]="row().session"
      /></span>
    </div>
  `,
  host: {
    class: "chat-subagents__item",
    role: "listitem",
    "[attr.data-session-key]": "row().session.key",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentListItem {
  readonly row = input.required<SubagentsPanelRow>({ alias: "appSubagentListItem" });
  readonly createStop = input.required<SubagentsPresentation["createStop"]>();
  readonly open = output();

  protected readonly icon = iconData.square;
  protected readonly stop = computed(() => this.createStop()(this.row));
  protected readonly title = computed(() =>
    resolveSessionDisplayName(this.row().session.key, this.row().session),
  );
  protected readonly active = computed(() => isSessionRunStateActive(this.row().session));
  protected readonly calls = computed(() => subagentCalls(this.row()));
  protected readonly activity = computed(() => {
    const row = this.row();
    return row.session.status === "queued"
      ? t("common.queued")
      : this.active()
        ? row.activity || row.toolDisplayName
        : undefined;
  });
  protected readonly stopLabel = computed(() =>
    this.stop().stopping()
      ? t("chat.subagentsPanel.stopping")
      : t("chat.subagentsPanel.stop", { name: this.title() }),
  );
  protected readonly stopTitle = computed(() => {
    const { stopAccess } = this.row();
    return stopAccess.allowed ? this.stopLabel() : stopAccess.reason;
  });
}
