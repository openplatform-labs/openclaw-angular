import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import type { SessionsListResult } from "@ui/api/types.ts";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import type { CommandLaneDiagnostics } from "@ui/lib/gateway-diagnostics.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { RelativeTime } from "../../../shared/ui/relative-time";
import { CommandLaneRows } from "../view/command-lane-rows";

registerEnglishCatalog(registerDebugEnglish);

const EVENTS = 8;

/** The queues of commands, without the column of their groups. */
@Component({
  selector: "app-debug-overlay-lanes",
  imports: [CommandLaneRows, TranslatePipe],
  template: `
    <div class="debug-overlay__table-wrap" tabindex="0" role="group" [attr.aria-label]="heading()">
      <table class="data-table command-lanes-table command-lanes-table--compact">
        <thead>
          <tr>
            @for (column of columns; track column) {
              <th scope="col">{{ "debug.lanes." + column | t }}</th>
            }
          </tr>
        </thead>
        <tbody
          appCommandLaneRows
          compact
          [lanes]="value().lanes"
          [dynamic]="value().dynamic"
        ></tbody>
      </table>
    </div>
  `,
  // The rows are those of the page, with the same class names.
  styleUrls: ["../view/debug-lanes.css", "./debug-overlay-lanes.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayLanes {
  readonly value = input.required<CommandLaneDiagnostics>();
  readonly heading = input.required<string>();
  protected readonly columns = ["lane", "active", "queued", "blocked"] as const;
}

const LIST_STYLES = `
  :host {
    display: block;
    color: var(--muted);
    font-size: 11px;
  }

  ul {
    display: grid;
    gap: 5px;
    margin: 8px 0 0;
    padding: 0;
    color: var(--text);
    list-style: none;
  }

  li {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mono {
    font-family: var(--mono);
  }
`;

/** The sessions with a run under way. */
@Component({
  selector: "app-debug-overlay-runs",
  imports: [TranslatePipe],
  template: `
    <div class="debug-overlay__count">
      {{ "debug.overlay.activeRunsCount" | t: { count: "" + total() } }}
    </div>
    @if (value().hasMore) {
      <div class="debug-overlay__count">
        {{
          "activityFeed.showing" | t: { shown: "" + value().sessions.length, total: "" + total() }
        }}
      </div>
    }
    @if (runs().length) {
      <ul class="debug-overlay__list">
        @for (run of runs(); track run.key) {
          <li class="mono" [attr.title]="run.id">{{ run.label }}</li>
        }
      </ul>
    } @else {
      <div class="debug-overlay__empty">{{ "debug.overlay.noActiveRuns" | t }}</div>
    }
  `,
  styles: LIST_STYLES,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayRuns {
  readonly value = input.required<SessionsListResult>();
  protected readonly total = computed(
    () => this.value().totalCount ?? this.value().sessions.length,
  );
  protected readonly runs = computed(() =>
    this.value().sessions.map(({ key, sessionId }) => {
      const id = sessionId ?? key;
      return { key, id, label: truncateUtf16Safe(id, 32) };
    }),
  );
}

/** The latest events of the gateway. It listens to the log only while it is there. */
@Component({
  selector: "app-debug-overlay-events",
  imports: [RelativeTime, TranslatePipe],
  template: `
    @if (events().length) {
      <ul class="debug-overlay__list debug-overlay__events">
        @for (entry of events(); track entry) {
          <li>
            <span class="mono">{{ entry.event }}</span>
            <app-relative-time [timestampMs]="entry.ts" />
          </li>
        }
      </ul>
    } @else {
      <div class="debug-overlay__empty">{{ "debug.noEvents" | t }}</div>
    }
  `,
  styles: `
    ${LIST_STYLES}

    li {
      display: flex;
      gap: 12px;
      justify-content: space-between;
    }

    .mono {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    app-relative-time {
      flex: none;
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayEvents {
  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  protected readonly events = storeSignal(
    { subscribe: (listener) => this.gateway.subscribeEventLog(listener) },
    () => this.gateway.eventLog.slice(0, EVENTS),
  );
}
