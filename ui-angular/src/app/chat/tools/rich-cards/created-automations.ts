import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import type { AutomationCreationCardPlan } from "@ui/lib/chat/automation-creation-card.ts";
import { cronRunNotStartedMessage, isCronRunNotStartedNotice } from "@ui/lib/cron/run-feedback.ts";
import { automationCardSchedule } from "@ui/lib/cron/session-automation-schedule.ts";
import {
  watchCronJobDefinition,
  type CronJobObservation,
} from "@ui/lib/cron/watch-job-definition.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ToastService } from "../../../core/toasts/toast.service";
import {
  AutomationCard,
  AutomationCardClock,
  AutomationCardCopy,
} from "../../../shared/cards/automation-card";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerCronEnglish);

/** One automation as it is now, with what the person may do with it. */
@Component({
  selector: "app-chat-live-automation",
  imports: [AutomationCardCopy, IconButton, Menu, MenuTrigger, TranslatePipe],
  template: `
    @if (state().job; as job) {
      <a
        appAutomationCardCopy
        class="chat-created-automations__link"
        truncate
        [heading]="title()"
        [detail]="detail()"
        [href]="href()"
        (click)="follow($event)"
      ></a>
      <span class="chat-created-automations__action">
        <button
          appIconButton
          glyph="row"
          [size]="28"
          [icon]="more"
          [label]="'cron.actions.moreJob' | t: { name: title() }"
          [appMenuTrigger]="menu"
        ></button>
        <app-menu
          #menu
          transient
          placement="bottom-end"
          [label]="'cron.actions.moreJob' | t: { name: title() }"
          [items]="items"
          (itemSelect)="select($event.detail.id)"
          [navigate]="open"
        />
      </span>
    } @else {
      <div
        appAutomationCardCopy
        truncate
        role="status"
        [heading]="name()"
        [detail]="absence()"
      ></div>
      <span class="chat-created-automations__action">
        @if (state().readFailure === "retryable" && !state().loading) {
          <button
            appIconButton
            glyph="row"
            [size]="36"
            [icon]="refresh"
            [label]="'common.retry' | t"
            (click)="retry()"
          ></button>
        }
      </span>
    }
    @if (state().error; as error) {
      <small class="chat-created-automations__error" role="alert">{{ error }}</small>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatLiveAutomation {
  readonly jobId = input.required<string>();
  /** The name from the time of its creation. */
  readonly name = input.required<string>();

  private readonly app = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly toasts = inject(ToastService);
  private watch: ReturnType<typeof watchCronJobDefinition> | undefined;
  protected readonly state = signal<CronJobObservation>({
    loading: Boolean(this.app),
    writable: false,
  });

  protected readonly more = iconFor("moreHorizontal");
  protected readonly refresh = iconFor("refresh");
  protected readonly title = computed(() => {
    const { job } = this.state();
    return job?.displayName ?? job?.name ?? this.name();
  });
  /** What the switch shows while a change is on its way. */
  private readonly enabled = computed(() => {
    const { job, saving } = this.state();
    return saving ?? job?.enabled ?? false;
  });
  protected readonly detail = computed(() => {
    const saved = this.state().job?.schedule;
    const schedule = saved ? automationCardSchedule(saved) : "";
    if (this.enabled()) {
      return schedule;
    }
    return schedule
      ? t("chat.sessionAutomation.pausedSchedule", { schedule })
      : t("cron.detail.paused");
  });
  protected readonly absence = computed(() => {
    const { readFailure, loading } = this.state();
    return t(
      readFailure === "not-found"
        ? "chat.sessionAutomation.removed"
        : loading
          ? "chat.sessionAutomation.created"
          : "chat.sessionAutomation.unavailable",
    );
  });
  private readonly search = computed(
    () => `?${new URLSearchParams({ job: this.jobId(), tab: "settings" })}`,
  );
  protected readonly href = computed(
    () => pathForRoute("cron", this.app?.basePath ?? "") + this.search(),
  );
  protected readonly items = computed((): readonly MenuItem[] => {
    const { job, writable, runnable, running, saving } = this.state();
    if (!job) {
      return [];
    }
    const enabled = this.enabled();
    const items: MenuItem[] = [
      {
        id: "toggle",
        label: t(enabled ? "chat.sessionAutomation.pause" : "chat.sessionAutomation.resume"),
        icon: iconFor(enabled ? "pause" : "play"),
        disabled: !writable || (!enabled && !runnable) || saving !== undefined,
      },
    ];
    // A copy of a script has no payload of its own to run once it is paused.
    if (job.enabled || job.payloadSource?.kind !== "scriptCopy") {
      items.push({
        id: "run",
        label: t("cron.actions.runNow"),
        icon: iconFor("zap"),
        disabled: !runnable || running,
      });
    }
    items.push({
      id: "open",
      label: t("chat.sessionAutomation.open"),
      icon: iconFor("arrowUpRight"),
      href: this.href(),
    });
    return items;
  });

  constructor() {
    effect((onCleanup) => {
      const jobId = this.jobId();
      const { app } = this;
      if (!app) {
        return;
      }
      const watch = untracked(() =>
        watchCronJobDefinition(app.gateway, jobId, (state) => this.state.set(state), {
          reuseForChat: true,
        }),
      );
      this.watch = watch;
      onCleanup(() => {
        watch.dispose();
        this.watch = undefined;
      });
    });
  }

  protected follow(event: MouseEvent): void {
    if (this.app) {
      handleNavigationClick(event, () => this.open());
    }
  }

  protected readonly open = (): void => {
    this.app?.navigate("cron", { search: this.search() });
  };

  protected retry(): void {
    void this.watch?.retry();
  }

  protected select(id: string): void {
    if (id === "toggle") {
      this.watch?.setEnabled(!this.enabled());
    } else if (id === "run") {
      void this.run();
    }
  }

  private async run(): Promise<void> {
    const name = this.title();
    try {
      const result = await this.watch?.run();
      if (!result) {
        return;
      }
      if (!result.ok || ("ran" in result && !result.ran)) {
        this.toasts.show({
          severity: isCronRunNotStartedNotice(result) ? "info" : "error",
          message: cronRunNotStartedMessage(result),
        });
      } else {
        this.toasts.show({
          severity: "success",
          message: t("chat.sessionAutomation.runStarted", { name }),
        });
      }
    } catch (error) {
      this.toasts.show({ severity: "error", message: formatUiError(error) });
    }
  }
}

/** The automations that a run set up. */
@Component({
  selector: "app-chat-created-automations",
  imports: [AutomationCard, AutomationCardClock, ChatLiveAutomation, TranslatePipe],
  template: `
    <app-automation-card
      class="chat-created-automations"
      [class.chat-created-automations--single]="!plan().grouped"
      [label]="'chat.sessionDetails.automations' | t"
    >
      @if (plan().grouped) {
        <h3 class="chat-created-automations__heading">
          <app-automation-card-clock class="chat-created-automations__clock" />{{
            "chat.sessionDetails.automations" | t
          }}
        </h3>
      }
      <ul class="chat-created-automations__rows" role="list">
        @for (row of plan().rows; track row.jobId) {
          <li
            class="chat-created-automations__row"
            [attr.data-slot-id]="row.slotId"
            [attr.data-job-id]="row.jobId"
          >
            @if (!plan().grouped) {
              <app-automation-card-clock class="chat-created-automations__clock" tile />
            }
            <app-chat-live-automation [jobId]="row.jobId" [name]="row.name" />
          </li>
        }
      </ul>
    </app-automation-card>
  `,
  styleUrl: "./styles/created-automations.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCreatedAutomations {
  readonly plan = input.required<AutomationCreationCardPlan>();
}
