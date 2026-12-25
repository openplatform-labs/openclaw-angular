import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import renew from "@carbon/icons/es/renew/16.js";
import type { PortalPanelToggleDetail } from "@ui/components/panel-toggle-contract.ts";
import { registerPortalsEnglish } from "@ui/i18n/locales/en-portals.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { useSessionPanelRailStyles } from "../../../chat/side-panel/files/side-file-styles";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { HubPageHeader } from "../../../shared/settings-kit/hub-page-header";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ShellFrame } from "../../../shell/frame/shell-frame";
import { reportShellLayout } from "../../../shell/frame/page-layout";
import { portalSubtitle } from "../state/portal-presentation";
import { createPortals } from "../state/portals-model";
import { PortalsSidebarSource } from "../state/portals-sidebar-source.service";
import { PortalsPendingEnvironment } from "./pending-environment";
import { PortalPreview } from "./portal-preview";
import { PortalsEmpty } from "./portals-empty";
import { PortalsRail } from "./portals-rail";

registerEnglishCatalog(registerPortalsEnglish);

/**
 * The apps that agents have opened, on the Portals page and in the side panel of a session:
 *
 *     <openclaw-portals-page
 *       embedded
 *       [mobile]="mobile()"
 *       [presented]="presented()"
 *       [requestedPortalId]="portalId()"
 *       [requestedEnvironmentId]="environmentId()"
 *     />
 *
 * Give the event of a portal panel toggle to `handleToggleRequest()`: it opens what the event names
 * and answers the command that asked for it.
 */
@Component({
  selector: "openclaw-portals-page",
  imports: [
    CdsButton,
    HubPageHeader,
    IconDirective,
    InlineAlert,
    NgTemplateOutlet,
    PortalPreview,
    PortalsEmpty,
    PortalsPendingEnvironment,
    PortalsRail,
    TranslatePipe,
  ],
  templateUrl: "./portals-view.html",
  styleUrls: ["./styles/portals.css", "./styles/portals-embedded.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    "[attr.embedded]": "embedded() ? '' : null",
    "(document:keydown)": "model.handleKeydown($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalsView {
  /** In the side panel of a session. Without it, this is the whole page. */
  readonly embedded = input(false, { transform: flag });
  readonly mobile = input(false, { transform: flag });
  /** False while the panel is hidden. */
  readonly presented = input(true);
  readonly requestedPortalId = input<string | null>(null);
  readonly requestedEnvironmentId = input<string | null>(null);
  readonly routePortalId = input<string | null>(null);
  readonly expanded = input(false);

  readonly model = createPortals(() => ({
    embedded: this.embedded(),
    presented: this.presented(),
    requestedPortalId: this.requestedPortalId(),
    requestedEnvironmentId: this.requestedEnvironmentId(),
    routePortalId: this.routePortalId(),
    expanded: this.expanded(),
  }));

  protected readonly renew = renew;
  private readonly frame = inject(ShellFrame, { optional: true });
  /** The sidebar has the list, so the page shows only the portal. */
  protected readonly listed = computed(
    () => this.frame?.view().sidebarProperties.sidebarAlongsidePage === true,
  );
  protected readonly shown = computed(() => {
    const phase = this.model.phase();
    return phase === "portal" || phase === "closed";
  });
  protected readonly headerPortal = computed(() => {
    const { phase, selectedPortal, selectedClosed } = this.model;
    return this.listed() && phase() !== "environment"
      ? (selectedPortal() ?? selectedClosed())
      : null;
  });
  protected readonly headerSubtitle = computed(() => {
    const portal = this.headerPortal();
    return portal ? portalSubtitle(portal) : undefined;
  });

  constructor() {
    const sidebar = inject(PortalsSidebarSource);
    effect((onCleanup) => {
      if (!this.embedded()) onCleanup(sidebar.register(this.model));
    });
    reportShellLayout(() => {
      const page = !this.embedded() && this.model.phase() !== "environment";
      return { portalsPage: page, portalExpanded: page && this.expanded() };
    });
    useSessionPanelRailStyles();
  }

  handleToggleRequest(event: Event): void {
    // The detail of every portal toggle is that of panel-toggle-contract.ts.
    const detail: PortalPanelToggleDetail | null =
      event instanceof CustomEvent ? event.detail : null;
    this.model.handleToggle(detail);
  }
}
