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
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { HubPageHeader } from "../../../shared/settings-kit/hub-page-header";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsPage, SettingsWorkspace } from "../../../shared/settings-kit/settings-page";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { injectSessionHub, SessionHub, SessionSkeletonRows } from "../../sessions/hub";
import { WorktreesState } from "../state/worktrees-state.service";
import { WorktreeCreateForm } from "./worktree-create-form";
import { WorktreeRow } from "./worktree-row";

/** The managed worktrees of all repositories: clean up, restore, add. */
@Component({
  selector: "openclaw-worktrees-page",
  imports: [
    Button,
    HubPageHeader,
    IconDirective,
    InlineAlert,
    RetryAction,
    SessionHub,
    SessionSkeletonRows,
    SettingsPage,
    SettingsWorkspace,
    TranslatePipe,
    WorktreeCreateForm,
    WorktreeRow,
  ],
  templateUrl: "./worktrees-view.html",
  styles: `
    openclaw-worktrees-page {
      display: block;
      min-width: 0;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorktreesView {
  protected readonly state = inject(WorktreesState);
  protected readonly hub = injectSessionHub("worktrees");
  protected readonly icons = { add: iconFor("plus"), empty: iconFor("gitBranch") };
  protected readonly title = computed(() => titleForRoute("worktrees", t));
  protected readonly adminOnly = computed(() =>
    this.state.canAdmin() ? null : t("worktrees.adminRequiredTooltip"),
  );
}
