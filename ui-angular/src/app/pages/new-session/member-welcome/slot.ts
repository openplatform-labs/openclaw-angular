import { computed, type Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { type MemberWelcomeState, memberWelcomeOwner } from "@ui/lib/openclaw-id/member-welcome.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";

export type DueMemberWelcome = Extract<MemberWelcomeState, { kind: "due" }>;

export type MemberWelcomeSlot = {
  /** The step, or the question whether there is one, takes the place of the composer. */
  readonly active: Signal<boolean>;
  readonly due: Signal<DueMemberWelcome | undefined>;
  answer(this: void): void;
};

/** Whether an invited member has yet to say who they are. Call it in an injection context. */
export function createMemberWelcomeSlot(
  context: Pick<ApplicationContext, "gateway"> & Partial<Pick<ApplicationContext, "config">>,
): MemberWelcomeSlot {
  const enabled = subscribableSignal(
    () => context.config,
    (config) => config.current.openclawIdEnabled === true,
    { equal: Object.is },
  );
  const owner = computed(() => (enabled() ? memberWelcomeOwner(context.gateway) : undefined));
  const state = subscribableSignal(owner, (current) => current.state, { equal: Object.is });
  return {
    active: computed(() => (state()?.kind ?? "none") !== "none"),
    due: computed(() => {
      const current = state();
      return current?.kind === "due" ? current : undefined;
    }),
    answer: () => owner()?.answer(),
  };
}
