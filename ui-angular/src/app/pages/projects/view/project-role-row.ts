import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import {
  type ProjectRecord,
  ProjectsState,
  type RoleProjectAccess,
} from "../state/projects-state.service";

const REASONS = {
  admin: "projectsPage.accessAdmin",
  write: "projectsPage.accessWrite",
  all: "projectsPage.accessAll",
  "no-sessions": "projectsPage.accessNoSessions",
  agents: "projectsPage.accessAgents",
} as const;

/** Whether a role may use a project, and why that is fixed when it is. */
@Component({
  selector: "app-project-role-row",
  imports: [SettingsToggleRow],
  template: `
    <app-settings-toggle-row
      [label]="access().role"
      [description]="reason()"
      [checked]="access().enabled"
      [disabled]="fixed()"
      [status]="saving() ? 'saving' : null"
      [accept]="change"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectRoleRow {
  readonly access = input.required<RoleProjectAccess>();
  readonly project = input.required<ProjectRecord>();

  protected readonly state = inject(ProjectsState);
  protected readonly reason = computed(() => {
    const { reason } = this.access();
    return reason && t(REASONS[reason]);
  });

  protected readonly saving = computed(() => this.state.savingRole() === this.access().role);
  protected readonly fixed = computed(
    () => this.access().reason !== null || !this.state.canEditAccess(),
  );

  /** The state shows the new value while it is saved, and the old one again when that fails. */
  protected readonly change = (enabled: boolean): boolean => {
    void this.state.setRoleAccess(this.access().role, this.project(), enabled);
    return false;
  };
}
