import type { EnvironmentSummary } from "@openclaw/gateway-protocol";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type {
  SnapshotImage,
  SnapshotsResult,
} from "@ui/pages/cloud-workers/cloud-worker-environment-model.ts";
import { gatewayHello } from "../../../../core/adapters/testing/gateway-fixture";
import { CloudEnvironmentsState } from "../cloud-environments-state.service";
import { createCloudServer, mountState, waitFor } from "./cloud-workers-fixture";

/** Test support only. */
export const READ_METHODS = ["environments.list", "crabbox.images.list", "config.patch"];
export const BUILD_METHODS = [
  ...READ_METHODS,
  "environments.prepare",
  "environments.destroy",
  "crabbox.images.recover",
  "crabbox.images.pin",
  "crabbox.images.rollback",
  "crabbox.images.delete",
];
export const APP = "github.com/acme/app";

type BuildOptions = {
  id?: string;
  error?: string;
  status?: string;
  details?: Record<string, unknown> | null;
  worker?: Partial<NonNullable<EnvironmentSummary["worker"]>>;
};

export function build(state = "provisioning", options: BuildOptions = {}) {
  const { id = "build-app", error, details, worker } = options;
  const failed = state === "failed" || state === "orphaned";
  return {
    id,
    type: "worker",
    status: options.status ?? (state === "ready" ? "available" : failed ? "error" : "starting"),
    preparation: {
      purpose: "build",
      key: "build-key",
      details:
        details === null
          ? undefined
          : {
              demandAtMs: 1,
              expiresAtMs: Date.now() + 3_600_000,
              consumedAtMs: null,
              project: { label: APP, baseCommit: "0123456789abcdef" },
              ...details,
            },
    },
    worker: {
      profileId: "linux-build",
      providerId: "crabbox",
      state,
      ageMs: 60_000,
      attachedSessionIds: [],
      tunnelStatus: "stopped",
      ...(error ? { error } : {}),
      ...worker,
    },
  };
}

/** One snapshot that can be rebuilt, of a repository that is checked out on the gateway. */
export function localSnapshots(image: Partial<SnapshotImage> = {}): SnapshotsResult {
  return {
    images: [
      {
        profileKey: "profile-key-project",
        profileId: "linux-build",
        backend: "aws",
        machineClass: "standard",
        os: "linux",
        projectLabel: APP,
        projectRoot: "/projects/app",
        checkpointId: "image-app",
        state: "available",
        createdAtMs: Date.now() - 3_600_000,
        lastDemandAtMs: Date.now() - 60_000,
        baseCommit: "0123456789abcdef",
        allocationCount: 21,
        held: false,
        ...image,
      },
    ],
    profiles: [
      {
        id: "linux-build",
        backend: "aws",
        machineClass: "configured-class",
        os: "linux",
        warmImages: "on",
        reason: "Warm images are enabled for this Linux class.",
      },
    ],
    legacyLeases: [],
  };
}

/** A gateway with builds and snapshots. `answer` replaces the response to
 * one method, unless it returns undefined. */
export function createEnvironmentServer(config: Record<string, unknown> = {}) {
  const answers = new Map<string, (params: unknown) => unknown>();
  const world = {
    environments: [] as unknown[],
    preparedPool: undefined as { maxTotal: number } | undefined,
    snapshots: localSnapshots(),
  };
  const server = createCloudServer(config);
  server.respond = (method, params) => {
    if (method === "environments.list" && !(isRecord(params) && params.includePreparedDetails)) {
      return undefined;
    }
    const answer = answers.get(method)?.(params);
    if (answer !== undefined) {
      return answer;
    }
    switch (method) {
      case "environments.list":
        return { environments: world.environments, preparedPool: world.preparedPool };
      case "crabbox.images.list":
        return world.snapshots;
      case "environments.prepare":
        return { environmentId: "build-app", preparationKey: "build-key", reused: false };
      case "environments.destroy":
      case "crabbox.images.recover":
      case "crabbox.images.rollback":
        return {};
      default:
        return undefined;
    }
  };
  return Object.assign(server, {
    world,
    answer: (method: string, respond: (params: unknown) => unknown) => answers.set(method, respond),
    calls: (method: string) =>
      server.request.mock.calls
        .filter(([name]) => name === method)
        .map(([, params]) => params)
        .filter(
          (params) =>
            method !== "environments.list" || (isRecord(params) && params.includePreparedDetails),
        ),
  });
}

export async function mountEnvironments(
  server = createEnvironmentServer(),
  methods: readonly string[] = BUILD_METHODS,
) {
  const page = await mountState(CloudEnvironmentsState, server, { hello: gatewayHello(methods) });
  return {
    ...page,
    server,
    /** Drops the connection and restores it with the same client. */
    reconnect: () => {
      page.source.publish({ phase: "connecting", hello: null });
      page.source.publish({ phase: "connected", hello: gatewayHello(methods) });
    },
  };
}

/** Mounts and waits until nothing is being read and the shown snapshot can be rebuilt. */
export async function mountRebuildable(...args: Parameters<typeof mountEnvironments>) {
  const page = await mountEnvironments(...args);
  await waitFor(() => {
    const { disabled, waiting } = page.state.rebuild();
    if (disabled || waiting) {
      throw new Error("The snapshot cannot be rebuilt yet");
    }
  });
  return page;
}

export function shownSnapshot({ state }: { state: CloudEnvironmentsState }): SnapshotImage {
  const image = state.current()?.images[0] ?? state.machineImages()[0];
  if (!image) {
    throw new Error("No snapshot is shown");
  }
  return image;
}
