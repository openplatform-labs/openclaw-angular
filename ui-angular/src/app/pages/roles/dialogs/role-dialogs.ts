import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { RolesState } from "../state/roles.state";
import { AssignPeopleDialog } from "./assign-people-dialog";
import { CreateRoleDialog } from "./create-role-dialog";
import { DeleteRoleDialog } from "./delete-role-dialog";
import { DuplicateRoleDialog } from "./duplicate-role-dialog";
import { EnableDefaultDialog } from "./enable-default-dialog";
import { MakePermanentDialog } from "./make-permanent-dialog";
import type { RoleDialogRequest } from "./role-dialog";

/** The dialog that was asked for. */
@Component({
  selector: "app-role-dialogs",
  imports: [
    AssignPeopleDialog,
    CreateRoleDialog,
    DeleteRoleDialog,
    DuplicateRoleDialog,
    EnableDefaultDialog,
    MakePermanentDialog,
  ],
  template: `
    @let request = dialog();
    @switch (request.kind) {
      @case ("create") {
        <app-create-role-dialog
          [roles]="roles()"
          [closeDialog]="closeDialog()"
          [openRole]="openRole()"
        />
      }
      @case ("duplicate") {
        <app-duplicate-role-dialog
          [roles]="roles()"
          [role]="request.role"
          [closeDialog]="closeDialog()"
          [openRole]="openRole()"
        />
      }
      @case ("assign") {
        <app-assign-people-dialog
          [roles]="roles()"
          [role]="request.role"
          [closeDialog]="closeDialog()"
        />
      }
      @case ("delete") {
        <app-delete-role-dialog
          [roles]="roles()"
          [role]="request.role"
          [closeDialog]="closeDialog()"
          [openRole]="openRole()"
        />
      }
      @case ("enable-default") {
        <app-enable-default-dialog
          [roles]="roles()"
          [role]="request.role"
          [closeDialog]="closeDialog()"
        />
      }
      @case ("make-permanent") {
        <app-make-permanent-dialog
          [roles]="roles()"
          [person]="request.person"
          [tools]="request.tools"
          [clear]="request.clear"
          [closeDialog]="closeDialog()"
          [openRole]="openRole()"
        />
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleDialogs {
  readonly roles = input.required<RolesState>();
  readonly dialog = input.required<RoleDialogRequest>();
  readonly closeDialog = input.required<() => void>();
  readonly openRole = input<(name: string) => void>(() => {});
}
