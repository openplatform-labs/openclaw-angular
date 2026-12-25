import { ChangeDetectionStrategy, Component, input, model } from "@angular/core";
import { Checkbox } from "../../../shared/ui/checkbox";
import type { RoleProfile } from "../state/roles.state";
import { RoleAvatar, profileLabel } from "../view/role-person";

/** People to tick. Those of `locked` are ticked for good. */
@Component({
  selector: "app-role-people-picker",
  imports: [Checkbox, RoleAvatar],
  template: `
    <ul class="roles-picker">
      @for (person of people(); track person.id) {
        <li>
          <app-checkbox
            [checked]="locked()(person) || picked().has(person.id)"
            [disabled]="locked()(person)"
            (checkedChange)="pick(person.id, $event)"
          >
            <span class="roles-picker__row">
              <app-role-avatar [profile]="person" />
              <span class="roles-picker__name">{{ label(person) }}</span>
              <span class="roles-hint">{{ detail()(person) }}</span>
            </span>
          </app-checkbox>
        </li>
      }
    </ul>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolePeoplePicker {
  readonly people = input.required<readonly RoleProfile[]>();
  readonly picked = model<ReadonlySet<string>>(new Set());
  readonly locked = input<(person: RoleProfile) => boolean>(() => false);
  readonly detail = input.required<(person: RoleProfile) => string>();

  protected readonly label = profileLabel;

  protected pick(id: string, on: boolean): void {
    this.picked.update((current) => {
      const next = new Set(current);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }
}
