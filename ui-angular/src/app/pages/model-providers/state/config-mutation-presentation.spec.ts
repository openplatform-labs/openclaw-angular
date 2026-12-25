import { signal } from "@angular/core";
import { expect, it, vi } from "vitest";
import { createModelProviderMutationPresentation } from "./config-mutation-presentation";

function create() {
  const agentEpoch = signal(0);
  const presentation = createModelProviderMutationPresentation({
    readScope: () => ({
      client: null,
      connectionEpoch: 1,
      agentId: "main",
      agentEpoch: agentEpoch(),
    }),
    isCurrent: (scope) => scope.agentEpoch === agentEpoch(),
    readAuthStatus: () => null,
    readConfigObject: () => ({}),
  });
  return { agentEpoch, presentation };
}

it("reports a saved default until the next save starts", async () => {
  const { presentation } = create();
  const pending = Promise.withResolvers<boolean>();
  const saving = presentation.run(
    "thinking",
    (admitted) => {
      admitted();
      return pending.promise;
    },
    vi.fn(),
  );
  expect(presentation.defaultsSavingField()).toBe("thinking");
  pending.resolve(true);
  await saving;
  expect(presentation.defaultsSaving()).toBe(false);
  expect(presentation.defaultsSaved()).toBe(true);
  await presentation.run(
    "defaults",
    async (admitted) => {
      admitted();
      return false;
    },
    vi.fn(),
  );
  expect(presentation.defaultsSaved()).toBe(false);
});

it("does not show a save that was never admitted", async () => {
  const { presentation } = create();
  const pending = Promise.withResolvers<boolean>();
  const saving = presentation.run("defaults", () => pending.promise, vi.fn());
  expect(presentation.defaultsSaving()).toBe(false);
  pending.resolve(true);
  await saving;
  expect(presentation.defaultsSaved()).toBe(false);
});

it.each(["agent", "retire"])("ignores a rejected save after a change of %s", async (change) => {
  const { agentEpoch, presentation } = create();
  const pending = Promise.withResolvers<boolean>();
  const report = vi.fn();
  const saving = presentation.run(
    "defaults",
    (admitted) => {
      admitted();
      return pending.promise;
    },
    report,
  );
  if (change === "agent") {
    agentEpoch.set(1);
  } else {
    presentation.retire();
  }
  expect(presentation.defaultsSaving()).toBe(false);
  pending.reject(new Error("late"));
  await saving;
  expect(report).not.toHaveBeenCalled();
});

it("marks each account being signed out until its own request ends", async () => {
  const { presentation } = create();
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const runs = [
    presentation.logoutStarted({ cardId: "openai", completion: first.promise }),
    presentation.logoutStarted({ cardId: "meta", completion: second.promise }),
  ];
  expect(presentation.logoutSaving()).toEqual({ openai: true, meta: true });
  first.resolve();
  await runs[0];
  expect(presentation.logoutSaving()).toEqual({ meta: true });
  presentation.retire();
  await runs[1];
  expect(presentation.logoutSaving()).toEqual({});
});
