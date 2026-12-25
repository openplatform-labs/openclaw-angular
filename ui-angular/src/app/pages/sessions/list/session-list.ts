import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { UNGROUPED_ID } from "@ui/lib/sessions/table-grouping.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { SessionsPageStore } from "../state";
import { PINNED_GROUP_ID } from "../state/sessions-list-projection";
import { CategoryDrop } from "./category-drop.directive";
import { SessionRow } from "./session-row";

/** The sessions in their groups. A session that is dragged onto a group moves into it. */
@Component({
  selector: "app-session-list",
  imports: [CategoryDrop, IconDirective, SessionRow, TranslatePipe],
  template: `
    @for (group of groups(); track group.id) {
      <section
        class="session-list__group"
        [attr.aria-label]="group.label ?? ('sessionsView.sessionList' | t)"
        [appCategoryDrop]="group.category"
      >
        @if (group.pinned) {
          <button
            type="button"
            class="session-list__heading session-list__disclosure"
            [attr.aria-expanded]="!group.collapsed"
            (click)="store.togglePinned()"
          >
            {{ group.label }}
            <svg [appIcon]="group.collapsed ? icons.closed : icons.open"></svg>
          </button>
        } @else if (group.label) {
          <div class="session-list__heading" aria-hidden="true">{{ group.label }}</div>
        }
        <div
          class="session-list__rows"
          role="list"
          [attr.aria-hidden]="group.collapsed ? 'true' : null"
        >
          @for (row of group.rows; track row.key; let index = $index) {
            <app-session-row
              [row]="row"
              [joinsPrevious]="isSelected(group.rows[index - 1]?.key)"
              [joinsNext]="isSelected(group.rows[index + 1]?.key)"
            />
          }
        </div>
      </section>
    }
  `,
  styleUrls: ["../hub/styles/rows.css", "./styles/session-list.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "session-list", "[class.session-list--selecting]": "store.selecting()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionList {
  protected readonly store = inject(SessionsPageStore);
  protected readonly icons = { open: iconFor("chevronDown"), closed: iconFor("chevronRight") };
  protected readonly groups = computed(() =>
    this.store.list().groups.map((group) => ({
      id: group.id,
      rows: group.rows,
      collapsed: group.collapsed === true,
      pinned: group.id === PINNED_GROUP_ID,
      label: this.store.groupLabel(group),
      // Pins belong to the sidebar, not to a group.
      category:
        group.id === PINNED_GROUP_ID ? undefined : group.id === UNGROUPED_ID ? null : group.id,
    })),
  );

  protected isSelected(key: string | undefined): boolean {
    return key !== undefined && this.store.selecting() && this.store.selectedKeys().has(key);
  }
}
