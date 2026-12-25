import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsValue } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { type ProjectRecord, ProjectsState } from "../state/projects-state.service";
import { ProjectRoleRow } from "./project-role-row";

const typeOf = ({ source }: ProjectRecord) =>
  source === "workspace"
    ? t("projectsPage.typeWorkspace")
    : source === "cloned"
      ? t("projectsPage.typeClone")
      : t("projectsPage.typeCheckout");

/** Where a project comes from and which roles may use it. */
@Component({
  selector: "app-project-details-dialog",
  imports: [
    Button,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    ProjectRoleRow,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsValue,
    TranslatePipe,
  ],
  templateUrl: "./project-details-dialog.html",
  styles: `
    .note {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.5;
    }

    app-settings-value {
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDetailsDialog {
  readonly project = input.required<ProjectRecord>();

  protected readonly state = inject(ProjectsState);
  protected readonly changeable = computed(
    () => this.state.canAdmin() && this.project().source !== "workspace",
  );
  protected readonly access = computed(() => this.state.accessOf(this.project()));
  protected readonly facts = computed(() => {
    const project = this.project();
    return [
      { label: t("projectsPage.sourceType"), value: typeOf(project) },
      { label: t("projectsPage.sourceRepository"), value: project.repositoryIdentity },
      { label: t("projectsPage.sourceOrigin"), value: project.originUrl, mono: true },
      { label: t("projectsPage.sourceLocation"), value: project.repoRoot, mono: true },
      { label: t("projectsPage.sourceAgent"), value: project.agentId },
      { label: t("projectsPage.sourceId"), value: project.id, mono: true },
    ].filter((fact) => fact.value);
  });
  protected readonly removing = computed(() => this.state.operation() === "remove");
  protected readonly renaming = computed(() => this.state.renamingId() !== null);

  protected cancel(event: Event): void {
    event.preventDefault();
    this.state.select(null);
  }
}
