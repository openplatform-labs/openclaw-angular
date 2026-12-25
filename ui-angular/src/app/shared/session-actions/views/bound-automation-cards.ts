import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { CronCompactJob } from "@ui/api/types.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { automationCardSchedule } from "@ui/lib/cron/session-automation-schedule.ts";
import { i18nRevision, registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import {
  AutomationCard,
  AutomationCardClock,
  AutomationCardCopy,
} from "../../cards/automation-card";

registerEnglishCatalog(registerSessionOrganizationEnglish);

/** The automations that stop with a session, for the question before it is archived or deleted. */
@Component({
  selector: "app-bound-automation-cards",
  imports: [AutomationCard, AutomationCardClock, AutomationCardCopy, TranslatePipe],
  template: `
    <app-automation-card>
      <ul role="list">
        @for (row of rows(); track row.id) {
          <li>
            <app-automation-card-clock tile />
            <div appAutomationCardCopy [heading]="row.name" [detail]="row.schedule"></div>
          </li>
        }
      </ul>
      @if (more(); as count) {
        <p>{{ "sessionsView.automationPauseMore" | t: { count: "" + count } }}</p>
      }
    </app-automation-card>
  `,
  styles: `
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
      grid-template-columns: 32px minmax(0, 1fr);
      column-gap: 4px;
      align-items: center;
      min-height: 56px;
    }

    li + li,
    p {
      border-block-start: 1px solid var(--cds-border-subtle);
    }

    p {
      margin: 0;
      padding: 8px 6px;
      color: var(--cds-text-secondary);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoundAutomationCards {
  readonly jobs = input.required<readonly CronCompactJob[]>();
  /** How many there are, also those that are not in `jobs`. */
  readonly total = input.required<number>();

  protected readonly more = computed(() => Math.max(0, this.total() - this.jobs().length));
  protected readonly rows = computed(() => {
    i18nRevision();
    return this.jobs().map((job) => ({
      id: job.id,
      name: job.displayName ?? job.name,
      schedule: job.schedule ? automationCardSchedule(job.schedule) : undefined,
    }));
  });
}
