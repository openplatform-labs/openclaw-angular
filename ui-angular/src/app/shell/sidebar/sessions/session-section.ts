import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { presenceUserKey } from "@openclaw-src/shared/presence-user.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import type { PersonHeaders } from "@ui/components/app-sidebar-session-render-types.ts";
import { canWriteSidebarGroups } from "@ui/components/app-sidebar-session-types.ts";
import { showsSessionActivity } from "@ui/components/session-leading-indicator.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { presenceActivityLabel, presenceViewerLabel } from "@ui/lib/presence-users.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { projectSessionGroupId, splitSidebarProjectRows } from "@ui/lib/sessions/grouping.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { HoverMarquee } from "../../../shared/identity/hover-marquee";
import { ViewerAvatar } from "../../../shared/identity/viewer-avatar";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import { iconFor } from "../../../shared/ui/icons";
import { NewSessionLink } from "../frame/new-session-link";
import { createSidebarRenameScope, heldRowOrder, SIDEBAR_RENAME_SCOPE } from "./rename-order";
import {
  ownerReader,
  type RenderableSessionSection,
  type SessionListHost,
} from "./session-list-host";
import { SessionPagination } from "./session-pagination";
import { SessionSectionHeader } from "./session-section-header";
import { SessionTree } from "./session-tree";
import { createSidebarSessionWindow } from "./session-window";

/** The card of a person finds the heading of their sessions in this map. */
@Directive({ selector: "[appPresencePerson]" })
export class PresencePersonHeader {
  readonly people = input.required<Map<string, HTMLElement>>({ alias: "appPresencePerson" });
  readonly sectionId = input.required<string>();

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    effect((onCleanup) => {
      const people = this.people();
      const id = this.sectionId();
      people.set(id, nativeElement);
      onCleanup(() => {
        if (people.get(id) === nativeElement) {
          people.delete(id);
        }
      });
    });
  }
}

