import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionOwnerOption } from "@ui/lib/session-owner.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { MenuEntry, MenuItem } from "../../../shared/floating/menu-types";
import { SessionOwnerAvatar, SessionOwnerChip } from "../../../shared/identity/session-owner-chip";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerSessionMenuEnglish);

/** An owner in a menu, with the picture. */
@Component({
  selector: "app-sidebar-owner-label",
  imports: [SessionOwnerChip],
  template: `
    <span class="row session-menu__label">
      @if (owner(); as owner) {
        <openclaw-session-owner-chip size="row" attribution="owned" [owner]="owner" />
      }
      <span class="session-menu__text">{{ label() }}</span>
    </span>
  `,
  styleUrl: "./styles/owner-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarOwnerLabel {
  readonly label = input.required<string>();
  readonly owner = input<SessionOwnerOption>();
}

/** The row that opens the list of owners, with the chosen one or how many there are. */
@Component({
  selector: "app-sidebar-owner-selection",
  imports: [IconDirective, SessionOwnerAvatar, TranslatePipe],
  template: `
    <span class="session-menu__text">{{ "sessionsView.specificOwner" | t }}</span>
    <span class="session-menu__shortcut sidebar-session-owner-selection" aria-hidden="true">
      @if (selected(); as owner) {
        <openclaw-session-owner-avatar [owner]="owner" />
        <span class="sidebar-session-owner-selection__name">{{ owner.label ?? owner.id }}</span>
      } @else {
        <span class="sidebar-session-owner-count">{{ owners().length }}</span>
      }
    </span>
    @if (compact()) {
      <span class="oc-menu-item__submenu-icon" aria-hidden="true">
        <svg [appIcon]="chevron"></svg>
      </span>
    }
  `,
  styleUrl: "./styles/owner-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarOwnerSelection {
  readonly owners = input.required<readonly SessionOwnerOption[]>();
  readonly ownerFilterId = input.required<string | null>();
  /** The list opens in place of the menu, so the arrow of a submenu is missing. */
  readonly compact = input(false);

  protected readonly chevron = iconFor("chevronRight");
  protected readonly selected = computed(() =>
    this.owners().find(({ id }) => id === this.ownerFilterId()),
  );
}

export function SidebarMenuRadioItem(params: {
  value: string;
  checked: boolean;
  label: string;
  owner?: SessionOwnerOption;
}): MenuItem {
  const { value, checked, label, owner } = params;
  return {
    id: value,
    label,
    type: "radio",
    checked,
    class: "sidebar-session-sort-menu__item",
    content: { component: SidebarOwnerLabel, inputs: { label, owner } },
  };
}

export function SidebarOwnerOptions(params: {
  owners: readonly SessionOwnerOption[];
  ownerFilterId: string | null;
  selfOwnerId: string | null;
}): MenuItem[] {
  return params.owners.map((owner) => {
    const name = owner.label ?? owner.id;
    return SidebarMenuRadioItem({
      value: `owner:${owner.id}`,
      checked: params.ownerFilterId === owner.id,
      label: owner.id === params.selfOwnerId ? t("sessionsView.ownerYou", { name }) : name,
      owner,
    });
  });
}

/** The part of a menu that chooses whose sessions a list shows. Ids: `owner:<id>`, `involving-me`. */
export function SidebarOwnerFilter(params: {
  owners: readonly SessionOwnerOption[];
  ownerFilterId: string | null;
  involvingMe: boolean;
  selfOwnerId: string | null;
  compact: boolean;
}): MenuEntry[] {
  const { owners, ownerFilterId, involvingMe, compact } = params;
  if (owners.length === 0 && ownerFilterId === null && !involvingMe) {
    return [];
  }
  const selected = owners.find(({ id }) => id === ownerFilterId);
  return [
    { kind: "separator", id: "owner-separator" },
    { kind: "heading", id: "owner-heading", label: t("sessionsView.owners") },
    SidebarMenuRadioItem({
      value: "owner:",
      checked: ownerFilterId === null && !involvingMe,
      label: t("sessionsView.allOwners"),
    }),
    SidebarMenuRadioItem({
      value: "involving-me",
      checked: involvingMe,
      label: t("sessionsView.involvingMe"),
    }),
    ...(owners.length > 0
      ? [
          {
            id: compact ? "compact:open-specific-owner" : "specific-owner",
            label: selected
              ? t("sessionsView.specificOwnerSelected", { name: selected.label ?? selected.id })
              : t("sessionsView.specificOwnerAvailable", { count: String(owners.length) }),
            class:
              "sidebar-session-sort-menu__item sidebar-session-owner-submenu sidebar-session-choice-submenu",
            closeOnSelect: false,
            children: compact ? undefined : SidebarOwnerOptions(params),
            content: {
              component: SidebarOwnerSelection,
              inputs: { owners, ownerFilterId, compact },
            },
          },
        ]
      : []),
  ];
}
