import { computed, signal } from "@angular/core";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { SkillsState } from "@ui/lib/skills/index.ts";
import type { SkillsScope } from "./skill-pages";

type ExpectedToggle = { skillKey: string; enabled: boolean };
type ShownMutation = {
  scope: SkillsScope;
  expected: ExpectedToggle | undefined;
  operation: SkillsState["skillOperation"];
};

const sameScope = (left: SkillsScope, right: SkillsScope) =>
  left.client === right.client &&
  left.epoch === right.epoch &&
  left.agentId === right.agentId &&
  left.agentRevision === right.agentRevision;

/**
 * Shows the requested state while a mutation and the inventory read after it run, for the
 * connection and agent that started it.
 */
export function createSkillsMutationPresentation(deps: {
  state: SkillsState;
  readSkills: () => SkillsState["skillsReport"];
  scope: () => SkillsScope;
  readEpoch: () => number;
  active: () => boolean;
}) {
  let lifetime = Promise.withResolvers<void>();
  const shown = signal<ShownMutation | null>(null);
  const current = computed(() => {
    const mutation = shown();
    return mutation && sameScope(mutation.scope, deps.scope()) ? mutation : null;
  });
  const rows = computed<readonly SkillStatusEntry[]>(() => {
    const skills = deps.readSkills()?.skills ?? [];
    const expected = current()?.expected;
    return expected
      ? skills.map((skill) =>
          skill.skillKey === expected.skillKey ? { ...skill, disabled: !expected.enabled } : skill,
        )
      : skills;
  });

  function isCurrent(scope: SkillsScope, retired: Promise<void>): boolean {
    return (
      deps.active() &&
      retired === lifetime.promise &&
      sameScope(scope, {
        client: deps.state.client,
        epoch: deps.readEpoch(),
        agentId: deps.state.skillsAgentId,
        agentRevision: deps.state.skillsAgentRevision,
      })
    );
  }

  return {
    rows,
    saving: computed(() => current() !== null),
    /** The skill being switched on or off, with the operation that does it. */
    toggle: computed(() => {
      const mutation = current();
      return mutation?.expected
        ? { skillKey: mutation.expected.skillKey, operation: mutation.operation }
        : null;
    }),
    retire(this: void): void {
      lifetime.resolve();
      lifetime = Promise.withResolvers<void>();
      shown.set(null);
    },
    async run(this: void, task: () => Promise<void>, expected?: ExpectedToggle): Promise<void> {
      const scope = deps.scope();
      const retired = lifetime.promise;
      let mutation: ShownMutation | null = null;
      try {
        const previous = deps.state.skillOperation;
        const pending = task();
        const operation = deps.state.skillOperation;
        if (operation !== previous && isCurrent(scope, retired)) {
          mutation = { scope, expected, operation };
          shown.set(mutation);
        }
        await pending;
      } catch (error) {
        if (isCurrent(scope, retired)) {
          deps.state.skillsError = formatUiError(error);
        }
      } finally {
        shown.update((latest) => (latest === mutation ? null : latest));
      }
    },
  };
}
