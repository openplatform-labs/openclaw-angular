import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";

/** The name of a setting in the config file: `<app-role-raw-id>sandbox</app-role-raw-id>`. */
@Component({
  selector: "app-role-raw-id",
  template: `<code class="roles-raw"><ng-content /></code>`,
  styleUrl: "../styles/role-notes.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleRawId {}
