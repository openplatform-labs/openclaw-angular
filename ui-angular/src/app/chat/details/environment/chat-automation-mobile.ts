import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import type { SessionAutomationInventory } from "./session-automation-inventory";
import {
  AutomationIcon,
  automationState,
  SessionAutomationActions,
  SessionAutomationError,
} from "./session-automation-parts";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerCronEnglish);

/** All automations of a session: a page of the details on a phone. */
@Component({
  selector: "app-session-automation-mobile-list",
  imports: [
    AutomationIcon,
    IconDirective,
    PanelEmptyState,
    SessionAutomationActions,
    SessionAutomationError,
    TranslatePipe,
  ],
  template: `
    @let list = inventory();
    @let read = list.read();
    <div class="session-automation-mobile" [attr.aria-busy]="read.pending">
      @if (!list.connected()) {
        <p role="status" class="session-automation-mobile__note">
          {{ "chat.sessionDetails.automationOffline" | t }}
        </p>
      }
      @if (read.error) {
        <div
          class="session-automation-mobile__message"
          [class.session-automation-mobile__empty]="list.jobs().length === 0"
          role="alert"
        >
          <span>
            {{
              (list.loaded()
                ? "chat.sessionDetails.automationUpdateError"
                : "chat.sessionDetails.automationError"
              ) | t
            }}
          </span>
          <button
            type="button"
            [disabled]="read.pending || !list.connected()"
            (click)="list.refresh()"
          >
            {{ "common.retry" | t }}
          </button>
        </div>
      } @else if (read.pending && !list.loaded()) {
        <p role="status" class="session-automation-mobile__empty">
          {{ "chat.sessionDetails.automationLoading" | t }}
        </p>
      }
      @if (!list.available()) {
        <p role="status" class="session-automation-mobile__empty">
          {{ "chat.sessionDetails.automationUnavailable" | t }}
        </p>
      }
      @if (list.loaded() && !list.error() && !read.pending && list.total() === 0) {
        <app-panel-empty-state
          presentation="mobile"
          [icon]="icons.clock"
          [heading]="'chat.sessionDetails.automationEmpty' | t"
          [description]="'chat.sessionAutomation.emptyHint' | t"
        />
      }
      <div class="session-automation-mobile__actions" [appSessionAutomationActions]="list"></div>
      <app-session-automation-error [inventory]="list" />
      <div class="session-automation-mobile__group">
        @for (job of rows(); track job.id) {
          <a
            class="session-automation-mobile__list-row"
            [attr.href]="job.href"
            (click)="open($event, job.id)"
          >
            <span appAutomationIcon [attention]="job.attention" [paused]="job.paused"></span>
            <span class="session-automation-mobile__list-copy">
              <strong>{{ job.name }}</strong>
              <small>{{ job.state }}</small>
            </span>
            <svg [appIcon]="icons.chevronRight"></svg>
          </a>
        }
      </div>
      @if (list.hasMore()) {
        <button
          type="button"
          class="session-automation-mobile__more"
          [disabled]="read.pending || list.error() || !list.connected()"
          (click)="list.loadMore()"
        >
          {{ "chat.sessionDetails.automationMore" | t }}
        </button>
      }
    </div>
  `,
  styleUrl: "./styles/automation-mobile.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAutomationMobileList {
  readonly inventory = input.required<SessionAutomationInventory>();
  readonly basePath = input.required<string>();
  /** The id of the automation. */
  readonly openAutomation = output<string>();

  protected readonly icons = iconData;
  protected readonly rows = computed(() => {
    const connected = this.inventory().connected();
    const path = pathForRoute("cron", this.basePath());
    return this.inventory()
      .jobs()
      .map((job) => ({
        id: job.id,
        name: job.name || job.id,
        href: `${path}?${new URLSearchParams({ job: job.id })}`,
        attention: Boolean(job.autoDisabled),
        paused: !job.enabled,
        state: automationState(job, connected),
      }));
  });

  protected open(event: MouseEvent, jobId: string): void {
    handleNavigationClick(event, () => this.openAutomation.emit(jobId));
  }
}
