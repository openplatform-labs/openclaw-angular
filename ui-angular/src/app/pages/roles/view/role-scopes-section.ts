import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { ADMIN_SCOPE } from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { Checkbox } from "../../../shared/ui/checkbox";
import { type RoleDraft, toggled } from "../state/role-draft";
import { RoleRawId } from "./role-raw-id";

const SCOPES = [
  ["operator.sessions.read", "sessionsRead"],
  ["operator.sessions.write", "sessionsWrite"],
  ["operator.questions", "questions"],
  ["operator.approvals", "approvals"],
  ["operator.talk", "talk"],
  ["operator.read", "read"],
  ["operator.write", "write"],
  ["operator.cron", "cron"],
  ["operator.pairing", "pairing"],
  ["operator.talk.secrets", "talkSecrets"],
  ["operator.session-share.read", "shareRead"],
  ["operator.session-share.steer", "shareSteer"],
  [ADMIN_SCOPE, "admin"],
] as const;

/** What the role may do on the Gateway. The whole row switches a permission. */
@Component({
  selector: "app-role-scopes-section",
  imports: [Checkbox, IconDirective, RoleRawId, SettingsSection, TranslatePipe],
  template: `
    <app-settings-section
      [heading]="'rolesPage.scopesHeading' | t"
      [description]="'rolesPage.scopesDescription' | t"
    >
      @if (missing()) {
        <span data-section-notice class="roles-error roles-error--section" role="alert">{{
          "rolesPage.issueNoScopes" | t
        }}</span>
      }
      @for (row of rows(); track row.scope) {
        <div
          class="settings-row roles-scope"
          [class.roles-scope--danger]="row.admin && row.on"
          [id]="'role.scopes.' + row.key"
        >
          <app-checkbox
            [checked]="row.on"
            [disabled]="!editable()"
            (checkedChange)="setScope(row.scope, $event)"
          >
            <span class="settings-row__text">
              <span class="settings-row__title" [id]="'role.scopes.' + row.key + '-title'"
                >{{ "rolesScopes." + row.key + ".label" | t }}
                <app-role-raw-id>{{ row.scope }}</app-role-raw-id></span
              >
              <span class="settings-row__desc">{{
                "rolesScopes." + row.key + ".description" | t
              }}</span>
              @if (row.admin && row.on) {
                <span class="roles-warning"
                  ><svg [appIcon]="warning"></svg
                  ><span>{{ "rolesPage.adminWarning" | t }}</span></span
                >
              }
            </span>
          </app-checkbox>
        </div>
      }
    </app-settings-section>
  `,
  styleUrls: ["../styles/role-notes.css", "../styles/role-checks.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleScopesSection {
  readonly draft = input.required<RoleDraft>();
  readonly editable = input.required<boolean>();

  protected readonly warning = iconData.alertTriangle;
  protected readonly missing = computed(() => this.draft().issues().includes("noScopes"));
  protected readonly rows = computed(() => {
    const { scopes } = this.draft().view();
    return SCOPES.map(([scope, key]) => ({
      scope,
      key,
      admin: scope === ADMIN_SCOPE,
      on: scopes.includes(scope),
    }));
  });

  protected setScope(scope: string, on: boolean): void {
    this.draft().edit((role) => {
      role.scopes = toggled(role.scopes, scope, on);
    });
  }
}
