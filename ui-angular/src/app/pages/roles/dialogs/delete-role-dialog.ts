import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { buildRoleDelete, isAdminRole } from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RoleDialogBase } from "./role-dialog";
import { RoleDialogFrame } from "./role-dialog-frame";
import { assignSelfLast } from "./self-last";

@Component({
  selector: "app-delete-role-dialog",
  imports: [InlineAlert, RoleDialogFrame, SettingsSelect, TranslatePipe],
  template: `
    <app-role-dialog-frame
      danger
      [heading]="'rolesPage.deleteTitle' | t: { role: role() }"
      [description]="
        people().length > 0
          ? ('rolesPage.deletePeople' | t: { count: people().length.toString() })
          : ('rolesPage.deleteNobody' | t)
      "
      [submitLabel]="(people().length > 0 ? 'rolesPage.deleteConfirm' : 'rolesPage.delete') | t"
      [busy]="roles().busy()"
      [blocked]="!replacement() || !roles().peopleLoaded() || losesAccess()"
      (dismissed)="closeDialog()()"
      (confirmed)="remove()"
    >
      <div class="roles-field">
        <span class="roles-field__label" aria-hidden="true">{{
          "rolesPage.deleteMoveTo" | t
        }}</span>
        <app-settings-select
          [label]="'rolesPage.deleteMoveTo' | t"
          [options]="options()"
          [disabled]="roles().busy()"
          [(value)]="replacement"
        />
      </div>
      @if (losesAccess()) {
        <app-inline-alert compact tone="warning" role="note">{{
          "rolesPage.deleteSelfNeedsAdmin" | t
        }}</app-inline-alert>
      }
      @if (mappings() > 0) {
        <app-inline-alert compact tone="warning" role="note">{{
          "rolesPage.deleteMappings" | t: { count: mappings().toString() }
        }}</app-inline-alert>
      }
      @if (error(); as message) {
        <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
      }
    </app-role-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeleteRoleDialog extends RoleDialogBase {
  readonly role = input.required<string>();

  private readonly catalog = computed(() => this.roles().catalog());
  protected readonly options = computed(() =>
    this.catalog()
      .roles.filter(({ name }) => name !== this.role())
      .map(({ name }) => ({ value: name, label: name })),
  );
  /** The choice of the person stays for as long as that role exists. */
  protected readonly replacement = linkedSignal<{ names: string[]; suggested: string }, string>({
    source: () => {
      const names = this.options().map(({ value }) => value);
      const fallback = this.catalog().defaultRole;
      return { names, suggested: names.find((name) => name === fallback) ?? names[0] ?? "" };
    },
    computation: ({ names, suggested }, previous) =>
      previous && names.includes(previous.value) ? previous.value : suggested,
  });
  protected readonly people = computed(() =>
    this.roles()
      .profiles()
      .filter((profile) => profile.effectiveRole === this.role() || profile.role === this.role()),
  );
  private readonly assigned = computed(() =>
    this.people().filter((profile) => profile.role === this.role()),
  );
  protected readonly mappings = computed(
    () =>
      Object.values(this.catalog().githubMappings).filter((role) => role === this.role()).length,
  );
  /** The deletion needs an administrator after the own role has changed. */
  protected readonly losesAccess = computed(() => {
    const self = this.roles().selfProfileId();
    if (!this.assigned().some((profile) => profile.id === self)) return false;
    const next = this.catalog().roles.find(({ name }) => name === this.replacement());
    return !next || !isAdminRole(next.definition);
  });

  protected async remove(): Promise<void> {
    const roles = this.roles();
    const role = this.role();
    const target = this.replacement();
    await assignSelfLast(roles, this.assigned(), target, async () => {
      const deleted = await roles.patch(
        (base) => buildRoleDelete(base, role, target),
        "Delete role " + role,
        t("rolesPage.saved"),
      );
      if (deleted) {
        roles.drafts().replace(role);
        this.closeDialog()();
        this.openRole()("");
      }
    });
  }
}
