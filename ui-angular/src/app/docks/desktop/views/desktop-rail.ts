import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { useSessionPanelRailStyles } from "../../../chat/side-panel/files/side-file-styles";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { createLayoutMeasurement } from "../../../shell/sidebar/sessions/layout-measurement";
import { DESKTOP_ICONS } from "../desktop-icons";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";
import {
  DesktopAudioButton,
  DesktopClipboardButton,
  DesktopPictureInPictureButton,
} from "./desktop-media-buttons";
import { DesktopOpenWindow } from "./desktop-open-window";
import { desktopSizingItems, DesktopSizingMenu } from "./desktop-sizing";
import { createReturningFocus } from "./retain-content-focus";

/**
 * The bar of a chat pane: the machine with its state, control, and a menu with the rest. In a
 * narrow pane the buttons for the size of the panel move into the menu.
 */
@Component({
  selector: "app-desktop-rail",
  imports: [
    DesktopAudioButton,
    DesktopClipboardButton,
    DesktopOpenWindow,
    DesktopPictureInPictureButton,
    DesktopSizingMenu,
    IconDirective,
    Menu,
    MenuTrigger,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: "./desktop-rail.html",
  styleUrls: ["../styles/desktop-rail.css", "../styles/desktop-rail-menu.css"],
  // The menu draws buttons of other components in its rows.
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopRail {
  /** Without a screen: only the machine, and what helps to get out of here. */
  readonly recovery = input(false, { transform: flag });

  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  private readonly i18n = inject(I18nService);
  protected readonly icons = DESKTOP_ICONS;

  private readonly rail = viewChild.required<ElementRef<HTMLElement>>("rail");
  private readonly machineName = viewChild.required<ElementRef<HTMLElement>>("machineName");
  private readonly inlineWindow = viewChild<ElementRef<HTMLElement>>("inlineWindow");
  private readonly media = viewChild<TemplateRef<unknown>>("media");
  private readonly windowActions = viewChild<TemplateRef<unknown>>("windowActions");
  private readonly windowInMenu = signal(false);
  protected readonly nameOverflows = signal(false);

  private readonly keepFocus = createReturningFocus(this.shown.connected);

  protected readonly name = computed(() => this.panel.view().machine?.name ?? "");
  protected readonly working = computed(() => !this.recovery() || this.shown.mobile());
  protected readonly menuPlacement = computed(() =>
    this.shown.fullscreen() ? "top-end" : "bottom-end",
  );
  protected readonly canExpand = computed(
    () =>
      this.shown.desktop() &&
      !this.shown.fullscreen() &&
      this.shown.toggleExpanded() !== undefined,
  );
  /** In fullscreen mode a machine without sound shows no button for it. */
  protected readonly showsAudio = computed(() => {
    const state = this.panel.view().audio.state();
    return !this.shown.fullscreen() || (state !== "unavailable" && state !== "unsupported");
  });
  protected readonly showsPictureInPicture = computed(
    () => !this.shown.fullscreen() || this.panel.view().pictureInPicture.supported(),
  );
  protected readonly dot = computed(() => {
    const state = this.shown.state();
    const { kind } = this.panel.view().content.recovery;
    return {
      connected: state === "connected",
      failed:
        state === "disconnected" &&
        (kind === "lost" || (this.shown.desktop() && kind === "closed")),
    };
  });
  protected readonly stateKey = computed(() => {
    switch (this.shown.state()) {
      case "connected":
        return "desktop.connected";
      case "connecting":
        return "desktop.connecting";
      default:
        return "desktop.disconnectedClean";
    }
  });
  protected readonly phoneStateKey = computed(() =>
    this.shown.connected()
      ? this.panel.view().controlling
        ? "desktop.controlling"
        : "desktop.viewOnly"
      : this.stateKey(),
  );

  protected readonly menuItems = computed((): readonly MenuEntry[] => {
    const t = (key: string) => this.i18n.t(key);
    const mobile = this.shown.mobile();
    const { sizing, workspaceControls } = this.panel.view();
    const state = this.shown.state();
    const media = this.media();
    const windowActions = this.windowActions();
    const items: MenuEntry[] = [];
    if (media) {
      items.push({ kind: "content", id: "media", content: media });
    }
    if (!mobile) {
      items.push({
        kind: "group",
        id: "sizing",
        class: "desktop-rail__menu-section",
        items: desktopSizingItems(sizing, true, t),
      });
    }
    if (windowActions && this.windowInMenu()) {
      items.push({ kind: "content", id: "window", content: windowActions });
    }
    for (const app of this.shown.apps()) {
      items.push({
        id: app.id,
        label: t(app.name),
        icon:
          app.id === "terminal"
            ? DESKTOP_ICONS.terminal
            : mobile
              ? DESKTOP_ICONS.browser
              : DESKTOP_ICONS.externalLink,
        disabled: !this.shown.connected() || app.launching,
        onSelect: () => this.panel.view().onLaunch(app.id),
      });
    }
    const openWindow = {
      id: "open-window",
      label: t("desktop.openWindow"),
      icon: DESKTOP_ICONS.externalLink,
    };
    const href = this.shown.openWindowHref();
    if (mobile && href) {
      items.push({ ...openWindow, href, target: "_blank", rel: "noopener" });
    } else if (workspaceControls) {
      items.push({ ...openWindow, onSelect: () => this.panel.openWindow() });
    }
    items.push({
      id: "disconnect",
      label: t("desktop.disconnect"),
      closeOnSelect: false,
      icon: mobile ? DESKTOP_ICONS.close : DESKTOP_ICONS.disconnect,
      class: mobile ? undefined : "desktop-rail__disconnect",
      disabled: state === "disconnected" || state === "inventory-error",
      onSelect: () => this.disconnect(),
    });
    return items;
  });

  constructor() {
    useSessionPanelRailStyles();
    createLayoutMeasurement(
      () => this.name(),
      () => {
        const { scrollWidth, clientWidth } = this.machineName().nativeElement;
        return () => this.nameOverflows.set(scrollWidth > clientWidth);
      },
      { targets: () => [this.machineName().nativeElement] },
    );
    createLayoutMeasurement(
      () => this.inlineWindow(),
      (inline) => {
        const hidden =
          inline !== undefined && getComputedStyle(inline.nativeElement).display === "none";
        return () => this.windowInMenu.set(hidden);
      },
      { targets: () => [this.rail().nativeElement], sync: true },
    );
  }

  protected toggleControl(event: Event): void {
    this.keepFocus(event);
    const view = this.panel.view();
    if (view.controlling) {
      view.onControlToggle();
    } else {
      view.onTakeControl();
    }
  }

  protected toggleFullscreen(button: HTMLButtonElement): void {
    void this.panel.view().fullscreenMode.toggle(button);
  }

  private disconnect(): void {
    const rail = this.rail().nativeElement;
    const { ownerDocument: document } = rail;
    this.panel.disconnectFromMenu(rail.contains(document.activeElement) ? document : null);
  }
}
