import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  isAdminRole,
  participantTools,
  type RoleDefinition,
} from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PERMISSION_KEYS } from "./role-facts";

/** What a role allows, in words: in the own sessions, and in those of other people. */
@Component({
  selector: "app-role-summary",
  imports: [TranslatePipe],
  template: `
    <div class="roles-summary__column">
      <h3>{{ "rolesPage.ownSessions" | t }}</h3>
      <ul>
        @if (canStart()) {
          <li>{{ "rolesPage.summaryStart" | t: { agents: agents() } }}</li>
        } @else {
          <li class="roles-summary__muted">{{ "rolesPage.summaryCannotStart" | t }}</li>
        }
        <li>
          {{
            (definition().sandbox === "required"
              ? "rolesPage.summarySandboxed"
              : "rolesPage.summaryInheritSandbox"
            ) | t
          }}
        </li>
        @if (admin()) {
          <li class="roles-summary__danger">{{ "rolesPage.summaryAdmin" | t }}</li>
        }
      </ul>
    </div>
    <div class="roles-summary__column">
      <h3>{{ "rolesPage.othersSessions" | t }}</h3>
      <ul>
        @for (line of others(); track line) {
          <li>{{ line }}</li>
        }
        @if (definition().sessions.others === "none") {
          <li class="roles-summary__muted">{{ "rolesPage.summaryNone" | t }}</li>
        }
        <li class="roles-summary__muted">{{ "rolesPage.summaryPrivate" | t }}</li>
      </ul>
    </div>
  `,
  styleUrl: "../styles/role-summary.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "roles-summary" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleSummary {
  readonly definition = input.required<RoleDefinition>();
  readonly agentName = input.required<(id: string) => string>();

  protected readonly admin = computed(() => isAdminRole(this.definition()));
  protected readonly canStart = computed(() =>
    this.definition().scopes.some((scope) =>
      ["operator.sessions.write", "operator.write", "operator.admin"].includes(scope),
    ),
  );
  protected readonly agents = computed(() => {
    const { agents } = this.definition();
    return agents === "*"
      ? t("rolesPage.summaryAnyAgent")
      : agents.map(this.agentName()).join(", ") || t("rolesPage.summaryNoAgents");
  });
  protected readonly others = computed((): string[] => {
    const { others, maxInvitedAccess } = this.definition().sessions;
    switch (others) {
      case "none":
        return [];
      case "invited":
        return [t("rolesPage.summaryInvited"), ...this.invitation()];
      case "view":
        return maxInvitedAccess
          ? [t("rolesPage.summaryReadAll"), ...this.invitation()]
          : [t("rolesPage.summaryView")];
      case "suggest":
        return [t("rolesPage.summarySuggest"), ...(maxInvitedAccess ? this.invitation() : [])];
      case "write":
        return [t("rolesPage.summaryWrite")];
      default:
        return [];
    }
  });

  private invitation(): string[] {
    const { maxInvitedAccess = "read", invitedPermission = "workspace" } =
      this.definition().sessions;
    const access = t("rolesPage.summaryInvitedAccess", {
      access: t("rolesOptions.access." + maxInvitedAccess + ".label"),
    });
    if (maxInvitedAccess !== "send") return [access];
    return [
      access,
      t("rolesPage.summaryInvitedTurns", {
        permission: t("rolesOptions.permission." + PERMISSION_KEYS[invitedPermission] + ".label"),
        count: String(participantTools(this.definition()).length),
      }),
    ];
  }
}
