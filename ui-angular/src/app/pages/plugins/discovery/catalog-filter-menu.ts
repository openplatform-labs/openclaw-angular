import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import { mobileNavLayoutMediaQuery } from "@ui/app/mobile-nav-layout.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, MenuBody, type MenuEntry, type MenuItem } from "../../../shared/floating/menu";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { mediaQuery } from "../../../shared/settings-kit/media-query";
import { HeaderSearch } from "../../../shared/ui/header-search";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { CAPABILITY_FAMILY_ICONS } from "../parts/capability-icons";
import type { PluginCapabilityOption, PluginCatalogFilters } from "../state/catalog-filters";

registerEnglishCatalog(registerPluginManagementEnglish);

const CAPABILITY = "capability:";

/** The filters of the plugin catalog behind one button: what a plugin provides, and official only. */
@Component({
  selector: "app-plugin-catalog-filter-menu",
  imports: [HeaderSearch, IconButton, Menu, MenuBody, MenuHeading, MenuTrigger, TranslatePipe],
  template: `
    <button
      appIconButton
      class="plugin-filter-menu__trigger"
      [size]="36"
      [icon]="icons.filter"
      [label]="filters().label()"
      [appMenuTrigger]="menu"
    ></button>
    @if (filters().count(); as count) {
      <span class="plugin-filter-menu__count" aria-hidden="true">{{ count }}</span>
    }
    <app-menu
      #menu
      panelClass="plugin-filter-menu"
      placement="bottom-end"
      transient
      [label]="filters().label()"
      [items]="items"
      (beforeShow)="filters().open()"
      (itemSelect)="select($event.detail.id)"
    >
      <ng-template appMenuBody>
        <app-menu-heading [label]="'pluginsPage.filters.capabilities' | t">
          <span class="oc-menu-heading__value">{{ "pluginsPage.filters.matchAll" | t }}</span>
        </app-menu-heading>
        <app-header-search
          [label]="'pluginsPage.filters.searchCapabilities' | t"
          [query]="filters().query()"
          [initialFocus]="phone() ? undefined : 'menu'"
          (queryChange)="filters().setQuery($event)"
        />
      </ng-template>
    </app-menu>
    <ng-template #nothing>
      <div class="oc-menu-item plugin-filter-menu__empty" role="status">
        {{ filters().emptyText() }}
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      flex: none;
    }

    .plugin-filter-menu__count {
      position: absolute;
      inset-block-start: -3px;
      inset-inline-end: -3px;
      min-width: 16px;
      padding: 0 5px;
      border-radius: var(--radius-full);
      background: var(--accent);
      color: var(--accent-foreground);
      font-size: 10px;
      font-weight: 700;
      line-height: 16px;
      text-align: center;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }

    .plugin-filter-menu__empty {
      color: var(--muted);
      cursor: default;
    }

    @media (forced-colors: active) {
      .plugin-filter-menu__count {
        border: 1px solid CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCatalogFilterMenu {
  readonly filters = input.required<PluginCatalogFilters>();

  private readonly nothing = viewChild.required<TemplateRef<unknown>>("nothing");
  protected readonly icons = { filter: iconFor("listFilter") };
  /** The keyboard of a phone would cover the filters. */
  protected readonly phone = mediaQuery(mobileNavLayoutMediaQuery());

  protected readonly items = computed((): readonly MenuEntry[] => {
    const filters = this.filters();
    const { pinned, rest } = filters.capabilities();
    return [
      {
        kind: "group",
        id: "capabilities",
        label: t("pluginsPage.filters.capabilities"),
        items:
          filters.emptyText() !== null
            ? [{ kind: "content", id: "capabilities-empty", content: this.nothing() }]
            : [
                ...pinned.map(capabilityItem),
                ...(pinned.length > 0 && rest.length > 0
                  ? [{ kind: "separator", id: "capabilities-pinned-end" } as const]
                  : []),
                ...rest.map(capabilityItem),
              ],
      },
      { kind: "separator", id: "capabilities-end" },
      {
        id: "official",
        label: t("pluginsPage.filters.officialOnly"),
        type: "checkbox",
        checked: filters.officialOnly(),
        closeOnSelect: false,
        icon: iconFor("badgeCheck"),
      },
      { kind: "separator", id: "official-end" },
      {
        id: "clear",
        label: t("pluginsPage.filters.clear"),
        disabled: !filters.canClear(),
        focusableWhenDisabled: true,
        closeOnSelect: false,
        icon: iconFor("x"),
      },
    ];
  });

  protected select(id: string): void {
    const filters = this.filters();
    if (id === "official") {
      filters.toggleOfficial();
    } else if (id === "clear") {
      filters.clear();
    } else if (id.startsWith(CAPABILITY)) {
      filters.toggleCapability(id.slice(CAPABILITY.length));
    }
  }
}

const capabilityItem = ({ slug, label, family, checked }: PluginCapabilityOption): MenuItem => ({
  id: `${CAPABILITY}${slug}`,
  label,
  type: "checkbox",
  checked,
  closeOnSelect: false,
  ...(family ? { icon: CAPABILITY_FAMILY_ICONS[family] } : {}),
});
