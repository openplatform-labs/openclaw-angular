import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { EMPTY_SESSION_MENU_DATA } from "@ui/components/session-menu-data.ts";
import { Menu } from "../../floating/menu";
import { drawSessionMenu } from "../menu/draw-session-menu";
import { createSessionMenu } from "../menu/session-menu";
import type { SessionMenuProps } from "../menu/session-menu.types";
import { openAtAnchor } from "./anchored-menu";
import { SessionDialogs } from "./session-dialogs";
import { SESSION_MENU_VIEWS } from "./session-menu-views";

const CLOSED: SessionMenuProps = {
  session: EMPTY_SESSION_MENU_DATA,
  anchor: { x: 0, y: 0 },
  trigger: null,
  compact: false,
  involvingMeContext: false,
  navigationAllowed: false,
  copyMarkdownAllowed: false,
  splitAllowed: false,
  selectionCount: 1,
  disabled: false,
  actionDisabledReasons: {},
  nestedSession: null,
  forkDisabled: false,
  forkFromLastCompleted: false,
  archiveAllowed: false,
  snoozeAllowed: false,
  deleteAllowed: false,
  cloudWorkerStopAllowed: false,
  groups: [],
  currentOwner: null,
  work: null,
  pluginActions: [],
  onAction() {},
  onClose() {},
};

/**
 * The menu of one session or, with a `selectionCount`, of many:
 *
 *     <openclaw-session-menu [props]="menuProps()" />
 *
 * with the props of createSessionMenuProps or sessionsPageMenuProps. Null closes it. The code of
 * the appearance picker comes with it, so render it from a part that is loaded on demand.
 */
@Component({
  selector: "openclaw-session-menu",
  imports: [Menu],
  template: `
    <app-menu
      #view
      transient
      class="session-menu"
      panelClass="session-menu__panel"
      placement="bottom-start"
      [class.session-menu--compact]="open().compact"
      [label]="menu.label()"
      [items]="entries"
      [escape]="menu.escape"
      (beforeShow)="menu.opened(view)"
      (itemSelect)="menu.itemSelect($event)"
      (afterHide)="menu.closed()"
    />
  `,
  styleUrl: "./session-menu.css",
  // Reaches the submenus, which app-menu draws.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionMenuPanel {
  readonly props = input.required<SessionMenuProps | null>();

  /** The closing menu still shows what it was opened for. */
  protected readonly open = linkedSignal<SessionMenuProps | null, SessionMenuProps>({
    source: this.props,
    computation: (props, previous) => props ?? previous?.value ?? CLOSED,
  });
  protected readonly menu = createSessionMenu(this.open);
  protected readonly entries = computed(() =>
    drawSessionMenu(this.menu.entries(), SESSION_MENU_VIEWS),
  );
  private readonly view = viewChild.required(Menu);

  constructor() {
    inject(SessionDialogs);
    openAtAnchor(this.view, this.props, () => this.open().onClose());
  }
}
