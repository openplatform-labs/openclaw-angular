import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { isMobileNavLayout, mobileNavLayoutMediaQuery } from "@ui/app/mobile-nav-layout.ts";
import { sameSidebarPresentation } from "@ui/components/sidebar-projection-cache.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SessionOwnerOption } from "@ui/lib/session-owner.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createMediaQuery } from "../../../shared/content/platform";
import { SessionOwnerAvatar } from "../../../shared/identity/session-owner-chip";
import { PickerLeading, type PickerOption } from "../../../shared/select/picker-types";
import { SelectPicker } from "../../../shared/select/select-picker";
import { ownerReader, type SessionListHost } from "./session-list-host";

type OwnerChoice = PickerOption & { readonly owner?: SessionOwnerOption };

/**
 * The title of the session list. Where sessions have several owners it chooses whose are shown:
 * all, those that involve the user, or those of one person.
 */
@Component({
  selector: "app-sidebar-owner-picker",
  imports: [PickerLeading, SelectPicker, SessionOwnerAvatar, TranslatePipe],
  template: `
    @if (shown()) {
      @for (sheet of [mobile()]; track sheet) {
        <openclaw-select-picker
          class="sidebar-session-owner-filter"
          triggerId="sidebar-session-owner-title"
          searchable="always"
          [sheet]="sheet"
          [showOptionTooltips]="false"
          [label]="'sessionsView.owners' | t"
          [value]="value()"
          [options]="options()"
          [disabled]="filter().cached"
          (valueChange)="choose($event)"
        >
          <ng-template [appPickerLeading]="options()" let-option>
            @if (option.owner; as owner) {
              <openclaw-session-owner-avatar [owner]="owner" />
            }
          </ng-template>
        </openclaw-select-picker>
      }
    } @else {
      <span class="sidebar-panel-header__title">{{ "chat.sidebar.threads" | t }}</span>
    }
  `,
  styleUrl: "./styles/owner-picker.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarOwnerPicker {
  readonly host = input.required<SessionListHost>();

  protected readonly mobile = createMediaQuery(mobileNavLayoutMediaQuery(), isMobileNavLayout());
  private readonly read = ownerReader(this.host, () => undefined);
  protected readonly filter = this.read(
    (owner) => ({
      cached: Boolean(owner.sidebarSnapshot),
      involvingMe: owner.sessionInvolvingMeFilterActive,
      ownerId: owner.sessionOwnerFilterId,
      owners: owner.sessionOwnershipVisibility.filters ? owner.sessionOwnerOptions : [],
      pending: owner.sessionOwnerFilterPending,
      selfId: owner.sidebarSnapshot?.footer?.id ?? owner.sessionOwnerSelfId,
    }),
    sameSidebarPresentation,
  );
  protected readonly shown = computed(() => {
    const { pending, owners, ownerId, involvingMe } = this.filter();
    return pending || owners.length > 0 || ownerId !== null || involvingMe;
  });
  protected readonly value = computed(() => {
    const { pending, involvingMe, ownerId } = this.filter();
    return pending ? "self" : involvingMe ? "involving-me" : ownerId ? `owner:${ownerId}` : "all";
  });
  protected readonly options = computed((): OwnerChoice[] => {
    const { pending, owners, ownerId, selfId } = this.filter();
    const mine = t("chat.sidebar.mySessions");
    return [
      ...(pending ? [{ value: "self", label: mine }] : []),
      { value: "all", label: t("sessionsView.allOwners") },
      { value: "involving-me", label: t("sessionsView.involvingMe") },
      ...owners.map((owner) => ({
        value: `owner:${owner.id}`,
        label: owner.id === selfId ? mine : (owner.label ?? owner.id),
        owner,
      })),
      // The chosen owner may have no session any more.
      ...(ownerId && !owners.some(({ id }) => id === ownerId)
        ? [{ value: `owner:${ownerId}`, label: ownerId === selfId ? mine : ownerId }]
        : []),
    ];
  });

  protected choose(value: string): void {
    if (value !== "self") {
      this.host().owner.setSessionOwnerFilter(
        value.startsWith("owner:") ? value.slice("owner:".length) : null,
        value === "involving-me",
      );
    }
  }
}
