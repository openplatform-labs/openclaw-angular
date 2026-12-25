import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import type { BackupStatusResult } from "@openclaw/gateway-protocol";
import { formatByteSize, formatDateTimeMs, formatTimeAgo } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { createBackups } from "./backups-state";

type Target = BackupStatusResult["targets"][number];
type Schedule = BackupStatusResult["schedules"][number];

const sizeOf = (bytes: number) =>
  formatByteSize(bytes, {
    style: "legacy-binary",
    separator: " ",
    maxUnit: "tera",
    fractionDigits: 0,
  });

const joined = (parts: readonly (string | undefined)[]) => parts.filter(Boolean).join(" · ");

const nextRun = (atMs: number | undefined) =>
  atMs === undefined
    ? undefined
    : t("configView.backups.nextRun", {
        time: formatDateTimeMs(atMs, { dateStyle: "short", timeStyle: "short" }),
      });

const namespaceOf = (name: string | undefined) =>
  name === undefined ? undefined : t("configView.backups.namespace", { name });

function belongsTo(target: Target, schedule: Schedule): boolean {
  return (
    schedule.enabled &&
    schedule.target === target.target &&
    (schedule.mode === "offsite"
      ? target.kind === "archive" && schedule.namespace === target.namespace
      : target.kind === "git")
  );
}

function describeTarget(target: Target, { locations, schedules }: BackupStatusResult) {
  const { kind, latest, latestOk } = target;
  const pushFailed = kind === "git" && latest.status === "ok" && latest.pushFailed === true;
  const failed = latest.status === "failed" || pushFailed;
  const stored = latest.location ?? latestOk?.location;
  const place = stored?.name ?? (kind === "archive" ? target.target : undefined);
  const location = locations.find(({ name }) => name === place);
  const runs = schedules
    .filter((schedule) => belongsTo(target, schedule))
    .flatMap(({ nextRunAtMs }) => nextRunAtMs ?? []);
  const size = latestOk?.location?.storedBytes ?? latestOk?.bytes;
  const outcome = pushFailed ? "pushFailed" : failed ? "failed" : "ok";
  return {
    title: stored?.name ?? target.target,
    description: joined([
      t(`configView.backups.kinds.${kind}`),
      t(pushFailed ? "configView.backups.lastLocalSuccess" : "configView.backups.lastSuccess", {
        age: latestOk
          ? formatTimeAgo(Math.max(0, Date.now() - latestOk.createdAt))
          : t("configView.backups.never"),
      }),
      size === undefined ? undefined : sizeOf(size),
      nextRun(runs.length > 0 ? Math.min(...runs) : undefined),
      location?.displayTarget ?? target.target,
      namespaceOf(target.namespace),
    ]),
    failed,
    status: t(`configView.backups.${outcome}`),
    reason: failed
      ? (latest.error ??
        t(pushFailed ? "configView.backups.pushFailureHint" : "configView.backups.failureHint"))
      : null,
  };
}

/** The last backups, the next ones and the places where they are stored. */
@Component({
  selector: "app-backups-settings",
  imports: [
    Button,
    RefreshButton,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    TranslatePipe,
  ],
  templateUrl: "./backups-settings.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackupsSettings {
  protected readonly backups = createBackups(inject(APPLICATION_CONTEXT));

  protected readonly targets = computed(() => {
    const status = this.backups.status();
    return status?.targets.map((target) => describeTarget(target, status)) ?? [];
  });
  /** Schedules that have not made a backup yet. */
  protected readonly waiting = computed(() => {
    const status = this.backups.status();
    return (status?.schedules ?? [])
      .filter(
        (schedule) =>
          schedule.enabled && !status?.targets.some((target) => belongsTo(target, schedule)),
      )
      .map(({ namespace, nextRunAtMs, target }) => ({
        title: target,
        description: joined([
          t("configView.backups.notRecorded"),
          namespaceOf(namespace),
          nextRun(nextRunAtMs),
        ]),
      }));
  });
  protected readonly locations = computed(() =>
    (this.backups.status()?.locations ?? []).map(({ displayTarget, name, provider }) => {
      const found = this.backups.probed(name);
      return {
        name,
        busy: this.backups.probing(name),
        description: joined([
          displayTarget ?? provider,
          found?.message,
          found?.freeBytes === undefined
            ? undefined
            : t("configView.backups.free", { size: sizeOf(found.freeBytes) }),
        ]),
        found: found && {
          ok: found.state === "ok",
          label: t(`configView.backups.probe.${found.state}`),
        },
      };
    }),
  );
}
