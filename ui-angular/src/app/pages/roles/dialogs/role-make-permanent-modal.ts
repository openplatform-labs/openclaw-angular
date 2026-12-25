import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerRolesEnglish } from "@ui/i18n/locales/en-roles.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { createRoles } from "../state/roles.state";
import { MakePermanentDialog } from "./make-permanent-dialog";
import type { ClearTools } from "./role-dialog";

registerEnglishCatalog(registerRolesEnglish);

/** The dialog that makes tool grants permanent, for a page other than the roles page. */
@Component({
  selector: "app-role-make-permanent-modal",
  imports: [MakePermanentDialog],
  template: `
    <app-make-permanent-dialog
      [roles]="roles"
      [person]="person()"
      [tools]="tools()"
      [clear]="clear()"
      [closeDialog]="closeDialog()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleMakePermanentModal {
  /** The id of the profile. */
  readonly person = input.required<string>();
  readonly tools = input.required<readonly string[]>();
  readonly clear = input.required<ClearTools>();
  readonly closeDialog = input.required<() => void>();

  protected readonly roles = createRoles();
}
