import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionCreatedActor } from "@ui/lib/session-owner.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { SessionMenuEntries } from "../../../shared/session-actions/menu/session-menu-entries";
import type {
  SessionMenuEntry,
  SessionMenuItem,
} from "../../../shared/session-actions/menu/session-menu.types";
import { SessionAppearancePanel } from "../../../shared/session-actions/views/session-appearance-panel";
import { SessionCommunicationControls } from "../../../shared/session-actions/views/session-communication-controls";
import { SessionMenuMessage } from "../../../shared/session-actions/views/session-menu-message";
import { SessionMenuSearch } from "../../../shared/session-actions/views/session-menu-search";
import { SessionOwnerRow } from "../../../shared/session-actions/views/session-owner-row";
import { iconFor } from "../../../shared/ui/icons";
import { SwitchIndicator } from "../../../shared/ui/switch-indicator";
import type { PaneMobileDestination } from "../../contracts/pane-panels";

registerEnglishCatalog(registerSessionMenuEnglish);

export type HeaderSessionMenuPage = NonNullable<PaneMobileDestination["page"]>;

/** The sheet of the phone layout, as the pages of the session menu use it. */
export type HeaderSessionMenuMobileHost = {
  open(destination: PaneMobileDestination, source: HTMLElement): void;
  close(): void;
  isCurrent(page: HeaderSessionMenuPage): boolean;
};

type PageKind = "assign-owner" | "group" | "advanced" | "icon";
type PageSelect = (item: SessionMenuItem) => void;

/** What a page shows and does. It keeps its search while another page is in front of it. */
type PageRequest = {
  readonly kind: PageKind;
  readonly page: HeaderSessionMenuPage;
  readonly parts: SessionMenuEntries;
  readonly query: ReturnType<typeof signal<string>>;
  readonly searching: ReturnType<typeof signal<boolean>>;
  readonly rows: () => readonly SessionMenuEntry[];
  /** "Advanced" only: the rows about the conversation. */
  readonly conversation: () => readonly SessionMenuEntry[];
  readonly communication: () => readonly SessionMenuEntry[];
  /** True once, for a page that was opened with a key and still has the focus to give. */
  takeFocus(): boolean;
  readonly select: PageSelect;
  openAppearance(source: HTMLElement | undefined): void;
};

export type SessionMenuPagesOptions = {
  readonly parts: SessionMenuEntries;
  readonly currentOwner: () => SessionCreatedActor | null;
  /** The rows of the view menu that a phone shows as switches. */
  readonly viewRows: () => readonly SessionMenuItem[];
  readonly closePane: () => SessionMenuItem | undefined;
  readonly host: () => HeaderSessionMenuMobileHost | undefined;
  /** The button of the menu. */
  readonly source: () => HTMLElement | undefined;
  closeMenu(): void;
  select(id: string): void;
};

const PAGES = {
  "assign-owner": ["session-assign", "sessionsView.assignTo"],
  group: ["session-group", "sessionsView.moveToGroupMenu"],
  advanced: ["session-advanced", "sessionsView.advanced"],
  icon: ["session-appearance", "sessionsView.setIconColorMenu"],
} as const;

const KIND_OF_ROW: Readonly<Record<string, PageKind>> = {
  "mobile-advanced": "advanced",
  "compact:open-assign-owner": "assign-owner",
  "compact:open-group": "group",
};

/** Conversation settings that the phone offers. */
const PHONE_VIEW_ROWS = [
  "view:reasoning",
  "view:tool-calls",
  "view:commentary",
  "view:speech-bubbles",
];

/** Without the dots that announce a dialog: on a phone each of these rows leads to a page. */
export const plainLabel = (label: string) => label.replace(/(?:…|\.{3})$/u, "");
const searchText = (text: string) => text.toLocaleLowerCase().normalize("NFC");
const COMMUNICATION_ROWS = [
  "communication-controls",
  "communication:reset",
  "settings-error",
  "reload-settings",
];
const isRow = (entry: SessionMenuEntry): entry is SessionMenuItem =>
  entry.kind === undefined || entry.kind === "item";

