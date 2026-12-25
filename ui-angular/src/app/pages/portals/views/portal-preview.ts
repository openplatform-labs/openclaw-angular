import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  SecurityContext,
  viewChild,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import close from "@carbon/icons/es/close/16.js";
import launch from "@carbon/icons/es/launch/16.js";
import maximize from "@carbon/icons/es/maximize/16.js";
import minimize from "@carbon/icons/es/minimize/16.js";
import pinned from "@carbon/icons/es/pin--filled/16.js";
import pin from "@carbon/icons/es/pin/16.js";
import { iconData } from "@ui/components/icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuItem, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { IconButton } from "../../../shared/ui/icon-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { PortalPreview as Preview, PortalsModel } from "../state/portals-model";

const NOTICES: Record<NonNullable<Preview["notice"]>, readonly [page: string, panel: string]> = {
  "new-tab-required": ["newTabRequired", "embeddedNewTabRequired"],
  "ingress-required": ["ingressRequired", "embeddedIngressRequired"],
  unreachable: ["unreachable", "embeddedUnreachable"],
};

/** The selected portal in a frame, or why it cannot be shown here. */
@Component({
  selector: "section[appPortalPreview]",
  imports: [
    CdsButton,
    IconButton,
    IconDirective,
    InlineAlert,
    Menu,
    MenuTrigger,
    PanelEmptyState,
    TranslatePipe,
  ],
  templateUrl: "./portal-preview.html",
  host: {
    class: "portals-preview",
    "[attr.aria-label]": "expanded() ? preview().portal.title : null",
    "[attr.data-expanded]": "expanded() ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalPreview {
  readonly model = input.required<PortalsModel>({ alias: "appPortalPreview" });
  readonly preview = input.required<Preview>();
  readonly mobile = input(false);

  protected readonly icons = iconData;
  protected readonly pageIcons = { close, launch, maximize, minimize, pin, pinned };
  protected readonly embedded = computed(() => this.model().presentation().embedded);
  protected readonly expanded = computed(
    () => !this.embedded() && this.model().presentation().expanded,
  );
  protected readonly notice = computed(() => {
    const { notice } = this.preview();
    return notice ? NOTICES[notice] : null;
  });
  /** A gateway names any address. The frame gets it only when a link could have it too. */
  protected readonly frameUrl = computed(() =>
    this.sanitizer.bypassSecurityTrustResourceUrl(
      this.sanitizer.sanitize(SecurityContext.URL, this.preview().url) ?? "",
    ),
  );
  protected readonly menuItems = computed((): MenuItem[] => {
    const { portal, canLaunch, closeDisabled, url } = this.preview();
    const mobile = this.mobile();
    const desktopItems: MenuItem[] = [
      { id: "copy", label: t("portalsPage.embeddedCopyLink"), icon: iconData.copy },
      {
        id: "expand",
        label: t("portalsPage.expand", { title: portal.title }),
        icon: iconData.sessionPanelExpand,
        disabled: !canLaunch,
      },
    ];
    return [
      ...(mobile ? [] : desktopItems),
      {
        id: "open",
        label: t(mobile ? "portalsPage.embeddedOpenBrowser" : "portalsPage.embeddedOpen"),
        icon: iconData.externalLink,
        href: url,
        target: "_blank",
        rel: "noopener noreferrer",
        disabled: !canLaunch,
      },
      {
        id: "close",
        label: t(
          portal.permanent ? "portalsPage.embeddedClosePermanent" : "portalsPage.embeddedClose",
        ),
        icon: iconData.x,
        disabled: closeDisabled,
      },
    ];
  });

  private readonly sanitizer = inject(DomSanitizer);
  private readonly origin = viewChild<ElementRef<HTMLElement>>("origin");

  constructor() {
    // An address that does not fit fades out at its end.
    afterRenderEffect({
      read: (onCleanup) => {
        const label = this.origin()?.nativeElement;
        if (!label) return;
        const update = () =>
          label.toggleAttribute("data-overflow", label.scrollWidth > label.clientWidth);
        const observer = new ResizeObserver(update);
        observer.observe(label);
        if (label.firstElementChild) observer.observe(label.firstElementChild);
        update();
        onCleanup(() => observer.disconnect());
      },
    });
  }

  protected closeLabel(): string {
    const { portal } = this.preview();
    return t(portal.permanent ? "portalsPage.closePermanentPortal" : "portalsPage.closePortal", {
      title: portal.title,
    });
  }

  protected select({ detail }: MenuSelectEvent): void {
    const model = this.model();
    const { portal } = this.preview();
    if (detail.id === "close") void model.closePortal(portal);
    if (detail.id === "expand") model.setExpanded(true);
    if (detail.id === "copy") void model.copyLink(portal);
  }
}
