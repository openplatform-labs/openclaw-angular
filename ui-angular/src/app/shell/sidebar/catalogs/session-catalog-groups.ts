import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { hasProviderBrandIcon } from "@ui/components/provider-icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { HoverMarquee } from "../../../shared/identity/hover-marquee";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import { SessionUnreadDot } from "../../../shared/session-view/session-unread-dot";
import { iconFor } from "../../../shared/ui/icons";
import { NewSessionLink, type NewSessionRequest } from "../frame/new-session-link";
import { ownerReader } from "../sessions/session-list-host";
import { SessionSectionHeader } from "../sessions/session-section-header";
import type { CatalogGroupsHost } from "./catalog-groups-host";
import { CatalogHostGroup } from "./catalog-host-group";
import { keepCatalogRowFocus } from "./catalog-row-focus";
import type { CatalogView } from "./catalog-view-model";

/** One catalog of the session list: the sessions that another tool, such as a coding CLI, keeps. */
@Component({
  selector: "app-session-catalog-groups",
  imports: [
    CatalogHostGroup,
    HoverMarquee,
    IconDirective,
    NewSessionLink,
    ProviderIcon,
    SessionRunSpinner,
    SessionSectionHeader,
    SessionUnreadDot,
    TranslatePipe,
  ],
  templateUrl: "./session-catalog-groups.html",
  styleUrls: [
    "../sessions/styles/section.css",
    "../sessions/styles/section-toggle.css",
    "../sessions/styles/section-actions.css",
    "../views/styles/group-indicator.css",
    "./styles/catalog.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-recent-sessions__group sidebar-recent-sessions__group--zone-coding",
    "[class]": "classes()",
    "[attr.data-session-section]": "catalog().sectionId",
    "(dragover)": "drag($event)",
    "(dragleave)": "dragLeave($event)",
    "(drop)": "drag($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionCatalogGroups {
  readonly host = input.required<CatalogGroupsHost>();
  readonly catalog = input.required<CatalogView>();

  private readonly read = ownerReader(this.host, this.catalog);

  protected readonly classes = this.read(({ sessionOrganizer }, { sectionId, collapsed }) => {
    const drop = sessionOrganizer.sidebarSectionDropTarget;
    const block = "sidebar-recent-sessions__group";
    return [
      drop?.sectionId === sectionId && `${block}--section-drop-${drop.position}`,
      collapsed && `${block}--collapsed`,
      sessionOrganizer.draggingSidebarSection === sectionId && `${block}--dragging`,
    ]
      .filter(Boolean)
      .join(" ");
  });
  protected readonly branded = computed(() => hasProviderBrandIcon(this.catalog().id));
  protected readonly status = computed(() => {
    const { error, label, collapsed } = this.catalog();
    return error ? { label: `${label}: ${error}`, expanded: !collapsed, title: error } : null;
  });
  protected readonly filtered = this.read((owner) => owner.sessionOwnerFilterActive);
  protected readonly viewMenuOpen = computed(
    () => this.host().menus.catalogViewMenuPosition?.catalogId === this.catalog().id,
  );
  protected readonly newSession = this.read((owner, { id, label, newSession }) =>
    newSession
      ? {
          basePath: owner.basePath,
          agentId: owner.expandedAgentId(),
          target: { catalogId: id },
          label: `${t("chat.runControls.newSession")} — ${label}`,
          disabledReason: newSession.allowed ? undefined : newSession.reason,
        }
      : null,
  );
  protected readonly icons = {
    alertTriangle: iconFor("alertTriangle"),
    chevronDown: iconFor("chevronDown"),
    chevronRight: iconFor("chevronRight"),
    listFilter: iconFor("listFilter"),
  };

  constructor() {
    keepCatalogRowFocus({
      element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
      host: this.host,
      catalog: this.catalog,
    });
  }

  protected toggle(): void {
    this.host().owner.toggleSection(this.catalog().sectionId);
  }

  protected openViewMenu(event: MouseEvent, trigger: HTMLElement): void {
    event.preventDefault();
    this.host().menus.openCatalogViewMenu(this.catalog().id, event.clientX, event.clientY, trigger);
  }

  protected openNewSession({ agentId, target }: NewSessionRequest): void {
    this.host().owner.requestOpenNewSession(agentId, target);
  }

  protected loadMore(): void {
    void this.host().owner.sessionData.loadMoreSessionCatalog(this.catalog().id);
  }

  protected drag(event: DragEvent): void {
    const { draggable, sectionId } = this.catalog();
    if (draggable) {
      this.host().owner.sessionOrganizer.sectionDrag(event, sectionId);
    }
  }

  protected dragLeave(event: DragEvent): void {
    this.host().owner.sessionOrganizer.sectionDragLeave(event, this.catalog().sectionId);
  }
}
