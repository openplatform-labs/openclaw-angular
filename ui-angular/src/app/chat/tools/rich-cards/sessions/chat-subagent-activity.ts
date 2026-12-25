import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { DetailsSubagent } from "@ui/pages/chat/chat-details-snapshot.ts";
import type { ChatSubagentActivity as ChatSubagentActivityRow } from "@ui/pages/chat/chat-subagent-wait.ts";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../cards/chat-import-boundary";
import { SubagentActivity } from "./subagent-activity";

const live = lazyComponent(() =>
  import("./subagent-activity-live").then((module) => module.ChatSubagentActivityLive),
);

/** The subagents of a session. The code that follows them loads when the list appears. */
@Component({
  selector: "app-chat-subagent-activity",
  imports: [ChatImportBoundary, SubagentActivity],
  template: `
    <app-chat-import-boundary inline [source]="live" [inputs]="inputs()" [fallback]="waiting" />
    <ng-template #waiting>
      <app-subagent-activity
        [rows]="rows()"
        [presentation]="presentation() ?? rows()"
        [limit]="limit()"
      />
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSubagentActivity {
  readonly rows = input.required<readonly ChatSubagentActivityRow[]>();
  readonly presentation = input<readonly DetailsSubagent[]>();
  readonly onOpenSubagent = input<(key: string) => void>();
  readonly onOpenSession = input<(key: string) => void>();
  readonly limit = input<number>();

  protected readonly live = live;
  protected readonly inputs = computed(() => ({
    rows: this.rows(),
    presentation: this.presentation(),
    onOpenSubagent: this.onOpenSubagent(),
    onOpenSession: this.onOpenSession(),
    limit: this.limit(),
  }));
}
