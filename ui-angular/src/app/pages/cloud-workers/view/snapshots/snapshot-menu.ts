import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import overflow from "@carbon/icons/es/overflow-menu--horizontal/16.js";
import type { SnapshotImage } from "@ui/pages/cloud-workers/cloud-worker-environment-model.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { Menu, type MenuItem } from "../../../../shared/floating/menu";
import { MenuTrigger } from "../../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../../shared/ui/icon-button";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";

/** What can be done with one snapshot. Draws nothing when that is nothing. */
@Component({
  selector: "app-cloud-snapshot-menu",
  imports: [IconButton, Menu, MenuTrigger, TranslatePipe],
  template: `
    @if (actions().length > 0) {
      <button
        appIconButton
        [id]="'cloud-environment-actions-' + image().profileKey"
        [size]="32"
        [icon]="more"
        [label]="'cloudWorkersPage.environments.actions' | t"
        [appMenuTrigger]="menu"
      ></button>
      <app-menu
        #menu
        placement="bottom-end"
        [label]="'cloudWorkersPage.environments.actions' | t"
        [items]="items()"
        (itemSelect)="run($event.detail.id)"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SnapshotMenu {
  readonly image = input.required<SnapshotImage>();

  protected readonly more = overflow;
  private readonly state = inject(CloudEnvironmentsState);
  protected readonly actions = computed(() => this.state.snapshotActions(this.image()));
  protected readonly items = computed(() =>
    this.actions().map(({ id, label, disabled, reason }): MenuItem => ({
      id,
      label,
      disabled,
      title: reason,
      focusableWhenDisabled: reason !== undefined,
      variant: id === "delete" ? "danger" : undefined,
    })),
  );

  protected run(id: string): void {
    const action = this.actions().find((candidate) => candidate.id === id);
    if (action && !action.disabled) {
      void this.state.runSnapshotAction(this.image(), action.id);
    }
  }
}
