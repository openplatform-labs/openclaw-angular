import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { administratorWarning, grantableRoles } from "@ui/pages/access/people-roles.ts";
import type { Member, Role } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { RolePicker } from "../people/role-picker";

/** Another role for a member. Nothing changes before the button is used. */
@Component({
  selector: "app-access-change-role",
  imports: [CdsButton, RolePicker, TranslatePipe],
  template: `
    <app-access-role-picker
      [role]="selected() ?? member().role"
      [roles]="roles()"
      [disabled]="disabled()"
      (roleChange)="selected.set($event)"
    />
    @if (next(); as role) {
      @if (role.admin) {
        <p role="note">{{ warning(role.name) }}</p>
      }
      <cds-button size="sm" [disabled]="disabled()" (click)="save.emit(role.name)">{{
        "accessPage.changeRole" | t
      }}</cds-button>
    }
  `,
  styleUrls: ["../styles/confirmation.css", "../styles/membership.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "ocid-access__confirmation ocid-access__change-role" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChangeRole {
  readonly member = input.required<Member>();
  readonly roles = input.required<readonly Role[]>();
  /** The choice is dropped when this changes. */
  readonly reviewKey = input.required<string>();
  readonly disabled = input(false, { transform: flag });
  readonly save = output<string>();

  protected readonly warning = administratorWarning;
  protected readonly selected = linkedSignal<string, string | undefined>({
    source: this.reviewKey,
    computation: () => undefined,
  });
  protected readonly next = computed(() =>
    grantableRoles([...this.roles()]).find(
      (role) => role.name === this.selected() && role.name !== this.member().role,
    ),
  );
}
