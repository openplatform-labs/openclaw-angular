import { runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { resetSubmissionMocks } from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { createNewSessionRouteData } from "@ui/pages/new-session/location.test-support.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createPlaceControls } from "./place-controls";
import { createPlaceOptions } from "./testing/place-options";

afterEach(resetSubmissionMocks);

const PROJECT_METHODS = [
  "projects.list",
  "projects.checkoutOptions",
  "worktrees.branches",
  "sessions.create",
];

function setup(options: Parameters<typeof createPlaceOptions>[0] = {}) {
  const fixture = createPlaceOptions(options);
  const controls = runInInjectionContext(createPageInjector(), () =>
    createPlaceControls(fixture.params),
  );
  return { ...fixture, controls };
}

describe("row under the composer", () => {
  it("shows the folder of the agent, without a checkout outside of a repository", async () => {
    const { controls } = setup();
    expect(controls()).toMatchObject({
      required: null,
      nativeTerminal: false,
      hosted: false,
      projectPending: false,
    });
    expect(controls().project.label).toContain("workspace");
    await vi.waitFor(() => expect(controls().checkout).toBe("hidden"));
  });

  it("follows the project and shows its checkout once the branches are read", async () => {
    const branches = Promise.withResolvers<unknown>();
    const { controls, place } = setup({
      methods: PROJECT_METHODS,
      request: async (method) =>
        method === "projects.list"
          ? {
              projects: [
                {
                  id: "needle",
                  displayName: "Needle",
                  source: "registered",
                  repoRoot: "/fixture/needle",
                },
              ],
              recents: [],
            }
          : method === "worktrees.branches"
            ? await branches.promise
            : { current: true, worktree: true },
    });
    await place.browser.refreshProjects();
    place.selectProjectId("needle");
    expect(controls().project.label).toBe("Needle");
    branches.resolve({
      branches: [{ name: "main", kind: "local" }],
      headBranch: "main",
      repositoryStatus: "git",
    });
    await vi.waitFor(() => expect(controls().checkout).toBe("shown"));
  });

  it("waits for the folder while the agents load", () => {
    const { context, controls, params, set } = setup({ agents: [] });
    expect(controls().projectPending).toBe(false);
    const { state } = context.agents;
    Object.assign(state, { agentsLoading: true, agentsList: null });
    set({ context });
    expect(controls().projectPending).toBe(true);
    expect(controls().checkout).toBe(params().place.canWrite() ? "loading" : "hidden");
  });

  it("offers a terminal program its host instead of a place", () => {
    const { controls } = setup({
      data: { ...createNewSessionRouteData(), catalogId: "claude", startTerminal: true },
    });
    expect(controls().nativeTerminal).toBe(true);
    expect(controls().project.recents ?? []).toEqual([]);
  });
});

describe("place that the Gateway requires", () => {
  it("says what is missing, and asks again", async () => {
    const { controls, gateway } = setup({
      scopes: ["operator.admin"],
      methods: ["sessions.create", "environments.list"],
      placementPolicy: async () => ({ sessionPlacement: { requiredProfile: { id: "worker" } } }),
      request: async () => ({ environments: [], profiles: [] }),
    });
    expect(controls().required).toBeNull();
    const retry = vi.spyOn(gateway, "retryRequiredPlacement");
    await gateway.retryRequiredPlacement();
    TestBed.tick();
    await vi.waitFor(() => expect(controls().required).toMatchObject({ failed: true }));
    const required = controls().required;
    expect(required?.label).not.toContain("newSession.");
    retry.mockClear().mockResolvedValue(undefined);
    required?.retry();
    expect(retry).toHaveBeenCalledOnce();
  });

  it.each([
    ["worker", "Cloud device"],
    ["remote", "Device"],
  ] as const)("names the worker with %s inference", (inference, text) => {
    const { controls, gateway, place } = setup();
    vi.spyOn(place, "requiredPlacement", "get").mockReturnValue(true);
    vi.spyOn(gateway, "placementPolicyReady", "get").mockReturnValue(true);
    vi.spyOn(gateway, "requiredProfile", "get").mockReturnValue("worker");
    vi.spyOn(gateway, "cloudProfiles", "get").mockReturnValue([
      { id: "worker", providerId: "crabbox", inference } as (typeof gateway.cloudProfiles)[number],
    ]);
    expect(controls().required).toMatchObject({ label: text, failed: false, loading: false });
  });
});