/** One section of the session list with its heading, its rows and the button for more of them. */
@Component({
  selector: "app-session-section",
  imports: [
    HoverMarquee,
    IconDirective,
    NewSessionLink,
    NgTemplateOutlet,
    PresencePersonHeader,
    SessionPagination,
    SessionRunSpinner,
    SessionSectionHeader,
    SessionTree,
    TranslatePipe,
    ViewerAvatar,
  ],
  templateUrl: "./session-section.html",
  styleUrls: [
    "./styles/section.css",
    "./styles/section-header.css",
    "./styles/section-toggle.css",
    "./styles/section-actions.css",
  ],
  encapsulation: ViewEncapsulation.None,
  providers: [{ provide: SIDEBAR_RENAME_SCOPE, useFactory: createSidebarRenameScope }],
  host: {
    class: "sidebar-recent-sessions__group",
    "[class]": "classes()",
    "[style.margin-inline-start]": 'section().projectCategory ? "var(--sidebar-inset)" : null',
    "[attr.data-session-section]": "section().id",
    "[attr.data-zone]": "zone()",
    "(dragover)": "drag($event)",
    "(dragleave)": "dragLeave($event)",
    "(drop)": "drag($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSection {
  readonly host = input.required<SessionListHost>();
  readonly section = input.required<RenderableSessionSection>();
  /** Who is there, for the sections of people. */
  readonly personHeaders = input<PersonHeaders>();

  private readonly read = ownerReader(this.host, this.section);
  private readonly list = viewChild<ElementRef<HTMLElement>>("list");

  private readonly projectRows = this.read(({ sessionsNestProjectGroups }, { project, rows }) =>
    project && sessionsNestProjectGroups ? splitSidebarProjectRows(rows) : undefined,
  );
  protected readonly directRows = computed(() => this.projectRows()?.direct ?? this.section().rows);
  protected readonly displayRows = heldRowOrder(this.directRows);
  protected readonly subgroups = computed((): RenderableSessionSection[] => {
    const { project } = this.section();
    return !project
      ? []
      : (this.projectRows()?.groups ?? []).map(([name, rows]) => ({
          id: projectSessionGroupId(project.path, name),
          projectCategory: name,
          rows,
          totalRowCount: rows.length,
          visibleRowCount: rows.length,
          visibleLimit: rows.length,
          collapsedVisibleRowCount: rows.length,
          renderHeader: true,
        }));
  });

  protected readonly collapsed = this.read(
    ({ collapsedSessionSections }, { id, renderHeader }) =>
      (renderHeader || id.startsWith("agent:")) && collapsedSessionSections.has(id),
  );
  protected readonly window = createSidebarSessionWindow(this.displayRows, this.host, {
    enabled: () => !this.collapsed(),
    list: () => this.list()?.nativeElement,
  });
  protected readonly paged = computed(() => {
    const { id, visibleRowCount, totalRowCount, collapsedVisibleRowCount } = this.section();
    return (
      id !== "work" &&
      (visibleRowCount < totalRowCount || visibleRowCount > collapsedVisibleRowCount)
    );
  });

  // The person whose sessions these are

  protected readonly personUser = computed(() => {
    const owner = this.section().personOwner;
    return owner
      ? {
          identity: owner.identity,
          id: owner.id,
          name: owner.label,
          avatarUrl: owner.avatarUrl,
          watchedSessions: [],
        }
      : undefined;
  });
  protected readonly presence = computed(() => {
    const identity = this.section().personOwner?.identity;
    const activity =
      identity?.type === "profile" ? this.personHeaders()?.presence.get(identity.id) : undefined;
    return identity && activity
      ? {
          activity,
          id: `sidebar-person-presence-${identity.id}`,
          label: presenceActivityLabel(activity),
        }
      : undefined;
  });
  protected readonly personCard = computed(() => {
    const owner = this.section().personOwner;
    const identity = owner?.identity;
    return owner &&
      identity?.type === "profile" &&
      identity.id !== this.personHeaders()?.selfProfileId
      ? { key: presenceUserKey({ id: owner.id, identity }) }
      : undefined;
  });

  // Heading

  protected readonly pinned = computed(() => this.section().id === "pinned");
  protected readonly label = computed(() => {
    const { id, personOwner, project, groups, work, projectCategory, category } = this.section();
    if (personOwner) {
      const { identity, label } = personOwner;
      return identity?.type === "profile"
        ? presenceViewerLabel({ id: identity.id, name: label?.trim() || undefined })
        : label || personOwner.id;
    }
    return id === "pinned"
      ? t("chat.sidebar.pinned")
      : id === "agent:multi"
        ? t("chat.sidebar.multiAgent")
        : project
          ? project.name
          : groups
            ? t("chat.sidebar.groups")
            : work
              ? t("chat.sidebar.coding")
              : (projectCategory ?? category ?? t("chat.sidebar.otherSessions"));
  });
  protected readonly zone = computed(() => {
    const { personOwner, project, groups, work, projectCategory, category } = this.section();
    return personOwner
      ? "person"
      : this.pinned()
        ? "pinned"
        : project
          ? "project"
          : groups
            ? "groups"
            : work
              ? "coding"
              : category
                ? "category"
                : projectCategory
                  ? "project-category"
                  : "threads";
  });
  /** What the rows hidden by a closed section would show. */
  protected readonly collapsedState = computed(() => {
    const { id, work, rows, collapsedRunning } = this.section();
    const collapsed = this.collapsed();
    return {
      running:
        collapsed &&
        Boolean(work || id === "ungrouped") &&
        (collapsedRunning ?? rows.some(showsSessionActivity)),
      attention: collapsed && rows.some((row) => row.attention.kind !== "none"),
    };
  });
  protected readonly stateDescription = computed(() => {
    const { running, attention } = this.collapsedState();
    return (
      [running && t("sessionsView.activeRun"), attention && t("sessionsView.attentionRequired")]
        .filter(Boolean)
        .join(", ") || null
    );
  });
  protected readonly status = computed(() => {
    const { running, attention } = this.collapsedState();
    return running || attention ? { label: this.label(), expanded: !this.collapsed() } : null;
  });
  /** Its place and content follow from the sessions, so it cannot be moved or opened as a page. */
  protected readonly derived = computed(() => {
    const { id, personOwner, project, projectCategory } = this.section();
    return Boolean(
      this.pinned() || personOwner || project || projectCategory || id.startsWith("agent:"),
    );
  });
  private readonly writable = this.read((owner) => canWriteSidebarGroups(owner));
  protected readonly movable = computed(() => !this.derived() && this.writable());
  protected readonly newSession = this.read((owner, { id, category }) => {
    if (!category && id !== "ungrouped") {
      return undefined;
    }
    const access = owner.readNewSessionAccess();
    return {
      basePath: owner.basePath,
      agentId: owner.expandedAgentId(),
      target: { group: category ?? "" },
      disabledReason: access.allowed ? undefined : access.reason,
    };
  });
  protected readonly sessionsPageHref = this.read(({ basePath }) =>
    pathForRoute("sessions", basePath),
  );
  protected readonly groupMenuOpen = computed(() => {
    const { category } = this.section();
    return category !== undefined && this.host().groupMenu.group()?.group === category;
  });

  protected readonly classes = this.read(
    ({ sessionOrganizer, sessionsGrouping }, { id, renderHeader }) => {
      const drop = sessionOrganizer.sidebarSectionDropTarget;
      const block = "sidebar-recent-sessions__group";
      const inlineOwner =
        !renderHeader &&
        (id.startsWith("person:") || (id === "ungrouped" && sessionsGrouping === "person"));
      return [
        `${block}--zone-${this.zone()}`,
        drop?.sectionId === id && `${block}--section-drop-${drop.position}`,
        !renderHeader && `${block}--headless`,
        inlineOwner && `${block}--inline-owner`,
        this.collapsed() && `${block}--collapsed`,
        sessionOrganizer.draggingSidebarSection === id && `${block}--dragging`,
        sessionOrganizer.sessionDropTarget === id && `${block}--session-drop`,
      ]
        .filter(Boolean)
        .join(" ");
    },
  );

  protected readonly icons = {
    chevronDown: iconFor("chevronDown"),
    chevronRight: iconFor("chevronRight"),
    moreHorizontal: iconFor("moreHorizontal"),
    sessionPanelExpand: iconFor("sessionPanelExpand"),
  };

  protected toggle(): void {
    this.host().owner.toggleSection(this.section().id);
  }

  protected openSessionsPage(event: MouseEvent): void {
    handleNavigationClick(event, () => this.host().owner.onNavigate?.("sessions"));
  }

  protected openGroupMenuAt(event: MouseEvent): void {
    const { category } = this.section();
    if (category) {
      event.preventDefault();
      this.host().groupMenu.openSessionGroupMenu(category, event.clientX, event.clientY, null);
    }
  }

  protected openGroupMenu(event: MouseEvent, group: string): void {
    event.stopPropagation();
    const trigger = event.currentTarget;
    if (trigger instanceof HTMLElement) {
      const { right, bottom } = trigger.getBoundingClientRect();
      this.host().groupMenu.openSessionGroupMenu(group, right, bottom + 4, trigger);
    }
  }

  protected drag(event: DragEvent): void {
    if (this.pinned() || !this.derived()) {
      const { id, category } = this.section();
      const { sessionOrganizer } = this.host().owner;
      sessionOrganizer.sectionDrag(event, id, category, untracked(this.writable));
    }
  }

  protected dragLeave(event: DragEvent): void {
    this.host().owner.sessionOrganizer.sectionDragLeave(event, this.section().id);
  }
}
