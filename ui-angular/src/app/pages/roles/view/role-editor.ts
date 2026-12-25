import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { projectAgents } from "@ui/lib/reactive/domain-capabilities.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { participantTools, type RoleDefinition } from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsPageHeader } from "../../../shared/settings-kit/settings-page";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { createRoleDraft } from "../state/role-draft";
import type { RolesState } from "../state/roles.state";
import { RoleInvitedSection } from "./role-invited-section";
import { RolePerson } from "./role-person";
import { RoleRawId } from "./role-raw-id";
import { RoleSaveBar } from "./role-save-bar";
import { RoleScopesSection } from "./role-scopes-section";
import { RoleSessionsSection } from "./role-sessions-section";
import { RoleSummary } from "./role-summary";

/** Everything about one role. Changes wait for Save, because it reconnects the people with the role. */
@Component({
  selector: "app-role-editor",
  imports: [
    CdsButton,
    IconDirective,
    InlineAlert,
    RoleInvitedSection,
    RolePerson,
    RoleRawId,
    RoleSaveBar,
    RoleScopesSection,
    RoleSessionsSection,
    RoleSummary,
    SettingsEmpty,
    SettingsPageHeader,
    SettingsRow,
    SettingsSection,
    TranslatePipe,
  ],
  templateUrl: "./role-editor.html",
  styleUrl: "../styles/role-editor.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "roles-editor" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleEditor {
  readonly roles = input.required<RolesState>();
  readonly name = input.required<string>();
  /** As it is saved. */
  readonly definition = input.required<RoleDefinition>();
  readonly back = output();
  readonly duplicate = output();
  readonly assign = output();
  readonly remove = output();

  protected readonly icons = iconData;
  private readonly agents = projectAgents(inject(APPLICATION_CONTEXT).agents);
  protected readonly draft = createRoleDraft(this.roles, this.name, this.definition);
  protected readonly editable = computed(() => this.roles().editable());
  protected readonly people = computed(() => this.roles().people().get(this.name()) ?? []);
  protected readonly savedTools = computed(() => participantTools(this.definition()));
  protected readonly isDefault = computed(() => this.roles().catalog().defaultRole === this.name());
  protected readonly agentName = computed(() => {
    const names = new Map<string, string>();
    for (const agent of this.agents.read().agentsList?.agents ?? []) {
      if (!names.has(agent.id)) {
        names.set(agent.id, agent.identity?.name ?? agent.name ?? agent.id);
      }
    }
    return (id: string) => names.get(id) ?? id;
  });
  protected readonly deletion = computed(() => {
    if (this.isDefault()) return t("rolesPage.deleteDefault");
    const people = this.people().length;
    return people
      ? t("rolesPage.deletePeople", { count: String(people) })
      : t("rolesPage.deleteNobody");
  });
}