/**
 * The pages that the session menu opens in the sheet of a phone. Source:
 * createMobileHeaderSessionMenu in ui/src/pages/chat/components/chat-header-session-menu-mobile.tsx.
 */
export function createSessionMenuPages(options: SessionMenuPagesOptions) {
  const { parts } = options;
  const body = (kind: PageKind) =>
    parts
      .compact(kind)
      .filter(
        ({ id }) =>
          !id.startsWith("compact:back") && id !== "back-divider" && id !== "groups-search",
      );
  const select: PageSelect = (item) => {
    const first = item.id === "open-command-palette" || item.id === "layout:close-pane";
    if (first) {
      options.host()?.close();
    }
    options.select(item.id);
    if (!first && item.closeOnSelect !== false && !item.id.startsWith("communication:")) {
      options.host()?.close();
    }
  };

  const owners = (): readonly SessionMenuEntry[] => {
    const rows = body("assign-owner");
    const search = rows.filter(({ id }) => id === "owners-search");
    return [
      ...search,
      {
        id: "unassigned",
        label: t("sessionsView.unassigned"),
        disabled: true,
        type: "radio",
        checked: !options.currentOwner(),
        title: t("sessionsView.actionUnavailable"),
      },
      ...rows.filter((row) => !search.includes(row)),
    ];
  };
  const groups = (query: string): readonly SessionMenuEntry[] => {
    const rows = body("group");
    const named = rows
      .filter(isRow)
      .filter(({ id }) => id.startsWith("move-to-group:") && id !== "move-to-group:");
    const wanted = searchText(query.trim());
    return [
      ...named
        .filter(({ label }) => searchText(label).includes(wanted))
        .sort((a, b) => a.label.localeCompare(b.label)),
      ...rows.filter((row) => !named.some(({ id }) => id === row.id)),
    ];
  };
  const session = (): readonly SessionMenuEntry[] => {
    const close = options.closePane();
    return body("advanced")
      .filter(
        ({ id }) =>
          !id.includes("copy") &&
          !id.startsWith("communication") &&
          !COMMUNICATION_ROWS.includes(id) &&
          id !== "delete-divider",
      )
      .flatMap((row) => (row.id === "delete" && close ? [close, row] : [row]));
  };

  function open(
    kind: PageKind,
    backTo?: HeaderSessionMenuPage,
    keyboardSource?: HTMLElement,
  ): void {
    const host = options.host();
    const source = options.source();
    if (!host || !source) {
      return;
    }
    parts.prepareView(kind);
    const [key, title] = PAGES[kind];
    const query = signal("");
    let wantsFocus = keyboardSource !== undefined;
    const request: PageRequest = {
      kind,
      get page() {
        return page;
      },
      parts,
      query,
      searching: signal(false),
      rows: () =>
        kind === "assign-owner" ? owners() : kind === "group" ? groups(query()) : session(),
      conversation: () => options.viewRows().filter(({ id }) => PHONE_VIEW_ROWS.includes(id)),
      communication: () => body("advanced").filter(({ id }) => COMMUNICATION_ROWS.includes(id)),
      takeFocus: () => {
        const wanted = wantsFocus;
        wantsFocus = false;
        const { activeElement: active, body: nothing } = source.ownerDocument;
        return (
          wanted &&
          source.isConnected &&
          host.isCurrent(page) &&
          (active === null || active === nothing || active === source || active === keyboardSource)
        );
      },
      select,
      openAppearance: (from) => open("icon", page, from),
    };
    const page: HeaderSessionMenuPage = {
      key,
      get title() {
        return plainLabel(t(title));
      },
      view: { component: SessionActionsPage, inputs: { request } },
      actionsView:
        kind === "group" ? { component: SessionGroupSearchToggle, inputs: { request } } : undefined,
      expandable: kind === "advanced" || kind === "icon",
      presentation: kind === "group" ? "sheet" : undefined,
      resizable: kind === "group",
    };
    options.closeMenu();
    host.open(destination(page, backTo), source);
  }

  const destination = (
    page: HeaderSessionMenuPage,
    backTo?: HeaderSessionMenuPage,
  ): PaneMobileDestination => ({
    area: "details",
    transient: true,
    page,
    backTo: backTo
      ? destination(backTo)
      : page.key === "session-advanced"
        ? { area: "details" }
        : undefined,
  });

  return {
    /** True when the row leads to a page, which is then open. */
    open(id: string): boolean {
      const kind = KIND_OF_ROW[id];
      if (kind) {
        untracked(() => open(kind));
      }
      return kind !== undefined;
    },
  };
}

