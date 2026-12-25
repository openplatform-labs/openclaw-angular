import type {
  EnvironmentsListResult,
  EnvironmentsPrepareResult,
  EnvironmentSummary,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import type {
  SnapshotImage,
  SnapshotsResult,
} from "../../generated/repo/ui/src/pages/cloud-workers/cloud-worker-environment-model.d.ts";
import {
  type Answers,
  DAY,
  digest,
  HOUR,
  MINUTE,
  type Params,
  Refusal,
  SECOND,
  text,
  wait,
  type World,
} from "./kit.ts";

const PROFILE = "aws";
const BUILD_TIME = 6 * SECOND;

/** Machines for sessions, and the snapshots of repositories that cloud machines start from. */
export function environmentAnswers(world: World): Answers {
  const { now } = world;
  const image = (
    repository: string,
    createdAtMs: number,
    more: Partial<SnapshotImage> = {},
  ): SnapshotImage => ({
    profileKey: `${PROFILE}:${repository}`,
    profileId: PROFILE,
    backend: "aws",
    machineClass: "standard",
    os: "linux",
    projectLabel: `github.com/openclaw/${repository}`,
    projectRoot: `/Users/demo/Projects/${repository}`,
    checkpointId: `img-${digest(repository + createdAtMs).slice(0, 8)}`,
    state: "available",
    createdAtMs,
    lastDemandAtMs: createdAtMs + HOUR,
    baseCommit: digest(repository).slice(0, 40),
    allocationCount: 4,
    held: false,
    ...more,
  });
  let images: SnapshotImage[] = [
    image("openclaw", now - 3 * HOUR, {
      allocationCount: 21,
      recipePreparationAtMs: now - 3 * HOUR,
      recipePreparation: {
        source: "script",
        note: "Runs once for each snapshot.",
        phaseDurationsMs: { seedCheckout: 4200, toolchainPreparation: 31_000 },
      },
      previous: { checkpointId: "img-previous", createdAtMs: now - 2 * DAY },
    }),
    image("sample-dashboard", now - 5 * DAY, {
      recipePreparationAtMs: now - 5 * DAY,
      recipePreparation: {
        source: "devcontainer",
        phaseDurationsMs: { onCreate: 61_000 },
        failure: {
          reason: "The updateContentCommand of the dev container exited with code 1.",
          outputTail: "npm error code ERESOLVE\nnpm error unable to resolve dependency tree",
        },
      },
    }),
  ];
  let builds: EnvironmentSummary[] = [];

  const list = async (): Promise<EnvironmentsListResult> => {
    // SAFETY: the original mock prepares this answer with the same type.
    const answer = (await world.original("environments.list")) as EnvironmentsListResult;
    return { ...answer, environments: [...answer.environments, ...builds] };
  };
  const find = (params: Params, name: "checkpointId") => {
    const checkpointId = text(params, name);
    const found = images.find(
      (entry) => entry.checkpointId === checkpointId || entry.previous?.checkpointId === checkpointId,
    );
    if (!found) throw new Refusal("This snapshot does not exist anymore.");
    return { checkpointId, found };
  };
  const save = (old: SnapshotImage, changed: SnapshotImage) => {
    images = images.map((entry) => (entry === old ? changed : entry));
    return changed;
  };
  async function build(id: string, repository: string): Promise<void> {
    await wait(BUILD_TIME);
    if (!builds.some((entry) => entry.id === id)) return;
    builds = builds.filter((entry) => entry.id !== id);
    const made = image(repository, Date.now(), { allocationCount: 0 });
    const old = images.find((entry) => entry.projectLabel === made.projectLabel);
    if (!old) images = [...images, made];
    else {
      const { checkpointId, createdAtMs } = old;
      save(old, {
        ...made,
        ...(checkpointId && createdAtMs ? { previous: { checkpointId, createdAtMs } } : {}),
      });
    }
  }

  return {
    "environments.list": list,
    "environments.status": async (params) => {
      const id = text(params, "environmentId");
      const found = (await list()).environments.find((entry) => entry.id === id);
      if (!found) throw new Refusal(`environment "${id}" not found`);
      return found;
    },
    "environments.prepare": (params) => {
      const repository = text(params, "projectPath").split("/").at(-1) ?? "project";
      const id = `build-${repository}`;
      const reused = builds.some((entry) => entry.id === id);
      if (!reused) {
        builds = [
          ...builds,
          {
            id,
            type: "worker",
            status: "starting",
            preparation: {
              purpose: "build",
              key: id,
              details: {
                demandAtMs: Date.now(),
                expiresAtMs: Date.now() + HOUR,
                consumedAtMs: null,
                project: {
                  label: `github.com/openclaw/${repository}`,
                  baseCommit: digest(repository).slice(0, 40),
                },
              },
            },
            worker: {
              profileId: text(params, "profileId"),
              providerId: "crabbox",
              state: "provisioning",
              ageMs: MINUTE,
              attachedSessionIds: [],
              tunnelStatus: "stopped",
            },
          },
        ];
        void build(id, repository);
      }
      return { environmentId: id, preparationKey: id, reused } satisfies EnvironmentsPrepareResult;
    },
    "environments.destroy": (params) => {
      const id = text(params, "environmentId");
      const found = builds.find((entry) => entry.id === id);
      if (!found) throw new Refusal(`environment "${id}" not found`);
      builds = builds.filter((entry) => entry !== found);
      return { ...found, status: "stopping" } satisfies EnvironmentSummary;
    },
    "crabbox.images.list": () =>
      ({
        images,
        profiles: [
          {
            id: PROFILE,
            backend: "aws",
            machineClass: "standard",
            os: "linux",
            warmImages: "on",
            reason: "Enabled by default for Linux with a known machine class.",
          },
        ],
        legacyLeases: [],
      }) satisfies SnapshotsResult,
    "crabbox.images.pin": (params) => {
      const { checkpointId, found } = find(params, "checkpointId");
      const pinned = params.pinned === true ? { atMs: Date.now() } : undefined;
      return save(
        found,
        found.checkpointId === checkpointId || !found.previous
          ? { ...found, pinned }
          : { ...found, previous: { ...found.previous, pinned } },
      );
    },
    "crabbox.images.rollback": (params) => {
      const { found } = find(params, "checkpointId");
      if (!found.previous) throw new Refusal("There is no previous snapshot.");
      const { previous, ...rest } = found;
      return save(found, { ...rest, ...previous });
    },
    "crabbox.images.delete": (params) => {
      const { checkpointId, found } = find(params, "checkpointId");
      if (found.checkpointId === checkpointId) images = images.filter((entry) => entry !== found);
      else save(found, { ...found, previous: undefined });
      return { checkpointId, deleted: true };
    },
  };
}
