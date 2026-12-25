import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatByteSize, formatDateTimeMs } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import {
  SettingsEmpty,
  SettingsStatus,
  type SettingsStatusKind,
  SettingsValue,
} from "../../../shared/settings-kit/settings-status";
import { externalizedArchives, type StorageStatus } from "./session-storage-state";

const sizeOf = (bytes: number) =>
  formatByteSize(bytes, {
    style: "iec",
    maxUnit: "tera",
    separator: " ",
    fractionDigits: (_value, unit) => (unit === "byte" ? 0 : 1),
  });

/** How many chats there are, what they take on the disk, and what the maintenance does. */
@Component({
  selector: "app-storage-inventory",
  imports: [
    SettingsDisclosure,
    SettingsEmpty,
    SettingsRow,
    SettingsStatus,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    @for (warning of status().sessionMaintenanceWarnings; track $index) {
      <app-settings-row
        info
        role="status"
        [label]="'configView.sessionStorage.limits' | t"
        [description]="warning"
      />
    }
    @for (total of totals(); track total.label) {
      <app-settings-row info [label]="total.label | t" [description]="total.description">
        <app-settings-value [value]="total.value" />
      </app-settings-row>
    }
    @if (status().agents.length > 1) {
      <app-settings-disclosure
        setting="aiAgents.sessionStorageByAgent"
        kind="quiet"
        [label]="'configView.sessionStorage.byAgent' | t"
      >
        @for (agent of agents(); track agent.id) {
          <app-settings-row info [label]="agent.id" [description]="agent.description" />
        }
      </app-settings-disclosure>
    }
    <app-settings-row
      info
      [label]="'configView.sessionStorage.worker' | t"
      [description]="worker().description"
    >
      <app-settings-status [kind]="worker().kind" [label]="worker().label" />
    </app-settings-row>
    @if (status().maintenance.lastError; as error) {
      <app-settings-empty style="padding-block-start: 0; text-align: start"
        ><span role="alert">{{ error }}</span></app-settings-empty
      >
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StorageInventory {
  readonly status = input.required<StorageStatus>();

  protected readonly totals = computed(() => {
    const sum = { hot: 0, cold: 0, database: 0, wal: 0, archives: 0, embedded: 0 };
    for (const agent of this.status().agents) {
      sum.hot += agent.hotTranscripts;
      sum.cold += agent.coldTranscripts;
      sum.database += agent.databaseBytes;
      sum.wal += agent.walBytes;
      sum.archives += agent.archiveBytes;
      sum.embedded += agent.embeddedArchiveBytes;
    }
    return [
      {
        label: "configView.sessionStorage.transcripts",
        description: t("configView.sessionStorage.transcriptCounts", {
          hot: String(sum.hot),
          cold: String(sum.cold),
        }),
        value: String(sum.hot + sum.cold),
      },
      {
        label: "configView.sessionStorage.database",
        description: t("configView.sessionStorage.walSize", { size: sizeOf(sum.wal) }),
        value: sizeOf(sum.database),
      },
      {
        label: "configView.sessionStorage.archives",
        description: null,
        value: sizeOf(sum.archives),
      },
      {
        label: "configView.sessionStorage.embeddedArchives",
        description: t("configView.sessionStorage.embeddedArchivesHint"),
        value: sizeOf(sum.embedded),
      },
    ];
  });

  protected readonly agents = computed(() =>
    this.status().agents.map((agent) => ({
      id: agent.agentId,
      description: t("configView.sessionStorage.agentCounts", {
        hot: String(agent.hotTranscripts),
        cold: String(agent.coldTranscripts),
        database: sizeOf(agent.databaseBytes),
        wal: sizeOf(agent.walBytes),
        archives: sizeOf(agent.archiveBytes),
        embedded: sizeOf(agent.embeddedArchiveBytes),
      }),
    })),
  );

  protected readonly worker = computed(
    (): { kind: SettingsStatusKind; label: string; description: string } => {
      const { archivedTranscripts, externalizedTranscripts, lastCompletedAt, lastError, running } =
        this.status().maintenance;
      const completed = lastCompletedAt
        ? [
            t("configView.sessionStorage.completed", {
              time: formatDateTimeMs(lastCompletedAt),
              count: String(archivedTranscripts),
            }),
            externalizedArchives(externalizedTranscripts),
          ]
            .filter(Boolean)
            .join(" · ")
        : t("configView.sessionStorage.notRun");
      return {
        kind: lastError ? "danger" : running ? "accent" : "muted",
        label: t(
          `configView.sessionStorage.${running ? "running" : lastError ? "failed" : "idle"}`,
        ),
        description: running
          ? t("configView.sessionStorage.runningProgress", {
              archived: String(archivedTranscripts),
              externalized: String(externalizedTranscripts),
            })
          : completed,
      };
    },
  );
}
