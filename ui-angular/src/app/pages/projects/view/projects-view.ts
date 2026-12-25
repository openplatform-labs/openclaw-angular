import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { titleForRoute } from "@ui/app-navigation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { HubPageHeader } from "../../../shared/settings-kit/hub-page-header";
import { RetryAction } from "../../../shared/settings-kit/links";
import { mediaQuery, NARROW } from "../../../shared/settings-kit/media-query";
import { SettingsPage, SettingsWorkspace } from "../../../shared/settings-kit/settings-page";
import { Button } from "../../../shared/ui/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { brandIcon, iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SearchField } from "../../../shared/ui/search-field";
import { injectSessionHub, SessionHub, SessionSkeletonRows } from "../../sessions/hub";
import { ProjectsState } from "../state/projects-state.service";
import { ProjectBrowserDialog } from "./project-browser-dialog";
import { ProjectDetailsDialog } from "./project-details-dialog";
import { ProjectRow } from "./project-row";

/** The repositories and agent workspaces that sessions can work in. */
@Component({
  selector: "openclaw-projects-page",
  imports: [
    Button,
    HubPageHeader,
    IconDirective,
    InlineAlert,
    Menu,
    MenuTrigger,
    ProjectBrowserDialog,
    ProjectDetailsDialog,
    ProjectRow,
    RetryAction,
    SearchField,
    SessionHub,
    SessionSkeletonRows,
    SettingsPage,
    SettingsWorkspace,
    TranslatePipe,
  ],
  templateUrl: "./projects-view.html",
  styles: `
    openclaw-projects-page {
      display: block;
      min-width: 0;
    }

    .projects-register > .content > svg:last-child:not(:first-child) {
      width: 14px;
      height: 14px;
      margin-inline-start: -2px;
      opacity: 0.8;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectsView {
  protected readonly state = inject(ProjectsState);
  protected readonly hub = injectSessionHub("projects");
  protected readonly phone = mediaQuery(NARROW);
  protected readonly title = computed(() => titleForRoute("projects", t));
  protected readonly icons = { add: iconFor("plus"), open: iconFor("chevronDown") };
  protected readonly registerItems = computed((): readonly MenuItem[] => [
    { id: "browse", label: t("projectsPage.registerBrowse"), icon: iconFor("folder") },
    ...(this.state.canClone()
      ? [{ id: "clone", label: t("projectsPage.registerClone"), icon: brandIcon("github") }]
      : []),
  ]);

  protected register(id: string): void {
    if (id === "browse") {
      this.state.openBrowser();
    } else {
      void this.state.cloneFromGitHub();
    }
  }
}
