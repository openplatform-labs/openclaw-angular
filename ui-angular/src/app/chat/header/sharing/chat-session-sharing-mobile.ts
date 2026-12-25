import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { SESSION_VISIBILITY_VALUES } from "@openclaw/gateway-protocol/schema/sessions-sharing-constants";
import type { SessionVisibility } from "@ui/api/types.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { personActivityLink } from "@ui/components/person-activity-link.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerSessionPeopleEnglish } from "@ui/i18n/locales/en-session-people.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { VISIBILITY_LABEL_KEYS } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { PersonAvatarLink, PersonName } from "../../../shared/identity/person-link";
import { SessionOwnerAvatar } from "../../../shared/identity/session-owner-chip";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { ChatSessionToolGrants } from "../../questions-approvals/questions/views/chat-session-tool-grants";
import { ChatSessionPublicQr } from "./chat-session-public-qr";
import type {
  ChatSessionAccessMobileProps,
  ChatSessionPermissions,
  ChatSessionSharingMobileProps,
} from "./chat-session-sharing-mobile-adapter";
import { ChatSessionSharingModeIcon, VISIBILITY_DESCRIPTION_KEYS } from "./sharing-modes";
import {
  chatSessionPermissionLabel,
  personName,
  searchRoster,
  type ChatSessionSharingRosterRow,
} from "./sharing-roster";

registerEnglishCatalog(registerChatSessionSharingEnglish);
registerEnglishCatalog(registerSessionPeopleEnglish);

let instances = 0;

