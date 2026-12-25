import { ChangeDetectionStrategy, Component, input, model } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { isValidRoleName } from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";

/** What is wrong with a name. An empty one is only missing. */
export function roleNameProblem(name: string, taken: (name: string) => boolean): string | null {
  if (!name) return null;
  if (!isValidRoleName(name)) return t("rolesPage.nameInvalid");
  return taken(name) ? t("rolesPage.errors.exists") : null;
}

@Component({
  selector: "app-role-name-field",
  imports: [CdsTextInput, TranslatePipe],
  template: `
    <cds-text-input
      autocomplete="off"
      [label]="'rolesPage.name' | t"
      [helperText]="'rolesPage.nameHint' | t"
      [value]="value()"
      [disabled]="disabled()"
      [invalid]="problem() !== null"
      [invalidText]="problem() ?? ''"
      (valueChange)="value.set($event.trim())"
    />
    <span class="sr-only" role="alert">{{ problem() }}</span>
  `,
  host: { class: "roles-field" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleNameField {
  readonly value = model.required<string>();
  readonly problem = input.required<string | null>();
  readonly disabled = input(false, { transform: flag });
}
