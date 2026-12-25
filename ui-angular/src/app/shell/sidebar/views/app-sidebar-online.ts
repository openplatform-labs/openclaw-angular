import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { personActivityLink, personActivityRouting } from "@ui/components/person-activity-link.ts";
import { sidebarOnlineCountFor } from "@ui/components/sidebar-online-order.ts";
import { resolveSidebarOnline } from "@ui/components/sidebar-online-state.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { handleContextMenuEvent } from "@ui/lib/keyboard-shortcuts.ts";
import { presenceViewerLabel, type PresenceViewer } from "@ui/lib/presence-users.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { presenceUserKey } from "@openclaw-src/shared/presence-user.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { ToastService } from "../../../core/toasts/toast.service";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";
import { SidebarRouteEntry } from "../frame/sidebar-route-entry";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import { OnlinePersonContent } from "./online-person-content";
import { OpenClawIdAccessNavigation } from "./openclaw-id-access-navigation";
import { ownerReader, type SidebarViewHost } from "./sidebar-view-host";

type OnlineHost = SidebarViewHost<SidebarOwner, "people">;

type PersonRow = {
  readonly key: string;
  readonly user: PresenceViewer;
  readonly name: string;
  readonly profileId: string | undefined;
  readonly workload: ReturnType<typeof sidebarOnlineCountFor>;
  readonly activity: ReturnType<typeof personActivityLink>;
};

