import {
  buildCloudWorkerPreparedPoolPatch,
  buildCloudWorkerRepositoryProfilePatch,
  readCloudWorkerPreparedPool,
  readCloudWorkerRepositories,
} from "@ui/pages/cloud-workers/cloud-worker-repositories-config.ts";
import { describe, expect, it } from "vitest";
import { createRepositoryMachine } from "./cloud-environment-settings";
import { createCloudServer, mountState } from "./testing/cloud-workers-fixture";

const config = {
  cloudWorkers: {
    profiles: { small: { provider: "crabbox" }, broken: "text" },
    projectProfiles: { "github.com/acme/b": "small", "github.com/acme/a": "small", bad: 1 },
    preparedPool: { maxTotal: 0 },
  },
};

describe("a default machine", () => {
  /** Whether the gateway would store the label unchanged, so that a worker can match it. */
  async function canHaveDefault(repository: string): Promise<boolean> {
    class Owner {
      readonly machine = createRepositoryMachine(() => ({ repository, machineFacts: "" }));
    }
    const { state } = await mountState(Owner, createCloudServer(config));
    return state.machine.unavailable() === null;
  }

  it.each([
    "github.com/acme/app",
    "github.com/acme/app.js",
    "gitlab.com/group/sub/app",
    "git.sr.ht/~acme/app",
    "git.example.test/team/nested/app",
    "github.com/acme/é",
    "localfolder/acme/app",
  ])("can be set for %s", async (label) => expect(await canHaveDefault(label)).toBe(true));

  it.each([
    "",
    "Local folder",
    "/projects/app",
    "github.com",
    "github.com/acme",
    "github.com/Acme/app",
    "github.com/acme/app.git",
    "github.com/acme/app/",
    "github.com/acme/app/tree/main",
    "github.com/acme/app@main",
    "github.com/acme/app#main",
    "github.com/acme/../app",
    "github.com/acme/a%62",
    "www.github.com/acme/app",
    "bitbucket.org/acme/app/src",
    "user@github.com/acme/app",
    "git.example.test:8443/acme/app",
    "https://github.com/acme/app",
  ])("cannot be set for %j", async (label) => expect(await canHaveDefault(label)).toBe(false));
});

// The source's own test file reaches a package that is not installed here, so its cases are below.
it("keeps a default whose profile is gone, and changes only the chosen repository", () => {
  const removed = { "github.com/acme/app": "removed" };
  expect(readCloudWorkerRepositories({ cloudWorkers: { projectProfiles: removed } })).toEqual([
    { repository: "github.com/acme/app", profileId: "removed" },
  ]);
  expect(buildCloudWorkerRepositoryProfilePatch(config, "github.com/acme/b", "small")).toEqual({
    patch: { cloudWorkers: { projectProfiles: { "github.com/acme/b": "small" } } },
    replacePaths: [],
  });
  const escaped = "https://github.com/acme/%2e%2e/new";
  expect(buildCloudWorkerRepositoryProfilePatch(config, escaped, "small")).toEqual({
    error: "repository",
  });
});

it("reads the defaults by repository and the pool limit", () => {
  expect(readCloudWorkerRepositories(config)).toEqual([
    { repository: "github.com/acme/a", profileId: "small" },
    { repository: "github.com/acme/b", profileId: "small" },
  ]);
  expect(readCloudWorkerPreparedPool(config)).toBe("0");
  expect(readCloudWorkerRepositories(null)).toEqual([]);
  expect(readCloudWorkerPreparedPool({ cloudWorkers: [] })).toBe("");
});

it.each(["missing", "broken", "toString"])("refuses the profile %s", (profileId) =>
  expect(buildCloudWorkerRepositoryProfilePatch(config, "github.com/acme/a", profileId)).toEqual({
    error: "repositoryProfile",
  }),
);

it("accepts only whole numbers as the pool limit, and none for the default", () => {
  const limit = (value: string) => {
    const result = buildCloudWorkerPreparedPoolPatch(value);
    return "error" in result ? result.error : result.patch;
  };
  expect(limit(" 6 ")).toEqual({ cloudWorkers: { preparedPool: { maxTotal: 6 } } });
  expect(limit("")).toEqual({ cloudWorkers: { preparedPool: { maxTotal: null } } });
  for (const value of ["-1", "1.5", "1e3", "99999999999999999999"]) {
    expect(limit(value)).toBe("preparedPool");
  }
});
