import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { PlaceBrowserPanel } from "../../../shared/session-actions/views/place-browser-panel";
import { createPlaceBrowser } from "../../new-session/places/place-browser";
import { ProjectsState } from "../state/projects-state.service";

/** Chooses a folder on the gateway's computer to register as a project. */
@Component({
  selector: "app-project-browser-dialog",
  imports: [DialogHeader, ModalDialog, PlaceBrowserPanel, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      width="560px"
      [label]="'projectsPage.browseTitle' | t"
      [initialFocus]="pathField"
      (modalCancel)="cancel($event)"
    >
      <div class="oc-dialog projects-browse">
        <openclaw-dialog-header [title]="'projectsPage.browseTitle' | t" [closable]="false" />
        <div class="oc-dialog__body">
          <openclaw-place-browser
            [model]="browser"
            [placeholder]="'projectsPage.browseLabel' | t"
          />
        </div>
      </div>
    </openclaw-modal-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectBrowserDialog {
  private readonly state = inject(ProjectsState);
  private readonly panel = viewChild.required<PlaceBrowserPanel, ElementRef<HTMLElement>>(
    PlaceBrowserPanel,
    { read: ElementRef },
  );
  protected readonly pathField = () => this.panel().nativeElement.querySelector("input");
  protected readonly browser = createPlaceBrowser(() => ({
    browser: this.state.browser(),
    id: "projects-place-browser",
    label: t("projectsPage.browseLabel"),
    registerProjectPath: null,
    registeringProject: this.state.operation() === "register",
    onBack: () => this.state.closeBrowser(),
    onRegisterProject: () => undefined,
    onClose: () => this.state.closeBrowser(),
    onApplyFolder: (path) => void this.state.registerFolder(path),
  }));

  protected cancel(event: Event): void {
    event.preventDefault();
    this.state.closeBrowser();
  }
}
