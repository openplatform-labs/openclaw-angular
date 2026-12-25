import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
  viewChildren,
} from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { activityRowIdentity } from "@ui/pages/activity/session-activity.ts";
import { ActivitySessionRow } from "../row/activity-session-row";
import { createKeyedListMotion } from "./keyed-list-motion";

/** The rows under one heading, which move to their new places while nobody reads. */
@Component({
  selector: "app-activity-day-sessions",
  imports: [ActivitySessionRow],
  template: `
    <div #shell class="activity-feed__sessions">
      <div #content>
        @for (row of sessions(); track identity(row)) {
          <app-activity-session-row
            [row]="row"
            [summaryRetry]="summaryRetry()"
            [viewing]="viewingKeys().has(row.key)"
          />
        }
      </div>
    </div>
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityDaySessions {
  readonly sessions = input.required<readonly GatewaySessionRow[]>();
  /** The filters that the rows belong to. */
  readonly scope = input.required<string>();
  /** The sessions that the person of the profile has open. */
  readonly viewingKeys = input.required<ReadonlySet<string>>();
  /** Nothing moves under the eyes of the reader. */
  readonly reading = input(false);
  readonly ready = input(true);
  readonly summaryRetry = input<(row: GatewaySessionRow) => void>();

  private readonly shell = viewChild.required<ElementRef<HTMLElement>>("shell");
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly rows = viewChildren(ActivitySessionRow);
  protected readonly identity = activityRowIdentity;

  private readonly elements = computed(() =>
    this.rows().map((row) => ({ id: row.identity(), element: row.element })),
  );

  constructor() {
    createKeyedListMotion({
      ids: () => this.sessions().map(activityRowIdentity),
      rows: this.elements,
      shell: () => this.shell().nativeElement,
      content: () => this.content().nativeElement,
      scope: this.scope,
      // The browser cannot keep the place of a reader while rows and heights are animated.
      active: () => !this.reading(),
      ready: this.ready,
    });
  }
}
