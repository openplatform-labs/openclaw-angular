import type {
  BackupRunRecord,
  BackupStatusResult,
  SessionsStorageStatusResult,
  StorageLocationsListResult,
  StorageLocationsProbeResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import { type Answers, DAY, HOUR, MINUTE, Refusal, text, wait, type World } from "./kit.ts";

const MIB = 2 ** 20;
type AgentStorage = SessionsStorageStatusResult["agents"][number];

const agentStorage = (
  agentId: string,
  hotTranscripts: number,
  coldTranscripts: number,
  databaseMib: number,
  archiveMib: number,
): AgentStorage => ({
  agentId,
  storePath: `/Users/demo/.openclaw/agents/${agentId}/agent.sqlite`,
  hotTranscripts,
  coldTranscripts,
  databaseBytes: databaseMib * MIB,
  walBytes: 4 * MIB,
  archiveBytes: archiveMib * MIB,
  embeddedArchiveBytes: 2 * MIB,
  detachPreview: { eligible: Math.floor(hotTranscripts / 8), skipped: 3 },
});

/** How the Gateway stores sessions, and the backups of its data. */
export function storageAnswers({ now }: World): Answers {
  let agents = [
    agentStorage("main", 148, 1290, 700, 256),
    agentStorage("forge", 36, 210, 96, 40),
    agentStorage("scout", 12, 84, 41, 11),
    agentStorage("bloom", 5, 0, 9, 0),
  ];
  let maintenance: SessionsStorageStatusResult["maintenance"] = {
    running: false,
    lastStartedAt: now - 7 * HOUR - MINUTE,
    lastCompletedAt: now - 7 * HOUR,
    lastError: null,
    archivedTranscripts: 36,
    externalizedTranscripts: 4,
    detachedSessions: 2,
  };
  const status = (): SessionsStorageStatusResult => ({ agents, maintenance });
  async function maintain(): Promise<void> {
    await wait(3000);
    const moved = agents.map(({ hotTranscripts }) => Math.floor(hotTranscripts / 4));
    agents = agents.map((agent, index) => ({
      ...agent,
      hotTranscripts: agent.hotTranscripts - (moved[index] ?? 0),
      coldTranscripts: agent.coldTranscripts + (moved[index] ?? 0),
      walBytes: 0,
    }));
    maintenance = {
      ...maintenance,
      running: false,
      lastCompletedAt: Date.now(),
      archivedTranscripts: moved.reduce((sum, count) => sum + count, 0),
      externalizedTranscripts: 0,
      detachedSessions: 0,
    };
  }

  const locations: StorageLocationsListResult["locations"] = [
    { name: "offsite", provider: "filesystem", displayTarget: "/Volumes/Backup", encrypted: true },
    { name: "archive", provider: "s3", displayTarget: "s3://openclaw-mock/gateway", encrypted: true },
  ];
  const run = (id: string, age: number, more: Partial<BackupRunRecord> = {}): BackupRunRecord => ({
    id,
    createdAt: now - age,
    archivePath: `/Users/demo/backups/${id}.tar.zst`,
    kind: "archive",
    status: "ok",
    bytes: 700 * MIB,
    ...more,
  });
  const git = run("backup-git-3", 11 * HOUR, { kind: "git", bytes: 38 * MIB });
  const failed = run("backup-archive-2", 10 * HOUR, {
    status: "failed",
    bytes: undefined,
    error: "The bucket refused the upload: request timed out.",
  });

  return {
    "sessions.storage.status": status,
    "sessions.storage.run": () => {
      if (!maintenance.running) {
        maintenance = { ...maintenance, running: true, lastStartedAt: Date.now() };
        void maintain();
      }
      return status();
    },
    "storage.locations.list": () => ({ locations }) satisfies StorageLocationsListResult,
    "storage.locations.probe": (params) => {
      const name = text(params, "name");
      if (!locations.some((entry) => entry.name === name)) {
        throw new Refusal(`storage location "${name}" is not configured`);
      }
      return (
        name === "offsite"
          ? { state: "ok", freeBytes: 1024 * 1024 * MIB, totalBytes: 2048 * 1024 * MIB }
          : { state: "unavailable", message: "The bucket did not answer in 10 seconds." }
      ) satisfies StorageLocationsProbeResult;
    },
    "backup.status": () =>
      ({
        targets: [
          {
            kind: "archive",
            target: "offsite",
            namespace: "gateway",
            latest: run("backup-offsite-4", 9 * HOUR),
            latestOk: run("backup-offsite-4", 9 * HOUR),
          },
          { kind: "git", target: "/Users/demo/backups/openclaw", latest: git, latestOk: git },
          {
            kind: "archive",
            target: "archive",
            namespace: "gateway",
            latest: failed,
            latestOk: run("backup-archive-1", 4 * DAY),
          },
        ],
        schedules: [
          {
            id: "nightly-offsite",
            mode: "offsite",
            target: "offsite",
            namespace: "gateway",
            enabled: true,
            everyMs: DAY,
            nextRunAtMs: now + 15 * HOUR,
          },
          {
            id: "nightly-git",
            mode: "git",
            target: "/Users/demo/backups/openclaw",
            enabled: true,
            everyMs: DAY,
            nextRunAtMs: now + 13 * HOUR,
          },
        ],
        locations,
      }) satisfies BackupStatusResult,
  };
}
