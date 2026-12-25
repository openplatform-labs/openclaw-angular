import type { ApplicationContext } from "@ui/app/context.ts";

const silent = { subscribe: () => () => {} };

/** Test support only: the members that the panel reads, without a Gateway behind them. */
export function createBareContext(
  members: { [Key in keyof ApplicationContext]?: object } = {},
): ApplicationContext {
  // SAFETY: the panel and its presentation read no other member.
  return {
    config: { ...silent, current: {} },
    theme: { ...silent, settings: {} },
    agents: { ...silent, state: { agentsList: null } },
    agentIdentity: { ...silent, get: () => undefined },
    ...members,
  } as unknown as ApplicationContext;
}
