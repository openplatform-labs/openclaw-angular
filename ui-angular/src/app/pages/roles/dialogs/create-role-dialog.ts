import { ChangeDetectionStrategy, Component, computed, signal } from "@angular/core";
import { presetDefinition, type RolePreset } from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RoleCreatingDialog } from "./role-dialog";
import { RoleDialogFrame } from "./role-dialog-frame";
import { RoleNameField, roleNameProblem } from "./role-name-field";

const PRESETS: readonly { value: RolePreset; key: string }[] = [
  { value: "guest", key: "presetGuest" },
  { value: "operator", key: "presetOperator" },
  { value: "admin", key: "presetAdmin" },
  { value: "blank", key: "presetBlank" },
];

@Component({
  selector: "app-create-role-dialog",
  imports: [InlineAlert, RoleDialogFrame, RoleNameField, TranslatePipe],
  template: `
    <app-role-dialog-frame
      wide
      [heading]="'rolesPage.createTitle' | t"
      [description]="'rolesPage.createDescription' | t"
      [submitLabel]="'rolesPage.create' | t"
      [busy]="roles().busy()"
      [blocked]="!name() || problem() !== null"
      (dismissed)="closeDialog()()"
      (confirmed)="create()"
    >
      <div class="roles-presets" role="radiogroup" [attr.aria-label]="'rolesPage.createTitle' | t">
        @for (option of presets; track option.value) {
          <label class="roles-preset" [class.roles-preset--selected]="preset() === option.value">
            <input
              type="radio"
              name="role-preset"
              [value]="option.value"
              [checked]="preset() === option.value"
              (change)="preset.set(option.value)"
            />
            <strong>{{ "rolesPage." + option.key | t }}</strong>
            <span>{{ "rolesPage." + option.key + "Description" | t }}</span>
          </label>
        }
      </div>
      <app-role-name-field [problem]="problem()" [(value)]="name" />
      @if (error(); as message) {
        <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
      }
    </app-role-dialog-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateRoleDialog extends RoleCreatingDialog {
  protected readonly presets = PRESETS;
  protected readonly preset = signal<RolePreset>("guest");
  protected readonly name = signal("");
  protected readonly problem = computed(() => roleNameProblem(this.name(), this.taken));

  protected create(): void {
    void this.createRole(this.name(), presetDefinition(this.preset()), []);
  }
}
