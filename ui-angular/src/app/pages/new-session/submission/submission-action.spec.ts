import { computed, signal } from "@angular/core";
import {
  createDraftFixture,
  resetSubmissionMocks,
} from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { afterEach, expect, it, vi } from "vitest";
import { createPresentationAction } from "./submission-action";

afterEach(resetSubmissionMocks);

function setup() {
  let lifetime = Promise.withResolvers<void>();
  const revision = signal(0);
  const current = { id: "draft" };
  const owner = computed(() => ({ current, revision: revision() }));
  const errors: unknown[] = [];
  const action = createPresentationAction(
    () => owner().current,
    () => lifetime.promise,
    (_owner, error) => errors.push(error),
  );
  return {
    action,
    errors,
    retire: () => {
      lifetime.resolve();
      lifetime = Promise.withResolvers<void>();
      revision.update((count) => count + 1);
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

it("releases the presentation before waiting for the destination to commit", async () => {
  const { action, retire } = setup();
  const created = Promise.withResolvers<void>();
  const destinationReady = Promise.withResolvers<void>();
  const finished = vi.fn();
  const presenting = action.submit(async () => {
    await created.promise;
    retire();
    await destinationReady.promise;
    finished();
  });
  await settle();
  expect(action.saving()).toBe(true);
  created.resolve();
  await settle();
  expect(action.saving()).toBe(false);
  expect(finished).not.toHaveBeenCalled();
  destinationReady.resolve();
  await presenting;
  expect(finished).toHaveBeenCalledOnce();
});

it("shows an error of the draft on screen", async () => {
  const { action, errors } = setup();
  const failure = new Error("Not created");
  const presenting = action.submit(() => Promise.reject(failure));
  await expect(presenting).rejects.toBe(failure);
  await settle();
  expect(errors).toEqual([failure]);
  expect(action.saving()).toBe(false);
});

it("keeps the outcome of a replacement when a retired operation rejects", async () => {
  const { action, errors, retire } = setup();
  const pending = Promise.withResolvers<void>();
  const presenting = action.submit(() => pending.promise);
  await settle();
  expect(action.saving()).toBe(true);
  retire();
  await settle();
  expect(action.saving()).toBe(false);
  const next = Promise.withResolvers<void>();
  void action.submit(() => next.promise);
  await settle();
  expect(action.saving()).toBe(true);
  pending.reject(new Error("Old submission failed"));
  await expect(presenting).rejects.toThrow("Old submission failed");
  await settle();
  expect(errors).toEqual([]);
  expect(action.saving()).toBe(true);
  next.resolve();
  await settle();
  expect(action.saving()).toBe(false);
});

it("never looks busy for an operation that retires its own view at once", async () => {
  const { action, retire } = setup();
  const pending = Promise.withResolvers<void>();
  void action.submit(() => {
    retire();
    return pending.promise;
  });
  await settle();
  expect(action.saving()).toBe(false);
  pending.resolve();
});

it("accepts an operation that did not start", async () => {
  const { action } = setup();
  expect(action.submit(() => undefined)).toBeUndefined();
  await settle();
  expect(action.saving()).toBe(false);
});

it("leaves a retired terminal start before its terminal arrives, and closes that", async () => {
  const starting = Promise.withResolvers<unknown>();
  const requested = Promise.withResolvers<void>();
  const { flow, context, request } = createDraftFixture({
    scopes: ["operator.admin"],
    methods: ["sessions.catalog.startTerminal", "terminal.open"],
    data: {
      agentId: "main",
      requestedAgentId: "main",
      catalogId: "codex",
      catalogLabel: "Codex",
      startTerminal: true,
      terminalHosts: [{ hostId: "gateway:local", label: "Local" }],
    },
    request: async (method) => {
      if (method === "sessions.catalog.startTerminal") {
        requested.resolve();
        return await starting.promise;
      }
      return {};
    },
  });
  Object.assign(context.gateway.snapshot.client!, { addEventListener: () => () => undefined });
  const { action, errors, retire } = setup();
  flow.setMessage("Keep this unsent draft");
  const finished = vi.fn();
  const presenting = action.submit(async () => {
    await flow.submit();
    finished();
  });
  await requested.promise;
  await settle();
  expect(action.saving()).toBe(true);

  flow.invalidate("gateway-changed");
  retire();
  await settle();
  expect(action.saving()).toBe(false);
  expect(finished).not.toHaveBeenCalled();
  starting.resolve({
    sessionId: "late-native-start",
    agentId: "ops",
    shell: "/bin/zsh",
    cwd: "/work/ops",
    confined: false,
  });
  await vi.waitFor(() =>
    expect(request).toHaveBeenCalledWith("terminal.close", { sessionId: "late-native-start" }),
  );
  await presenting;
  expect(finished).toHaveBeenCalledOnce();
  expect(errors).toEqual([]);
  expect(flow.message).toBe("Keep this unsent draft");
  expect(context.replace).not.toHaveBeenCalled();
  expect(context.sessions.createResult).not.toHaveBeenCalled();
});
