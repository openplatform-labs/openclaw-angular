import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import download from "@carbon/icons/es/download/16.js";
import filter from "@carbon/icons/es/filter/16.js";
import more from "@carbon/icons/es/overflow-menu--horizontal/16.js";
import renew from "@carbon/icons/es/renew/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { LOG_LEVELS } from "@ui/pages/logs/log-lines.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { FloatingHeaderActions } from "../../../shared/settings-kit/floating-header-actions";
import { mediaQuery, NARROW } from "../../../shared/settings-kit/media-query";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { SearchField } from "../../../shared/ui/search-field";
import { Switch } from "../../../shared/ui/switch";
import { LogsStore } from "../state/logs.store";

/** Search, levels and following, and on a phone also what the header has on a wide page. */
@Component({
  selector: "app-logs-toolbar",
  imports: [
    Button,
    FloatingHeaderActions,
    IconButton,
    Menu,
    MenuTrigger,
    SearchField,
    Switch,
    TranslatePipe,
  ],
  template: `
    <app-search-field
      class="search"
      [label]="'gatewayLogs.searchPlaceholder' | t"
      [query]="store.filterText()"
      (queryChange)="store.setFilterText($event)"
    />
    @if (phone()) {
      <button
        appIconButton
        class="levels"
        [size]="36"
        [icon]="filterIcon"
        [label]="store.levelsName()"
        [class.active]="store.levelsFiltered()"
        [appMenuTrigger]="levels"
      ></button>
    } @else {
      <button
        appButton
        type="button"
        kind="tertiary"
        size="md"
        class="levels"
        [icon]="filterIcon"
        [title]="store.levelsName()"
        [class.active]="store.levelsFiltered()"
        [attr.aria-label]="store.levelsName()"
        [appMenuTrigger]="levels"
      >
        <span class="levels__label">{{ store.levelsLabel() }}</span>
      </button>
    }
    <app-menu
      #levels
      panelClass="logs-levels"
      placement="bottom-end"
      [label]="store.levelsName()"
      [items]="levelItems()"
      (itemSelect)="$event.preventDefault()"
    />
    <span class="follow">
      <span aria-hidden="true" (click)="follow.click()">{{ "gatewayLogs.autoFollow" | t }}</span>
      <app-switch
        #follow
        [label]="'gatewayLogs.autoFollow' | t"
        [checked]="store.autoFollow()"
        (checkedChange)="store.setAutoFollow($event)"
      />
    </span>
    @if (phone()) {
      <app-floating-header-actions>
        <button
          appIconButton
          appMenuTriggerFocus="trigger"
          [size]="36"
          [icon]="more"
          [label]="'gatewayLogs.moreActions' | t"
          [appMenuTrigger]="actions"
        ></button>
        <app-menu
          #actions
          panelClass="logs-actions"
          placement="bottom-end"
          [label]="'gatewayLogs.moreActions' | t"
          [items]="actionItems()"
        />
      </app-floating-header-actions>
    }
  `,
  styleUrl: "./logs-toolbar.css",
  host: { class: "logs-toolbar" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogsToolbar {
  protected readonly store = inject(LogsStore);
  protected readonly phone = mediaQuery(NARROW);
  protected readonly filterIcon = filter;
  protected readonly more = more;

  protected readonly levelItems = computed((): MenuItem[] =>
    LOG_LEVELS.map((level) => ({
      id: level,
      label: level,
      class: "logs-levels__item",
      type: "checkbox",
      checked: this.store.levelFilters()[level],
      closeOnSelect: false,
      onSelect: () => this.store.toggleLevel(level),
    })),
  );
  protected readonly actionItems = computed((): MenuItem[] => [
    {
      id: "refresh",
      label: t(this.store.loading() ? "common.loading" : "common.refresh"),
      icon: renew,
      disabled: !this.store.connected() || this.store.pending(),
      onSelect: () => void this.store.refresh(),
    },
    {
      id: "export",
      label: this.store.exportLabel(),
      icon: download,
      disabled: !this.store.canExport(),
      onSelect: () => this.store.exportRows(),
    },
  ]);
}
