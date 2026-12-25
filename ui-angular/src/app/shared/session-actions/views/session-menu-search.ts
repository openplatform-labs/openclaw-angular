import { booleanAttribute, ChangeDetectionStrategy, Component, input } from "@angular/core";
import { HeaderSearch } from "../../ui/header-search";
import type { SessionMenuSearch as Search } from "../menu/session-menu.types";

/** The search above the people or the groups of a session menu. It stays while they scroll. */
@Component({
  selector: "app-session-menu-search",
  imports: [HeaderSearch],
  template: `
    <app-header-search
      [label]="search().label"
      [query]="search().query()"
      (queryChange)="search().setQuery($event)"
    />
  `,
  host: {
    class: "people-menu__search",
    "[class.session-menu__group-search]": "narrow()",
    "(click)": "$event.stopPropagation()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionMenuSearch {
  readonly search = input.required<Search>();
  /** The rows below have no picture in front of their text. */
  readonly narrow = input(false, { transform: booleanAttribute });
}