/** The people who are here, or everyone, with their sessions. Above them the activity of all. */
@Component({
  selector: "app-sidebar-online",
  imports: [
    IconDirective,
    Menu,
    MenuTrigger,
    OnlinePersonContent,
    OpenClawIdAccessNavigation,
    SidebarRouteEntry,
    TranslatePipe,
  ],
  template: `
    <section
      class="sidebar-online"
      data-session-section="online"
      [attr.aria-label]="'presence.peopleTitle' | t"
    >
      @if (directory()?.error) {
        <button type="button" class="sidebar-online__retry" (click)="loadPeople()">
          {{ "presence.directoryFailed" | t }}
        </button>
      }
      <div class="sidebar-online__overview">
        <app-sidebar-route-entry route="activity" />
        @if (openclawId()) {
          <app-openclaw-id-access-navigation />
        }
      </div>
      <div class="sidebar-section-heading">
        <span class="sidebar-recent-sessions__label-text">{{
          (view().onlineOnly ? "presence.rosterTitle" : "presence.usersTitle") | t
        }}</span>
      </div>
      <div class="sidebar-online__list" [attr.aria-busy]="directory()?.loading || null">
        @if (emptyHint(); as hint) {
          <span class="sidebar-session-empty-hint">{{ hint }}</span>
        }
        @for (person of people(); track person.key) {
          <div
            class="sidebar-online__row"
            [attr.draggable]="person.profileId !== undefined && !view().saved"
            (dragstart)="startDrag($event, person)"
            (dragend)="host().owner.sessionOrganizer.finishSidebarEntryDrag()"
          >
            @if (person.activity; as activity) {
              <a
                appOnlinePerson
                [linked]="true"
                [user]="person.user"
                [workload]="person.workload"
                [attr.href]="activity.href"
                (click)="activity.open($event)"
                (contextmenu)="openMenu($event)"
                (keydown)="openMenu($event)"
              ></a>
            } @else {
              <button
                type="button"
                appOnlinePerson
                [user]="person.user"
                [workload]="person.workload"
                (contextmenu)="openMenu($event)"
                (keydown)="openMenu($event)"
              ></button>
            }
            @if (person.profileId) {
              <div class="sidebar-online__menu">
                <button
                  type="button"
                  class="oc-menu-trigger sidebar-online__menu-trigger"
                  [attr.data-person-menu]="person.key"
                  [attr.aria-label]="'presence.menu.label' | t: { name: person.name }"
                  [appMenuTrigger]="actions"
                >
                  <svg [appIcon]="icons.more"></svg>
                </button>
              </div>
            }
          </div>
        }
      </div>
      @if (view().countsFailed) {
        <button
          type="button"
          class="sidebar-online__retry"
          (click)="host().owner.sessionData.ownerCounts.refresh()"
        >
          {{ "presence.sessions.retry" | t }}
        </button>
      }
      <app-menu
        #actions
        transient
        placement="bottom-end"
        [label]="'presence.menu.label' | t: { name: menuPerson()?.name ?? '' }"
        [items]="items"
        [navigate]="openActivity"
        (beforeShow)="host().owner.dismissTransientMenus()"
        (itemSelect)="run($event.detail.id)"
      />
    </section>
  `,
  styleUrls: [
    "../sessions/styles/section-header.css",
    "../sessions/styles/list.css",
    "./styles/online.css",
    "./styles/online-person.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppSidebarOnline {
  readonly host = input.required<OnlineHost>();

  private readonly toasts = inject(ToastService);
  private readonly config = inject(APPLICATION_CONTEXT).config;
  protected readonly openclawId = storeSignal(
    this.config,
    () => this.config.current.openclawIdEnabled === true,
    { equal: Object.is },
  );

  private readonly menu = viewChild.required(Menu);
  protected readonly icons = { more: iconFor("moreHorizontal") };

  protected readonly directory = computed(() => this.host().people.directory(), {
    equal: () => false,
  });
  private readonly read = ownerReader(this.host, () => this.directory());
  protected readonly view = this.read((owner) => ({
    onlineOnly: owner.people.presenceFilter === "online",
    saved: Boolean(owner.sidebarSnapshot),
    countsFailed: Boolean(owner.sessionData.ownerCounts.error),
    entries: owner.sidebarEntries,
  }));
  private readonly online = this.read((owner) => resolveSidebarOnline(owner));
  private readonly routing = this.read((owner) =>
    personActivityRouting(
      {
        basePath: owner.basePath,
        navigate: (route, options) => owner.onNavigate?.(route, options),
      },
      () => owner.dismissTransientMenus(),
    ),
  );
  protected readonly people = computed((): PersonRow[] => {
    const { counts, listUsers } = this.online();
    return listUsers.map((user) => {
      const name = presenceViewerLabel(user);
      const { identity } = user;
      return {
        key: presenceUserKey(user),
        user,
        name,
        profileId: identity?.type === "profile" ? identity.id : undefined,
        workload: sidebarOnlineCountFor(counts, user),
        activity: personActivityLink(identity?.id, this.routing(), name),
      };
    });
  });
  protected readonly emptyHint = computed(() => {
    const { counts, listUsers } = this.online();
    if (listUsers.length > 0) {
      return undefined;
    }
    if (this.directory()?.loading) {
      return t("common.loading");
    }
    return t(counts === null ? "presence.sessions.unavailable" : "presence.filters.noMatches");
  });

  /** One menu serves all rows. It belongs to the button that it was opened from. */
  protected readonly menuPerson = computed(() => {
    const key = this.menu().trigger()?.dataset["personMenu"];
    return this.people().find((person) => person.key === key);
  });
  protected readonly items = (): MenuEntry[] => {
    const person = this.menuPerson();
    if (!person) {
      return [];
    }
    const pinned = this.view().entries.includes(entryOf(person));
    const href = person.activity?.href;
    return [
      {
        id: "pin",
        label: t(pinned ? "presence.menu.unpin" : "presence.menu.pin"),
        icon: iconFor(pinned ? "pinOff" : "pin"),
        disabled: this.view().saved,
      },
      { kind: "separator", id: "separator" },
      {
        id: "activity",
        label: t("presence.card.viewActivity"),
        icon: iconFor("activity"),
        href,
      },
      {
        id: "new-tab",
        label: t("presence.menu.openNewTab"),
        icon: iconFor("externalLink"),
        href,
        target: "_blank",
        rel: "noopener noreferrer",
      },
      { id: "copy", label: t("presence.menu.copyLink"), icon: iconFor("copy") },
    ];
  };

  constructor() {
    // The menu goes with the row that it belongs to.
    effect(() => {
      if (this.menu().isOpen() && !this.menuPerson()) {
        untracked(() => this.menu().close("none"));
      }
    });
  }

  protected readonly openActivity = () => {
    const person = this.menuPerson();
    if (person?.profileId) {
      this.routing().navigate(person.profileId, person.name);
    }
  };

  protected loadPeople(): void {
    void this.directory()?.load(true);
  }

  protected startDrag(event: DragEvent, { profileId }: PersonRow): void {
    if (profileId) {
      this.host().owner.sessionOrganizer.startSidebarEntryDrag(event, {
        type: "person",
        profileId,
      });
    }
  }

  protected openMenu(event: MouseEvent | KeyboardEvent): void {
    const element = event.currentTarget;
    if (!(element instanceof HTMLElement)) {
      return;
    }
    const trigger = element.parentElement?.querySelector<HTMLElement>("[data-person-menu]");
    if (trigger) {
      handleContextMenuEvent(event, element, () => {
        this.menu().openFrom(trigger, { returnTarget: element });
      });
    }
  }

  protected run(id: string): void {
    const person = this.menuPerson();
    if (person && id === "pin") {
      const { sessionOrganizer, sidebarEntries } = this.host().owner;
      const entry = entryOf(person);
      if (sidebarEntries.includes(entry)) {
        sessionOrganizer.removeSidebarEntry(entry);
      } else {
        sessionOrganizer.writeSidebarEntryAt(entry);
      }
    } else if (person?.activity && id === "copy") {
      void this.copyLink(person.activity.href);
    }
  }

  private async copyLink(href: string): Promise<void> {
    const copied = await copyToClipboard(new URL(href, window.location.href).href);
    this.toasts.show({
      severity: copied ? "success" : "error",
      message: t(copied ? "common.copied" : "common.copyFailed"),
    });
  }
}

const entryOf = ({ profileId }: PersonRow) => `person:${profileId}`;
