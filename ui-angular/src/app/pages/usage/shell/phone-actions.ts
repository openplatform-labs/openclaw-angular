import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import download from "@carbon/icons/es/download/16.js";
import more from "@carbon/icons/es/overflow-menu--horizontal/16.js";
import renew from "@carbon/icons/es/renew/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { FloatingHeaderActions } from "../../../shared/settings-kit/floating-header-actions";
import { IconButton } from "../../../shared/ui/icon-button";
import { Spinner } from "../../../shared/ui/spinner";
import { UsagePageStore } from "../state/usage-page.store";
import { exportItems } from "./export-items";

/** Refresh and the exports, in the header of a phone. */
@Component({
  selector: "app-usage-phone-actions",
  imports: [FloatingHeaderActions, IconButton, Menu, MenuTrigger, Spinner, TranslatePipe],
  template: `
    <app-floating-header-actions>
      <button
        appIconButton
        appMenuTriggerFocus="trigger"
        class="usage-phone-actions__trigger"
        [size]="36"
        [icon]="busy() ? undefined : more"
        [label]="'usage.moreActions' | t"
        [attr.aria-busy]="busy() ? 'true' : null"
        [appMenuTrigger]="menu"
      >
        <app-spinner [size]="16" />
      </button>
      <app-menu
        #menu
        panelClass="usage-phone-actions"
        placement="bottom-end"
        [label]="'usage.moreActions' | t"
        [items]="items"
      />
    </app-floating-header-actions>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsagePhoneActions {
  private readonly store = inject(UsagePageStore);
  protected readonly more = more;
  protected readonly busy = computed(
    () => this.store.exporting() || this.store.manualRefreshPending(),
  );

  protected readonly items = computed((): MenuItem[] => {
    const refreshing = this.store.manualRefreshPending();
    return [
      {
        id: "refresh",
        label: t("common.refresh"),
        icon: renew,
        disabled: this.store.loading() || refreshing,
        focusableWhenDisabled: refreshing,
        attributes: { "aria-busy": refreshing ? "true" : undefined },
        onSelect: () => void this.store.refresh(),
      },
      ...exportItems(this.store, download),
    ];
  });
}
