import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  buildDefaultRole,
  buildRoleCreate,
  planAdminRole,
  presetDefinition,
} from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { RoleProfile } from "../state/roles.state";
import { RoleDialogBase } from "./role-dialog";
import { RoleDialogFrame } from "./role-dialog-frame";
import { RolePeoplePicker } from "./role-people-picker";
import { assignSelfLast } from "./self-last";

/** The first default role applies roles to everyone, so it first settles who stays administrator. */
@Component({
  selector: "app-enable-default-dialog",
  imports: [InlineAlert, RoleDialogFrame, RolePeoplePicker, TranslatePipe],
  template: `
    <app-role-dialog-frame
      wide
      [heading]="'rolesPage.enableDefaultTitle' | t"
      [description]="'rolesPage.enableDefaultDescription' | t: { role: role() }"
      [submitLabel]="'rolesPage.enableDefaultSave' | t"
      [busyLabel]="'rolesPage.enableDefaultSaving' | t"
      [busy]="roles().busy()"
      [blocked]="!plan() || !roles().peopleLoaded()"
      (dismissed)="closeDialog()()"
      (confirmed)="save()"
    >
      @if (plan(); as admin) {
        <fieldset class="roles-fieldset">
          <legend>
            {{
              (admin.create
                ? "rolesPage.enableDefaultCreateAdmin"
                : "rolesPage.enableDefaultAdmins"
              ) | t: { role: admin.name }
            }}
          </legend>
          <app-role-people-picker
            [people]="roles().profiles()"
            [locked]="staysAdmin"
            [detail]="change"
            [(picked)]="picked"
          />
        </fieldset>
      } @else {
        <app-inline-alert tone="danger" role="note">{{
          "rolesPage.enableDefaultNoAdminRole" | t
        }}</app-inline-alert>
      }
      @if (error(); as message) {
        <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
      }
    </app-role-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnableDefaultDialog extends RoleDialogBase {
  readonly role = input.required<string>();

  protected readonly plan = computed(() => planAdminRole(this.roles().catalog()));
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  private readonly isAdmin = (profile: RoleProfile) => profile.effectiveRole === this.plan()?.name;
  /** Who turns this on keeps administering, or nobody could turn it off again. */
  protected readonly staysAdmin = (profile: RoleProfile): boolean =>
    this.isAdmin(profile) || profile.id === this.roles().selfProfileId();
  protected readonly change = (profile: RoleProfile): string => {
    const role = this.plan()?.name ?? "";
    if (this.isAdmin(profile)) return t("rolesPage.alreadyHasRole", { role });
    return profile.id === this.roles().selfProfileId()
      ? t("rolesPage.enableDefaultYou", { role })
      : (profile.effectiveRole ?? this.role()) + " → " + role;
  };

  protected async save(): Promise<void> {
    const roles = this.roles();
    const admin = this.plan();
    const role = this.role();
    if (!admin) return;
    if (
      admin.create &&
      !(await roles.patch(
        (base) => buildRoleCreate(base, admin.name, presetDefinition("admin")),
        "Create role " + admin.name,
        t("rolesPage.saved"),
      ))
    ) {
      return;
    }
    const chosen = roles
      .profiles()
      .filter(
        (profile) =>
          !this.isAdmin(profile) && (this.staysAdmin(profile) || this.picked().has(profile.id)),
      );
    await assignSelfLast(roles, chosen, admin.name, async () => {
      const saved = await roles.patch(
        (base) => buildDefaultRole(base, role),
        "Set default role " + role,
        t("rolesPage.saved"),
      );
      if (saved) this.closeDialog()();
    });
  }
}
