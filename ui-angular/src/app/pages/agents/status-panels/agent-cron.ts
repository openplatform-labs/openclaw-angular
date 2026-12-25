import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import type { CronJob } from "@ui/api/types.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { getCronFeedback } from "@ui/lib/cron/index.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import {
  formatCronPayload,
  formatCronSchedule,
  formatCronState,
  formatNextRun,
} from "@ui/lib/presenter.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CronJobsPagination } from "../../../shared/cards/cron-jobs-pagination";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsEmpty,
  SettingsSkeleton,
  SettingsStatus,
  SettingsValue,
} from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { createCronSessionTargetLabel } from "../../cron/state/session-target-label";
import { AgentPanel } from "../shell/agent-panel";
import { createAgentCronRun } from "../state/agent-sections";
import { createSettledRead, type SettledRead } from "../state/settled-read";
import { AgentContextSection } from "./agent-context";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerCronEnglish);

const messageOf = ({ error }: SettledRead<unknown>): string | null =>
  error === undefined ? null : formatUiError(error);

/** The automations that run as the agent. */
@Component({
  selector: "app-agent-cron",
  imports: [
    AgentContextSection,
    CdsButton,
    CronJobsPagination,
    InlineAlert,
    RefreshButton,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsSkeleton,
    SettingsStatus,
    SettingsValue,
    TranslatePipe,
  ],
  templateUrl: "./agent-cron.html",
  styles: `
    .loading {
      display: block;
      width: 72px;
      height: 14px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentCron extends AgentPanel {
  private readonly application = inject(APPLICATION_CONTEXT);
  private readonly targetLabel = createCronSessionTargetLabel();

  protected readonly state = computed(() => this.data().cron, { equal: () => false });
  private readonly reads = computed(() => this.page().cron.read(), { equal: () => false });
  private readonly status = createSettledRead(() => this.reads().status?.completion);
  private readonly summary = createSettledRead(() => this.reads().summary?.completion);
  private readonly command = createSettledRead(() => this.reads().command?.completion);
  protected readonly refreshing = createSettledRead(() => this.reads().refresh?.completion);
  protected readonly jobsRead = createSettledRead(() => this.reads().jobs?.completion);

  protected readonly statusError = computed(() => messageOf(this.status()));
  protected readonly commandError = computed(
    () => messageOf(this.command()) ?? (this.command().value || null),
  );
  protected readonly jobsError = computed(() => messageOf(this.jobsRead()));
  protected readonly notice = computed(() =>
    this.reads().command ? getCronFeedback(this.state(), "cronNotice") : null,
  );

  protected readonly scheduler = computed(() => {
    const { cronScopedNextWakeAtMs, cronScopedTotal, cronStatus } = this.state();
    const off = cronStatus?.enabled === false;
    const fact = (
      label: string,
      read: SettledRead<unknown>,
      value: string | number | null | undefined,
    ) => {
      const ready = value !== null && value !== undefined;
      const error = ready ? null : messageOf(read);
      return {
        label,
        loading: read.pending && !ready,
        value: ready ? value : t(error ? "common.failed" : "common.na"),
        title: error,
      };
    };
    return [
      fact(
        "common.enabled",
        this.status(),
        cronStatus && t(cronStatus.enabled ? "common.yes" : "common.no"),
      ),
      fact("agents.cronPanel.jobs", this.summary(), cronScopedTotal),
      fact(
        "agents.cronPanel.nextWake",
        this.summary(),
        off || cronScopedTotal !== null ? formatNextRun(off ? null : cronScopedNextWakeAtMs) : null,
      ),
    ];
  });

  protected readonly jobs = computed(() =>
    this.state().cronJobs.map((job) => ({
      id: job.id,
      name: job.name,
      enabled: job.enabled,
      description: this.describe(job),
      search: `?job=${encodeURIComponent(job.id)}&tab=settings`,
    })),
  );
  protected readonly listed = computed(() => this.state().cronJobsSnapshotRevision !== null);
  protected readonly empty = computed(() => {
    const { cronJobs, cronJobsError, cronLoading } = this.state();
    return !cronLoading && !cronJobsError && cronJobs.length === 0 && this.listed();
  });
  protected readonly appending = computed(() => this.reads().jobs?.append === true);
  protected readonly cronPath = computed(() => pathForRoute("cron", this.page().basePath));

  private readonly start = createAgentCronRun(() => ({
    onRunNow: this.page().cron.onRunNow,
    canRunNow: this.page().access.canRunCron,
    readState: () => this.state(),
  }));
  private readonly started = signal<string | null>(null);

  /** The button that was used stays enabled and keeps the focus. It does nothing until the start is done. */
  protected runDisabled(jobId: string): boolean {
    return !this.start.enabled() && !(this.page().access.canRunCron && this.started() === jobId);
  }

  protected run(jobId: string): void {
    if (this.start.enabled()) {
      this.started.set(jobId);
      void this.start.run(jobId);
    }
  }

  protected edit(event: MouseEvent, search: string): void {
    handleNavigationClick(event, () => this.application.navigate("cron", { search }));
  }

  private describe(job: CronJob): string {
    return [
      job.description,
      formatCronSchedule(job),
      this.targetLabel(job.sessionTarget),
      formatCronState(job),
      formatCronPayload(job),
    ]
      .filter(Boolean)
      .join(" · ");
  }
}
