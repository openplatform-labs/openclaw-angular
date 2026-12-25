import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  viewChild,
} from "@angular/core";
import { Menu, type MenuSelectEvent } from "../../floating/menu";
import type { SessionGroupMenu } from "../sidebar/group-menu";
import { openAtAnchor } from "./anchored-menu";
import { SessionDialogs } from "./session-dialogs";

/** The menu of a session group: `<openclaw-session-group-menu [menu]="groupMenu()" />`. */
@Component({
  selector: "openclaw-session-group-menu",
  imports: [Menu],
  template: `
    <app-menu
      transient
      class="sidebar-session-group-menu"
      placement="bottom-start"
      [label]="shown()?.label ?? ''"
      [items]="entries()"
      (itemSelect)="select($event)"
      (afterHide)="menu()?.close()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionGroupMenuPanel {
  readonly menu = input.required<SessionGroupMenu | null>();

  protected readonly shown = linkedSignal<SessionGroupMenu | null, SessionGroupMenu | null>({
    source: this.menu,
    computation: (menu, previous) => menu ?? previous?.value ?? null,
  });
  protected readonly entries = computed(() => this.shown()?.entries ?? []);
  private readonly view = viewChild.required(Menu);

  constructor() {
    inject(SessionDialogs);
    openAtAnchor(this.view, this.menu, () => this.menu()?.close());
  }

  /** The state closes the menu and gives the focus back before the action starts. */
  protected select(event: MenuSelectEvent): void {
    event.preventDefault();
    this.menu()?.select(event.detail.id);
  }
}