/** Icon, name and explanation of one kind of access, for a button on a phone. */
@Component({
  selector: "app-chat-sharing-mobile-mode",
  imports: [ChatSessionSharingModeIcon, TranslatePipe],
  template: `
    <span class="chat-sharing-mobile__mode-icon" aria-hidden="true">
      <app-chat-session-sharing-mode-icon [visibility]="visibility()" />
    </span>
    <span class="chat-sharing-mobile__mode-copy">
      <span>{{ labels[visibility()] | t }}</span>
      <small>{{ descriptions[visibility()] | t }}</small>
    </span>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SharingMobileMode {
  readonly visibility = input.required<SessionVisibility>();
  protected readonly labels = VISIBILITY_LABEL_KEYS;
  protected readonly descriptions = VISIBILITY_DESCRIPTION_KEYS;
}

/** One person, what they may do and the tools they were given for this session. */
@Component({
  selector: "app-chat-sharing-mobile-person",
  imports: [
    ChatSessionToolGrants,
    IconDirective,
    Menu,
    MenuTrigger,
    PersonAvatarLink,
    PersonName,
    SessionOwnerAvatar,
  ],
  template: `
    <span class="chat-sharing-mobile__avatar">
      <openclaw-person-avatar-link [link]="link()">
        <openclaw-session-owner-avatar [owner]="row().identity" />
      </openclaw-person-avatar-link>
    </span>
    <openclaw-person-name
      class="chat-sharing-mobile__person-name"
      [label]="name()"
      [link]="link()"
    />
    @if (row().fixed) {
      <span class="chat-sharing-mobile__permission">{{ row().controlLabel }}</span>
    } @else {
      <button
        type="button"
        class="chat-sharing-mobile__permission"
        [appMenuTrigger]="menu"
        [disabled]="!data().loading && !!row().disabledReason"
        [attr.aria-disabled]="unavailable() ? 'true' : null"
        [attr.aria-label]="name() + ', ' + row().controlLabel"
        [attr.title]="row().disabledReason"
      >
        <span>{{ row().controlLabel }}</span>
        <svg class="chat-sharing-mobile__trailing-icon" [appIcon]="chevron"></svg>
      </button>
      <app-menu
        #menu
        placement="bottom-end"
        [label]="name() + ', ' + row().controlLabel"
        [items]="options"
        (beforeShow)="unavailable() && $event.preventDefault()"
        (itemSelect)="choose($event)"
      />
    }
    @if (row().toolGrants?.length && row().toolGrants; as grants) {
      <div class="chat-sharing-mobile__tool-grants">
        <app-chat-session-tool-grants
          [person]="row().identity.id"
          [name]="name()"
          [grants]="grants"
          [disabledReason]="grantsDisabledReason()"
          [onRevoke]="revoke()"
          [onClearGrants]="clear()"
        />
      </div>
    }
  `,
  host: {
    class: "chat-sharing-mobile__person",
    "[class.chat-sharing-mobile__person--fixed]": "row().fixed",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SharingMobilePerson {
  readonly row = input.required<ChatSessionSharingRosterRow>();
  readonly data = input.required<ChatSessionPermissions>();

  protected readonly chevron = iconData.chevronDown;
  protected readonly name = computed(() => personName(this.row().identity));
  protected readonly link = computed(() => {
    const { identity } = this.row().identity;
    return personActivityLink(
      identity?.type === "profile" ? identity.id : undefined,
      this.data().personActivity,
      this.name(),
    );
  });
  protected readonly unavailable = computed(
    () => this.row().fixed || this.data().loading || Boolean(this.row().disabledReason),
  );
  protected readonly options = computed((): readonly MenuEntry[] =>
    this.row().options.map((level) => ({
      id: level,
      label: chatSessionPermissionLabel(level),
      type: "radio",
      checked: this.row().level === level,
    })),
  );
  protected readonly grantsDisabledReason = computed(() =>
    this.data().loading ? t("common.loading") : this.data().toolGrantRevokeDisabledReason,
  );
  protected readonly revoke = computed(() => {
    const { onToolGrantRevoke } = this.data();
    const { id } = this.row().identity;
    return onToolGrantRevoke && ((tool: string) => onToolGrantRevoke(id, tool));
  });
  protected readonly clear = computed(() => {
    const { onToolGrantsClear } = this.data();
    const { id } = this.row().identity;
    return onToolGrantsClear && ((tools: readonly string[]) => onToolGrantsClear(id, tools));
  });

  protected choose(event: MenuSelectEvent): void {
    const level = this.row().options.find((option) => option === event.detail.id);
    if (level && !this.unavailable() && level !== this.row().level) {
      this.data().onPermissionChange(this.row().identity.id, level);
    }
  }
}

/** The people of the session, with a search that opens on demand. */
@Component({
  selector: "app-chat-sharing-mobile-permissions",
  imports: [IconDirective, PanelLoadingSkeleton, SharingMobilePerson, TranslatePipe],
  template: `
    <div class="chat-sharing-mobile__permissions-heading">
      <h3 class="chat-sharing-mobile__heading">{{ "chat.sessionSharing.permissions" | t }}</h3>
      <button
        #toggle
        type="button"
        class="chat-sharing-mobile__search-toggle"
        [attr.aria-label]="
          (searching() ? 'chat.sessionSharing.closeSearch' : 'chat.sessionSharing.searchPeople') | t
        "
        [attr.aria-expanded]="searching()"
        [attr.aria-controls]="searchId"
        (click)="searching() ? closeSearch() : openSearch()"
      >
        <svg [appIcon]="searching() ? icons.x : icons.search"></svg>
      </button>
    </div>
    <div
      class="chat-sharing-mobile__disclosure"
      [attr.data-open]="searching()"
      [attr.aria-hidden]="searching() ? null : 'true'"
      [attr.inert]="searching() ? null : ''"
    >
      <div class="chat-sharing-mobile__disclosure-content">
        <div class="chat-sharing-mobile__search">
          <svg [appIcon]="icons.search"></svg>
          <input
            #search
            type="search"
            autocomplete="off"
            [id]="searchId"
            [attr.aria-label]="'sessionsView.searchPeople' | t"
            [attr.placeholder]="'sessionsView.searchPeople' | t"
            [value]="query()"
            (input)="query.set(search.value)"
            (keydown.escape)="escape($event)"
          />
        </div>
      </div>
    </div>
    @if (data().firstRead) {
      <app-panel-loading-skeleton compact variant="file-list" [label]="'common.loading' | t" />
    } @else {
      <div
        class="chat-sharing-mobile__group"
        [attr.aria-busy]="data().reading || data().loading"
      >
        @for (row of matches(); track row.identity.id) {
          <app-chat-sharing-mobile-person [row]="row" [data]="data()" />
        } @empty {
          <p class="chat-sharing-mobile__status" role="status">
            {{ (query().trim() ? "sessionsView.noPeopleMatch" : "chat.sessionSharing.noPeople") | t }}
          </p>
        }
      </div>
    }
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SharingMobilePermissions {
  readonly data = input.required<ChatSessionPermissions>();

  protected readonly icons = iconData;
  protected readonly searchId = `chat-sharing-search-${(instances += 1)}`;
  private readonly scope = computed(() => this.data().scope);
  protected readonly searching = linkedSignal({ source: this.scope, computation: () => false });
  protected readonly query = linkedSignal({ source: this.scope, computation: () => "" });
  protected readonly matches = computed(() =>
    searchRoster(this.data().rows, this.query(), false),
  );
  private readonly injector = inject(Injector);
  private readonly search = viewChild.required<ElementRef<HTMLInputElement>>("search");
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>("toggle");

  protected openSearch(): void {
    this.searching.set(true);
    afterNextRender(() => this.search().nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  protected closeSearch(): void {
    this.searching.set(false);
    this.query.set("");
    this.toggle().nativeElement.focus({ preventScroll: true });
  }

  /** The search closes, and not the sheet around it. */
  protected escape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.closeSearch();
  }
}

/**
 * The sharing page on a phone: kind of access, public link and people. The adapter
 * `createChatSessionSharingMobileAdapter` has what it shows. Port of ChatSessionSharingMobile in
 * ui/src/pages/chat/components/chat-session-sharing-mobile.tsx.
 */
@Component({
  selector: "app-chat-session-sharing-mobile",
  imports: [
    ChatSessionPublicQr,
    IconDirective,
    SettingsToggleRow,
    SharingMobileMode,
    SharingMobilePermissions,
    TranslatePipe,
  ],
  template: `
    @let shown = sharing();
    <section>
      <h3 class="chat-sharing-mobile__heading">{{ "chat.sessionSharing.sessionAccess" | t }}</h3>
      <button
        type="button"
        class="chat-sharing-mobile__mode chat-sharing-mobile__group"
        [disabled]="!!shown.accessDisabledReason"
        [attr.aria-description]="shown.accessDisabledReason"
        (click)="shown.onOpenAccess()"
      >
        <app-chat-sharing-mobile-mode [visibility]="shown.visibility" />
        <svg class="chat-sharing-mobile__trailing-icon" [appIcon]="icons.chevronRight"></svg>
      </button>
    </section>
    @if (shown.publicLink; as link) {
      <section>
        <h3 class="chat-sharing-mobile__heading">{{ "chat.sessionSharing.linkSharing" | t }}</h3>
        <div
          class="chat-sharing-mobile__group chat-sharing-mobile__public"
          role="group"
          [attr.aria-label]="'chat.sessionSharing.linkSharing' | t"
          [attr.aria-description]="link.disabledReason"
        >
          <app-settings-toggle-row
            [label]="'chat.sessionSharing.anyoneWithLink' | t"
            [checked]="link.enabled"
            [disabled]="!!link.disabledReason"
            [accept]="changePublic"
          >
            <svg data-row-icon class="chat-sharing-mobile__mode-icon" [appIcon]="icons.globe"></svg>
          </app-settings-toggle-row>
          <div
            class="chat-sharing-mobile__disclosure"
            [attr.data-open]="link.enabled"
            [attr.aria-hidden]="link.enabled ? null : 'true'"
            [attr.inert]="link.enabled ? null : ''"
          >
            <div class="chat-sharing-mobile__disclosure-content">
              <p class="chat-sharing-mobile__public-description">
                {{ "chat.sessionSharing.publicLinkDescription" | t }}
              </p>
              @if (link.url) {
                <button
                  type="button"
                  class="chat-sharing-mobile__copy"
                  [disabled]="!!link.copyDisabledReason"
                  [attr.aria-label]="'chat.sessionSharing.copyPublicLink' | t"
                  [attr.aria-description]="link.copyDisabledReason ?? link.url"
                  (click)="link.onCopy()"
                >
                  <span class="chat-sharing-mobile__url">{{ link.url }}</span>
                  <svg [appIcon]="icons.copy"></svg>
                </button>
                @if (link.enabled) {
                  <app-chat-session-public-qr [url]="link.url" />
                }
              }
            </div>
          </div>
        </div>
      </section>
    }
    @if (shown.error) {
      <p class="chat-sharing-mobile__error" role="alert">{{ shown.error }}</p>
    }
    @if (shown.permissions; as permissions) {
      <section><app-chat-sharing-mobile-permissions [data]="permissions" /></section>
    }
  `,
  styleUrls: ["./styles/sharing-mobile.css", "./styles/sharing-mobile-people.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "chat-sharing-mobile" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingMobile {
  readonly sharing = input.required<ChatSessionSharingMobileProps>();
  protected readonly icons = iconData;

  /** The switch moves when the gateway has made the change, not before. */
  protected readonly changePublic = (enabled: boolean): boolean => {
    this.sharing().publicLink?.onChange(enabled);
    return false;
  };
}

/** The page with the kinds of access on a phone. Port of ChatSessionAccessMobile there. */
@Component({
  selector: "app-chat-session-access-mobile",
  imports: [IconDirective, SharingMobileMode, TranslatePipe],
  template: `
    @let shown = access();
    <div
      class="chat-sharing-mobile__group"
      role="group"
      [attr.aria-label]="'chat.sessionSharing.sessionAccess' | t"
      [attr.aria-busy]="shown.pending"
    >
      @for (visibility of modes; track visibility) {
        <button
          type="button"
          class="chat-sharing-mobile__mode"
          [disabled]="
            shown.pending ||
            !!shown.disabledReason ||
            !shown.allowedVisibilities.includes(visibility)
          "
          [attr.aria-pressed]="shown.visibility === visibility"
          [attr.aria-description]="shown.disabledReason"
          (click)="choose(visibility)"
        >
          <app-chat-sharing-mobile-mode [visibility]="visibility" />
          <span class="chat-sharing-mobile__check" aria-hidden="true">
            @if (shown.visibility === visibility) {
              <svg [appIcon]="check"></svg>
            }
          </span>
        </button>
      }
    </div>
    @if (shown.error) {
      <p class="chat-sharing-mobile__error" role="alert">{{ shown.error }}</p>
    }
  `,
  styleUrl: "./styles/sharing-mobile.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "chat-sharing-mobile" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionAccessMobile {
  readonly access = input.required<ChatSessionAccessMobileProps>();
  protected readonly modes = SESSION_VISIBILITY_VALUES;
  protected readonly check = iconData.check;

  protected async choose(visibility: SessionVisibility): Promise<void> {
    const access = this.access();
    if (access.visibility !== visibility && (await access.onVisibilityChange(visibility))) {
      access.onApplied();
    }
  }
}
