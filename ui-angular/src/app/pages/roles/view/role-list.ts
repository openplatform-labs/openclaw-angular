import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { settingsDraftFor } from "@ui/lib/config/settings-drafts.ts";
import { projectAgents } from "@ui/lib/reactive/domain-capabilities.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { buildDefaultRole, isAdminRole } from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsEmpty, SettingsValue } from "../../../shared/settings-kit/settings-status";
import type { RolesState } from "../state/roles.state";
import { roleFacts } from "./role-facts";
import { RoleFacepile } from "./role-person";

/** Who gets which role by default, and every role there is. */
@Component({
  selector: "app-role-list",
  imports: [
    CdsButton,
    CdsTag,
    RoleFacepile,
    SettingsEmpty,
    SettingsNavRow,
    SettingsRow,
    SettingsSection,
    SettingsSelect,
    SettingsValue,
    TranslatePipe,
  ],
  templateUrl: "./role-list.html",
  styleUrl: "../styles/role-list.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "roles-list" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleList {
  readonly roles = input.required<RolesState>();
  readonly openRole = output<string>();
  readonly create = output();
  /** Nobody has a default role yet: first settle who stays an administrator. */
  readonly enableDefault = output<string>();

  private readonly agents = projectAgents(inject(APPLICATION_CONTEXT).agents);
  /** What was chosen, while it is being saved. */
  private readonly choosing = signal<string | null>(null);

  protected readonly catalog = computed(() => this.roles().catalog());
  protected readonly defaultRole = computed(() => this.catalog().defaultRole ?? "");
  protected readonly shownDefault = computed(() => this.choosing() ?? this.defaultRole());
  protected readonly defaultOptions = computed(() => [
    ...(this.defaultRole() ? [] : [{ value: "", label: t("rolesPage.defaultRoleNone") }]),
    ...this.catalog().roles.map(({ name }) => ({ value: name, label: name })),
  ]);
  protected readonly mappings = computed(() =>
    String(Object.keys(this.catalog().githubMappings).length),
  );
  protected readonly rows = computed(() => {
    const agentCount = this.agents.read().agentsList?.agents.length ?? 0;
    const { edits } = this.roles().drafts();
    return this.catalog().roles.map(({ name, definition }) => ({
      name,
      admin: isAdminRole(definition),
      facts: settingsDraftFor(edits, name)
        ? t("rolesPage.unsaved")
        : roleFacts(definition, agentCount),
      people: this.roles().people().get(name) ?? [],
    }));
  });

  protected readonly chooseDefault = (name: string): boolean => {
    const previous = this.defaultRole();
    if (!name || name === previous) return false;
    if (!previous) {
      this.enableDefault.emit(name);
      return false;
    }
    void this.saveDefault(name);
    return true;
  };

  private async saveDefault(name: string): Promise<void> {
    this.choosing.set(name);
    await this.roles().patch(
      (base) => buildDefaultRole(base, name),
      "Set default role " + name,
      t("rolesPage.saved"),
    );
    this.choosing.set(null);
  }
}
