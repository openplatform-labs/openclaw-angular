import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { MemberRole } from "@openclaw/openclaw-id-protocol";
import { grantableRoles, roleOptions } from "@ui/pages/access/people-roles.ts";
import type { Role } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { SelectPicker } from "../../../shared/select/select-picker";

/** The roles with what each of them allows. A role that cannot be given says why. */
@Component({
  selector: "app-access-role-picker",
  imports: [SelectPicker, TranslatePipe],
  template: `
    <openclaw-select-picker
      menuClass="ocid-access__role-menu"
      placement="bottom"
      [searchable]="false"
      [label]="'accessPage.role' | t"
      [options]="options()"
      [value]="role()"
      [disabled]="disabled()"
      (valueChange)="choose($event)"
    />
  `,
  styleUrl: "../styles/role-picker.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "ocid-access__role-picker" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolePicker {
  readonly role = input.required<MemberRole>();
  readonly roles = input.required<readonly Role[]>();
  readonly disabled = input(false, { transform: flag });
  readonly roleChange = output<MemberRole>();

  protected readonly options = computed(() => roleOptions([...this.roles()]));

  protected choose(name: string): void {
    if (grantableRoles([...this.roles()]).some((role) => role.name === name)) {
      this.roleChange.emit(name);
    }
  }
}
