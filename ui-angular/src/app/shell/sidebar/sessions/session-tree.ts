import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  TemplateRef,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { CatalogBackingSessionDisplay } from "@ui/components/app-sidebar-session-catalogs.ts";
import {
  visibleSessionChildren,
  type SidebarRecentSession,
} from "@ui/components/app-sidebar-session-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ChildSessionLoadError } from "./child-session-load-error";
import { RecentSession } from "./recent-session";
import { heldRowOrder } from "./rename-order";
import { ownerReader, type SessionListHost } from "./session-list-host";
import type { SessionWindowRows } from "./session-window";

/**
 * A session with its child sessions, which open below it. Rows of catalogs pass `display` and
 * `icon` for the row, and `listItem` as false where they are not in a list.
 */
@Component({
  selector: "app-session-tree",
  imports: [ChildSessionLoadError, RecentSession, TranslatePipe],
  template: `
    @for (row of [session()]; track row.key) {
      <app-recent-session
        [host]="host()"
        [session]="row"
        [pinReorder]="pinReorder()"
        [display]="display()"
        [icon]="icon()"
        [listItem]="false"
      />
    }
    @if (expanded()) {
      <div class="sidebar-session-tree__children">
        @if (visibleChildren().length > 0) {
          <div
            class="sidebar-session-tree__list"
            [attr.role]="listItem() ? 'list' : null"
            [attr.aria-label]="listItem() ? ('sessionsView.childSessions' | t) : null"
          >
            @for (child of visibleChildren(); track child.key) {
              <app-session-tree
                [host]="host()"
                [session]="child"
                [listItem]="listItem()"
                [branchInvolvementKeys]="involvementKeys()"
              />
            }
          </div>
        }
        @if (visibleChildren().length < session().children.length) {
          <button
            class="sidebar-session-tree__show-more"
            type="button"
            [attr.data-show-more-children]="session().key"
            (click)="host().owner.showMoreChildren(session().key)"
          >
            {{ "chat.selectors.loadMoreSessions" | t }}
          </button>
        }
        @for (key of branchLoadKeys(); track key) {
          <app-child-session-load-error
            [host]="host()"
            [parentKey]="key"
            [sessionLabel]="session().label"
          />
        }
      </div>
    } @else if (session().childSessionKeys.length === 0) {
      @for (key of collapsedLoadKeys(); track key) {
        <app-child-session-load-error
          [host]="host()"
          [parentKey]="key"
          [sessionLabel]="session().label"
        />
      }
    }
  `,
  styleUrl: "./styles/tree.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-session-tree",
    "[attr.data-session-tree]": "session().key",
    "[attr.data-session-window-key]": "window() ? session().key : null",
    "[style.margin-block-start]": "window()?.spaceBefore(session().key)",
    "[attr.role]": 'listItem() ? "listitem" : null',
    "[attr.aria-posinset]": "position()?.index",
    "[attr.aria-setsize]": "position()?.count",
    "(focusin)": "window()?.focus(session().key)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionTree {
  readonly host = input.required<SessionListHost>();
  readonly session = input.required<SidebarRecentSession>();
  readonly display = input<CatalogBackingSessionDisplay>();
  /** Dragging a pinned row over another one moves its pin. */
  readonly pinReorder = input(false, { transform: booleanAttribute });
  readonly listItem = input(true, { transform: booleanAttribute });
  /** Replaces the icon at the start of the row. `false` shows runs and attention only. */
  readonly icon = input<TemplateRef<unknown> | false>();
  /** Membership reads recorded on the root of the branch, for nested rows that own one. */
  readonly branchInvolvementKeys = input<readonly string[]>();
  /** The place in the whole list, because rows outside the view are not in the document. */
  readonly listPosition = input<{ index: number; count: number }>();
  readonly window = input<SessionWindowRows>();

  private readonly read = ownerReader(this.host, this.session);

  protected readonly position = computed(
    () => {
      const position = this.listPosition();
      return position && { index: position.index + 1, count: position.count };
    },
    { equal: (a, b) => a?.index === b?.index && a?.count === b?.count },
  );
  protected readonly expanded = this.read((owner, session) =>
    owner.isSessionChildrenExpanded(session),
  );
  private readonly fullyShown = this.read((owner, { key }) =>
    owner.isSessionChildrenFullyShown(key),
  );
  protected readonly visibleChildren = heldRowOrder(() =>
    visibleSessionChildren({
      session: this.session(),
      fullyShown: this.fullyShown(),
      route: () => this.host().routeSelection(),
    }),
  );
  /** Failed reads of the branch, unless a visible child shows its own. */
  protected readonly branchLoadKeys = computed(() => {
    const { key, children, childLoadParentKeys, involvementParentKeys } = this.session();
    const rendered = new Set<string>();
    const visit = (rows: readonly SidebarRecentSession[]) =>
      rows.forEach((child) => {
        rendered.add(child.key);
        visit(child.children);
      });
    visit(children);
    return [
      ...new Set([
        ...(childLoadParentKeys?.length ? childLoadParentKeys : [key]),
        ...(involvementParentKeys ?? []).filter((parent) => !rendered.has(parent)),
      ]),
    ];
  });
  protected readonly involvementKeys = computed(
    () => this.session().involvementParentKeys ?? this.branchInvolvementKeys() ?? [],
  );
  /** Without a toggle, only a failed membership read can hide a child that should show. */
  protected readonly collapsedLoadKeys = computed(() => {
    const { key, involvementParentKeys } = this.session();
    const keys = this.involvementKeys();
    return involvementParentKeys ? keys : keys.filter((parent) => parent === key);
  });

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    const key = computed(() => this.session().key);
    effect((onCleanup) => {
      const window = this.window();
      const mountedKey = key();
      onCleanup(untracked(() => window?.mountRow(mountedKey, nativeElement)) ?? (() => {}));
    });
  }
}
