import type { RoleProfile, RolesState } from "../state/roles.state";

/**
 * Gives people a role, the own profile last, and then runs `finish`. Changing the own role ends this
 * connection, so `finish` runs when the next one is there.
 */
export async function assignSelfLast(
  roles: RolesState,
  people: readonly RoleProfile[],
  role: string,
  finish: () => Promise<void>,
): Promise<void> {
  const self = roles.selfProfileId();
  const others = people.filter((profile) => profile.id !== self);
  const mine = people.filter((profile) => profile.id === self);
  if (others.length && !(await roles.assign(others, role))) return;
  if (mine.length) {
    roles.resumeAfterReconnect(() => void finish());
    if (!(await roles.assign(mine, role))) {
      if (roles.state().error) roles.cancelResume();
      return;
    }
    roles.cancelResume();
  }
  await finish();
}
