import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  type Type,
  untracked,
} from "@angular/core";
import { I18nService } from "../../core/i18n/i18n.service";
import { LazyElementModal } from "../../shared/dialogs/lazy-element-modal";
import type { LazyElementState } from "../../shared/ui/lazy-view-error";
import { createPanelViews } from "../../shell/frame/panel-views";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { createShellBrowser } from "./registration";

/**
 * The browser dock of the shell, whose code loads when something first asks for it:
 *
 *     <app-shell-browser />
 *
 * Until it is there and when it cannot be loaded, a dialog says so. A chat has a browser panel of
 * its own, so this one goes away there. Import it from this file: index.ts also has the panel.
 */
@Component({
  selector: "app-shell-browser",
  imports: [LazyElementModal, NgComponentOutlet],
  template: `
    @if (docksVisible()) {
      @let view = browser.part.view();
      @if (view?.status === "ready") {
        <ng-container [ngComponentOutlet]="view.value" [ngComponentOutletInputs]="inputs" />
      } @else {
        <openclaw-lazy-element-modal
          [state]="waiting()"
          (retry)="browser.part.retry()"
          (dismiss)="browser.part.close()"
        />
      }
    }
  `,
  styles: ":host { display: contents; }",
  host: { "[attr.inert]": "frame.view().navDrawerOpen ? '' : null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellBrowser {
  private readonly i18n = inject(I18nService);
  protected readonly frame = inject(ShellFrame);
  protected readonly docksVisible = createPanelViews(this.frame).docksVisible;
  protected readonly browser = createShellBrowser<Type<unknown>>({
    frame: this.frame,
    load: async () => (await import("./browser-panel-host")).BrowserPanelHost,
  });
  protected readonly inputs = { inputs: this.browser.inputs, mounted: this.browser.mounted };
  protected readonly waiting = computed<LazyElementState | undefined>(() => {
    const view = this.browser.part.view();
    const element = { label: this.i18n.t("browser.title") };
    switch (view?.status) {
      case "loading":
        return { status: "loading", element };
      case "error":
        return { status: "error", element, error: view.error, stale: view.stale };
      default:
        return undefined;
    }
  });

  constructor() {
    // The page waits for a browser that was open before a reload. It will not come.
    effect(() => {
      if (this.docksVisible() && this.browser.part.view()?.status === "error") {
        untracked(() => this.frame.finishBrowserRestore());
      }
    });
  }
}
