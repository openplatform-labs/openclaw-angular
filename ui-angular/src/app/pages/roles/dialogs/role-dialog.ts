import { computed, Directive, input, signal } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { buildRoleCreate, type RoleDefinition } from "@ui/pages/roles/role-catalog.ts";
import type { RoleProfile, RolesState } from "../state/roles.state";

export type ClearTools = (tools: readonly string[]) => Promise<boolean>;

export type RoleDialogRequest =
  | { kind: "create" }
  | { kind: "duplicate"; role: string }
  | { kind: "assign"; role: string }
  | { kind: "delete"; role: string }
  | { kind: "enable-default"; role: string }
  | { kind: "make-permanent"; person: string; tools: readonly string[]; clear: ClearTools };

/**
 * What every dialog about roles takes. Closing and opening are functions, not outputs: a deletion can
 * go on after the person closed the dialog, once the connection is back.
 */
@Directive()
export abstract class RoleDialogBase {
  readonly roles = input.required<RolesState>();
  readonly closeDialog = input.required<() => void>();
  readonly openRole = input<(name: string) => void>(() => {});

  protected readonly error = computed(() => this.roles().state().error);
}

/** Creates a role, then gives it to people. A retry goes on with the step that failed. */
@Directive()
export abstract class RoleCreatingDialog extends RoleDialogBase {
  protected readonly created = signal<string | null>(null);
  private readonly assigned = signal(false);
  /** The new role, while not everyone who should have it does. */
  protected readonly unassigned = computed(() => (this.assigned() ? null : this.created()));

  protected readonly taken = (name: string): boolean =>
    this.roles()
      .catalog()
      .roles.some((role) => role.name === name);

  protected async createRole(
    name: string,
    definition: RoleDefinition | undefined,
    move: readonly RoleProfile[],
    finish?: () => Promise<boolean>,
  ): Promise<void> {
    const role = this.created() ?? name;
    if (!this.created()) {
      const saved =
        definition !== undefined &&
        (await this.roles().patch(
          (base) => buildRoleCreate(base, role, definition),
          "Create role " + role,
          t("rolesPage.saved"),
        ));
      if (!saved) return;
      this.created.set(role);
    }
    if (!this.assigned()) {
      if (move.length && !(await this.roles().assign(move, role))) return;
      this.assigned.set(true);
    }
    if (finish && !(await finish())) return;
    this.closeDialog()();
    this.openRole()(role);
  }
}
