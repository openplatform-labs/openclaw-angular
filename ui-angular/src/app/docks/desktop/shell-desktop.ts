import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { I18nService } from "../../core/i18n/i18n.service";
import { LazyElementModal } from "../../shared/dialogs/lazy-element-modal";
import type { LazyElementState } from "../../shared/ui/lazy-view-error";
import { createPanelViews } from "../../shell/frame/panel-views";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { createShellPart } from "../../shell/frame/shell-part";
import type { DesktopPanelElement } from "./desktop-panel";

/**
 * The remote desktop dock of the shell, whose code loads when something first asks for it:
 *
 *     <app-shell-desktop />
 *
 * Until it is there and when it cannot be loaded, a dialog says so. A chat has a panel of its own,
 * so this one goes away there. Import it from this file.
 */
@Component({
  selector: "app-shell-desktop",
  imports: [LazyElementModal, NgComponentOutlet],
  template: `
    @if (views.docksVisible()) {
      @let view = part.view();
      @if (view?.status === "ready") {
        <ng-container [ngComponentOutlet]="view.value" [ngComponentOutletInputs]="inputs()" />
      } @else {
        <openclaw-lazy-element-modal
          [state]="waiting()"
          (retry)="part.retry()"
          (dismiss)="part.close()"
        />
      }
    }
  `,
  styles: ":host { display: contents; }",
  host: {
    // Typing here is meant for the remote desktop, not for the message of a chat.
    "data-chat-autotype-exempt": "",
    "[attr.inert]": "frame.view().navDrawerOpen ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellDesktop {
  private readonly i18n = inject(I18nService);
  protected readonly frame = inject(ShellFrame);
  protected readonly views = createPanelViews(this.frame);
  protected readonly part = createShellPart({
    frame: this.frame,
    component: "desktop",
    load: async () => (await import("./desktop-panel-host")).DesktopPanelHost,
  });
  /** The frame then repeats the action that asked for the panel. */
  private readonly mounted = (element: DesktopPanelElement) =>
    this.frame.mountElement("desktopPanel", element);
  protected readonly inputs = computed(() => ({
    ...this.views.desktop(),
    mounted: this.mounted,
  }));
  protected readonly waiting = computed<LazyElementState | undefined>(() => {
    const view = this.part.view();
    const element = { label: this.i18n.t("desktop.title") };
    switch (view?.status) {
      case "loading":
        return { status: "loading", element };
      case "error":
        return { status: "error", element, error: view.error, stale: view.stale };
      default:
        return undefined;
    }
  });
}
