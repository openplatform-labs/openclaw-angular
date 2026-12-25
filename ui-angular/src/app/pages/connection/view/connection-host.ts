import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { formatBytes } from "@ui/lib/agents/display.ts";
import { formatDurationHuman } from "@ui/lib/format-duration.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { CONNECTION_SETTINGS_TARGET_IDS } from "@ui/pages/config/settings-targets.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { ConnectionPageStore, type ConnectionView } from "../state/connection-page.store";

type SystemInfo = NonNullable<ConnectionView["systemInfo"]>;

type SystemStat = {
  label: string;
  value: string;
  unit?: string;
  detail?: string;
  meter?: { percent: number; tone: "ok" | "warn" | "critical" };
  path?: string;
  title?: string;
};

function meter(fraction: number | undefined): SystemStat["meter"] {
  if (fraction === undefined) return undefined;
  const clamped = Math.min(Math.max(fraction, 0), 1);
  return {
    percent: Math.round(clamped * 100),
    tone: clamped >= 0.92 ? "critical" : clamped >= 0.75 ? "warn" : "ok",
  };
}

function resourceStat(
  kind: "memory" | "disk",
  totalBytes: number | undefined,
  freeBytes: number | undefined,
  path?: string,
): SystemStat {
  const used = meter(
    totalBytes === undefined || freeBytes === undefined || totalBytes <= 0
      ? undefined
      : (totalBytes - freeBytes) / totalBytes,
  );
  return {
    label: t(`quickSettings.system.${kind}`),
    value: used ? `${used.percent}%` : "—",
    unit: used && t("quickSettings.system.used"),
    detail: t("quickSettings.system.freeOf", {
      free: formatBytes(freeBytes),
      total: formatBytes(totalBytes),
    }),
    meter: used,
    path,
  };
}

function cpuStat(info: SystemInfo): SystemStat {
  const label = t("quickSettings.system.cpu");
  const load = info.loadAverage?.[0];
  const cores = t(
    info.cpuCount === 1 ? "quickSettings.system.core" : "quickSettings.system.cores",
    { count: String(info.cpuCount) },
  );
  if (load === undefined) return { label, value: cores, detail: info.cpuModel };
  const average = t("quickSettings.system.loadAverage", {
    values: (info.loadAverage ?? []).map((value) => value.toFixed(1)).join(" · "),
  });
  return {
    label,
    value: load.toFixed(1),
    unit: t("quickSettings.system.load"),
    detail: cores,
    meter: meter(info.cpuCount > 0 ? load / info.cpuCount : undefined),
    title: [info.cpuModel, average].filter(Boolean).join(" · "),
  };
}

function systemStats(info: SystemInfo): SystemStat[] {
  return [
    cpuStat(info),
    resourceStat("memory", info.memoryTotalBytes, info.memoryFreeBytes),
    ...(info.disks ?? [])
      .map((disk) => resourceStat("disk", disk.totalBytes, disk.availableBytes, disk.path))
      .filter((stat) => stat.meter),
  ];
}

/** The computer that runs the gateway. */
@Component({
  selector: "app-connection-host",
  imports: [SettingsRow, SettingsSection, SettingsStatus, TranslatePipe],
  templateUrl: "./connection-host.html",
  styleUrl: "../connection.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionHost {
  protected readonly store = inject(ConnectionPageStore);
  protected readonly view = this.store.view;
  protected readonly targetId = CONNECTION_SETTINGS_TARGET_IDS.host;
  protected readonly placeholders = ["cpu", "memory", "disk"];

  protected readonly info = computed(() => this.view().systemInfo);
  protected readonly stats = computed(() => {
    const info = this.info();
    return info ? systemStats(info) : [];
  });
  protected readonly address = computed(() => {
    const info = this.info();
    if (!info?.lanAddress) return "";
    return `${info.lanAddress}${info.port === undefined ? "" : `:${info.port}`}`;
  });
  protected readonly uptime = computed(() => {
    const info = this.info();
    return info
      ? t("quickSettings.system.up", { duration: formatDurationHuman(info.uptimeMs) })
      : "";
  });
}
