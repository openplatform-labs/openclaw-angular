import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RoleCreatingDialog } from "./role-dialog";
import { RoleDialogFrame } from "./role-dialog-frame";
import { RoleNameField, roleNameProblem } from "./role-name-field";
import { RolePeoplePicker } from "./role-people-picker";

@Component({
  selector: "app-duplicate-role-dialog",
  imports: [InlineAlert, RoleDialogFrame, RoleNameField, RolePeoplePicker, TranslatePipe],
  template: `
    <app-role-dialog-frame
      [heading]="'rolesPage.duplicateTitle' | t: { role: role() }"
      [description]="'rolesPage.duplicateDescription' | t"
      [submitLabel]="(created() ? 'rolesPage.retryAssign' : 'rolesPage.duplicate') | t"
      [busy]="roles().busy()"
      [blocked]="!name() || problem() !== null || !definition()"
      (dismissed)="closeDialog()()"
      (confirmed)="duplicate()"
    >
      <app-role-name-field
        [problem]="problem()"
        [disabled]="created() !== null"
        [value]="created() ?? name()"
        (valueChange)="name.set($event)"
      />
      @if (people().length > 0) {
        <fieldset class="roles-fieldset">
          <legend>{{ "rolesPage.moveToCopy" | t }}</legend>
          <app-role-people-picker [people]="people()" [detail]="role" [(picked)]="moving" />
          <p class="roles-hint">{{ "rolesPage.moveHint" | t }}</p>
        </fieldset>
      }
      @if (unassigned(); as copy) {
        <app-inline-alert tone="warning" role="note">{{
          "rolesPage.createdNotAssigned" | t: { role: copy }
        }}</app-inline-alert>
      }
      @if (error(); as message) {
        <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
      }
    </app-role-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DuplicateRoleDialog extends RoleCreatingDialog {
  readonly role = input.required<string>();

  protected readonly name = linkedSignal(() => this.role() + "-copy");
  protected readonly problem = computed(() =>
    this.created() ? null : roleNameProblem(this.name(), this.taken),
  );
  protected readonly definition = computed(
    () =>
      this.roles()
        .catalog()
        .roles.find((role) => role.name === this.role())?.definition,
  );
  protected readonly people = computed(() => this.roles().people().get(this.role()) ?? []);
  protected readonly moving = signal<ReadonlySet<string>>(new Set());

  protected duplicate(): void {
    const source = this.definition();
    if (!source) return;
    void this.createRole(
      this.name(),
      structuredClone(source),
      this.people().filter((profile) => this.moving().has(profile.id)),
    );
  }
}
