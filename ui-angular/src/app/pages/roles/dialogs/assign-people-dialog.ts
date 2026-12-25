import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SearchField } from "../../../shared/ui/search-field";
import type { RoleProfile } from "../state/roles.state";
import { profileLabel } from "../view/role-person";
import { RoleDialogBase } from "./role-dialog";
import { RoleDialogFrame } from "./role-dialog-frame";
import { RolePeoplePicker } from "./role-people-picker";

@Component({
  selector: "app-assign-people-dialog",
  imports: [InlineAlert, RoleDialogFrame, RolePeoplePicker, SearchField, TranslatePipe],
  template: `
    <app-role-dialog-frame
      wide
      [heading]="'rolesPage.assignTitle' | t: { role: role() }"
      [description]="'rolesPage.assignDescription' | t"
      [submitLabel]="
        chosen().length > 0
          ? ('rolesPage.assignCount' | t: { count: chosen().length.toString() })
          : ('rolesPage.assign' | t)
      "
      [busy]="roles().busy()"
      [blocked]="chosen().length === 0"
      (dismissed)="closeDialog()()"
      (confirmed)="assign()"
    >
      <app-search-field [label]="'rolesPage.searchPeople' | t" [(query)]="query" />
      <app-role-people-picker
        [people]="people()"
        [locked]="has"
        [detail]="change"
        [(picked)]="picked"
      />
      @if (error(); as message) {
        <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
      }
    </app-role-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssignPeopleDialog extends RoleDialogBase {
  readonly role = input.required<string>();

  protected readonly query = signal("");
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly people = computed(() => {
    const needle = this.query().trim().toLowerCase();
    return this.roles()
      .profiles()
      .filter(
        (profile) =>
          !needle ||
          profileLabel(profile).toLowerCase().includes(needle) ||
          Boolean(profile.githubIdentity?.login.toLowerCase().includes(needle)),
      );
  });
  /** Also those that the search hides now. */
  protected readonly chosen = computed(() =>
    this.roles()
      .profiles()
      .filter((profile) => this.picked().has(profile.id)),
  );
  protected readonly has = (profile: RoleProfile): boolean => profile.effectiveRole === this.role();
  protected readonly change = (profile: RoleProfile): string =>
    this.has(profile)
      ? t("rolesPage.alreadyHasRole", { role: this.role() })
      : (profile.effectiveRole ?? "") + " → " + this.role();

  protected async assign(): Promise<void> {
    if (await this.roles().assign(this.chosen(), this.role())) this.closeDialog()();
  }
}