/** The rows of a session menu, drawn for a page. Source: PageEntries. */
@Component({
  selector: "app-session-actions-rows",
  imports: [
    IconDirective,
    SessionCommunicationControls,
    SessionMenuMessage,
    SessionMenuSearch,
    SessionOwnerRow,
    SwitchIndicator,
  ],
  template: `
    @for (row of rows(); track row.id) {
      @switch (row.kind) {
        @case ("separator") {
          <div class="session-actions-page__separator" role="separator"></div>
        }
        @case ("message") {
          <app-session-menu-message [role]="row.role" [label]="row.label" />
        }
        @case ("search") {
          <app-session-menu-search [search]="row.search" />
        }
        @case ("communication") {
          <app-session-communication-controls [controls]="row.controls" />
        }
        @case ("heading") {
          <h3>{{ row.label }}</h3>
        }
        @case ("appearance") {}
        @case ("custom-snooze") {}
        @default {
          <button
            type="button"
            class="session-actions-page__row"
            [class.session-actions-page__row--danger]="row.variant === 'danger'"
            [disabled]="row.disabled === true"
            [attr.title]="row.title ?? null"
            [attr.aria-pressed]="row.type ? row.checked === true : null"
            (click)="choose.emit({ row, event: $event })"
          >
            @if (row.owner; as owner) {
              <app-session-owner-row [owner]="owner" [label]="text(row.label)" />
            } @else {
              @if (row.type === "checkbox") {
                <svg [appIcon]="icons.eye"></svg>
              } @else if (row.icon) {
                <svg [appIcon]="row.icon"></svg>
              }
              <span class="session-actions-page__label">{{ text(row.label) }}</span>
            }
            @if (row.type === "checkbox") {
              <app-switch-indicator [checked]="row.checked === true" />
            } @else if (row.checked) {
              <svg [appIcon]="icons.check"></svg>
            } @else if (row.page) {
              <svg class="session-actions-page__arrow" [appIcon]="icons.open"></svg>
            }
          </button>
        }
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SessionActionsRows {
  readonly rows = input.required<readonly SessionMenuEntry[]>();
  readonly choose = output<{ readonly row: SessionMenuItem; readonly event: MouseEvent }>();

  protected readonly icons = {
    check: iconFor("check"),
    eye: iconFor("eye"),
    open: iconFor("chevronRight"),
  };
  protected readonly text = plainLabel;
}

/** One page of the session menu in the sheet of a phone. */
@Component({
  selector: "app-session-actions-page",
  imports: [IconDirective, SessionActionsRows, SessionAppearancePanel, TranslatePipe],
  template: `
    @let shown = request();
    <div
      class="session-actions-page"
      [class.session-actions-page--advanced]="shown.kind === 'advanced'"
      [class.session-actions-page--appearance]="shown.kind === 'icon'"
      [class.session-actions-page--group-picker]="shown.kind === 'group'"
    >
      @switch (shown.kind) {
        @case ("icon") {
          <app-session-appearance-panel layout="page" [picker]="shown.parts.appearance" />
        }
        @case ("advanced") {
          <section>
            <h3>{{ "sessionsView.mobileConversation" | t }}</h3>
            <div class="session-actions-page__group">
              <app-session-actions-rows [rows]="shown.conversation()" (choose)="choose($event)" />
            </div>
          </section>
          <section>
            <h3>{{ "sessionsView.session" | t }}</h3>
            <div class="session-actions-page__group">
              <app-session-actions-rows [rows]="shown.rows()" (choose)="choose($event)" />
            </div>
          </section>
          <section>
            <h3>{{ "sessionsView.communication.title" | t }}</h3>
            <div class="session-actions-page__group session-actions-page__communication">
              <app-session-actions-rows [rows]="shown.communication()" (choose)="choose($event)" />
            </div>
          </section>
        }
        @default {
          @if (shown.searching()) {
            <label class="session-actions-page__search">
              <svg [appIcon]="search"></svg>
              <input
                type="search"
                autocomplete="off"
                [attr.aria-label]="'sessionsView.searchGroups' | t"
                [attr.placeholder]="'sessionsView.searchGroups' | t"
                [value]="shown.query()"
                (input)="find($event)"
              />
            </label>
          }
          <div
            class="session-actions-page__group"
            role="group"
            [attr.aria-label]="shown.page.title"
          >
            <app-session-actions-rows [rows]="shown.rows()" (choose)="choose($event)" />
          </div>
        }
      }
    </div>
  `,
  styleUrl: "./styles/session-actions-page.css",
  // Gives the shared rows of the session menu more room.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionActionsPage {
  readonly request = input.required<PageRequest>();

  protected readonly search = iconFor("search");
  private readonly appearance = viewChild(SessionAppearancePanel, { read: ElementRef });

  constructor() {
    afterRenderEffect(() => {
      const request = this.request();
      if (request.kind === "icon" && this.appearance()) {
        untracked(() => {
          if (request.takeFocus()) {
            request.parts.appearance.focusFirst();
          }
        });
      }
    });
  }

  protected find(event: Event): void {
    this.request().query.set((event.target as HTMLInputElement).value);
  }

  protected choose({ event, row }: { row: SessionMenuItem; event: MouseEvent }): void {
    if (row.id === "compact:open-icon") {
      const { currentTarget } = event;
      // A click without a count comes from the keyboard.
      this.request().openAppearance(
        event.detail === 0 && currentTarget instanceof HTMLElement ? currentTarget : undefined,
      );
    } else {
      this.request().select(row);
    }
  }
}

/** Shows the search of the page with the groups. It stands in the header of the sheet. */
@Component({
  selector: "app-session-group-search-toggle",
  imports: [IconDirective, TranslatePipe],
  template: `
    <button
      type="button"
      class="chat-mobile-host__circle"
      [attr.aria-label]="'sessionsView.searchGroups' | t"
      [attr.aria-expanded]="request().searching()"
      (click)="toggle()"
    >
      <svg [appIcon]="search"></svg>
    </button>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionGroupSearchToggle {
  readonly request = input.required<PageRequest>();
  protected readonly search = iconFor("search");

  protected toggle(): void {
    const { query, searching } = this.request();
    searching.update((open) => !open);
    query.set("");
  }
}

/** The label of a row in the phone menu, with the present choice below. */
@Component({
  selector: "app-session-actions-label",
  template: `
    <span>{{ label() }}</span>
    @if (subtitle(); as subtitle) {
      <small>{{ subtitle }}</small>
    }
  `,
  styles: `
    :host {
      display: flex;
      min-width: 0;
      flex-direction: column;
      align-items: flex-start;
    }

    small {
      max-width: 100%;
      margin-top: 1px;
      overflow: hidden;
      color: var(--muted);
      font-size: calc(12px * var(--control-ui-text-scale));
      line-height: calc(16px * var(--control-ui-text-scale));
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  host: { class: "session-actions__label" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionActionsLabel {
  readonly label = input.required<string>();
  readonly subtitle = input<string | null>();
}
