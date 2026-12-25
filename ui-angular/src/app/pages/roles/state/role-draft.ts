import { computed, type Signal } from "@angular/core";
import { settingsDraftFor } from "@ui/lib/config/settings-drafts.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  buildRoleEdit,
  normalizeRoleDefinition,
  roleIssues,
  sameDefinition,
  type RoleDefinition,
} from "@ui/pages/roles/role-catalog.ts";
import type { RolesState } from "./roles.state";

/** One role with the changes that are not saved yet. */
export interface RoleDraft {
  /** With the changes. */
  readonly view: Signal<RoleDefinition>;
  readonly changed: Signal<boolean>;
  /** Someone else saved this role while there were changes here. */
  readonly changedElsewhere: Signal<boolean>;
  readonly issues: Signal<ReturnType<typeof roleIssues>>;
  /** Changing everything back also takes the draft away. */
  edit(change: (role: RoleDefinition) => void): void;
  discard(): void;
  save(): Promise<void>;
}

export function createRoleDraft(
  roles: Signal<RolesState>,
  name: Signal<string>,
  definition: Signal<RoleDefinition>,
): RoleDraft {
  const draft = computed(() => settingsDraftFor(roles().drafts().edits, name()));
  const base = computed(() => settingsDraftFor(roles().drafts().bases, name()));
  const view = computed(() => draft() ?? definition());
  const discard = () => {
    roles().drafts().replace(name());
    roles().clearMessages();
  };
  return {
    view,
    changed: computed(() => draft() !== undefined),
    changedElsewhere: computed(() => base() !== undefined && !sameDefinition(definition(), base())),
    issues: computed(() => roleIssues(view())),
    edit: (change) => {
      const from = base() ?? structuredClone(definition());
      const next = structuredClone(view());
      change(next);
      if (sameDefinition(normalizeRoleDefinition(next), from)) {
        roles().drafts().replace(name());
      } else {
        roles().drafts().replace(name(), next, from);
      }
    },
    discard,
    save: async () => {
      const current = draft();
      const from = base();
      if (!current || !from) return;
      const role = name();
      const next = normalizeRoleDefinition(current);
      const saved = await roles().patch(
        (config) => buildRoleEdit(config, role, from, next),
        "Edit role " + role,
        t("rolesPage.saved"),
      );
      if (saved) discard();
    },
  };
}

/** `id` in or out of the list, without repeating anything. */
export function toggled(list: readonly string[], id: string, on: boolean): string[] {
  const next = new Set(list);
  if (on) {
    next.add(id);
  } else {
    next.delete(id);
  }
  return [...next];
}
