import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { BROWSER_PANEL } from "./browser-panel";

/** The buttons beside the tabs of the dock: its place, the browser of the person, and close. */
@Component({
  selector: "app-browser-dock-actions",
  imports: [IconButton, TranslatePipe],
  template: `
    @let atBottom = panel.dock().placement === "bottom";
    <span class="bp-dock-modes" role="group" [attr.aria-label]="'browser.title' | t">
      <button
        appIconButton
        class="bp-icon"
        [icon]="atBottom ? icons.right : icons.bottom"
        [size]="28"
        [label]="(atBottom ? 'browser.dockRight' : 'browser.dockBottom') | t"
        (click)="panel.setDock(panel.dock().placement === 'bottom' ? 'right' : 'bottom')"
      ></button>
    </span>
    <button
      appIconButton
      data-new-tab-action
      class="bp-icon"
      [icon]="icons.external"
      [size]="28"
      [label]="'browser.openExternal' | t"
      [tooltip]="'browser.openExternalTooltip' | t"
      [disabled]="!hasUrl()"
      (click)="panel.browser().openExternal()"
    ></button>
    <button
      appIconButton
      class="bp-icon"
      [icon]="icons.close"
      [size]="28"
      [label]="'browser.close' | t"
      [tooltip]="false"
      (click)="panel.close()"
    ></button>
  `,
  styles: `
    :host {
      display: contents;
    }

    .bp-dock-modes {
      display: flex;
      align-items: center;
    }
  `,
  host: { class: "bp-actions" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserDockActions {
  protected readonly panel = inject(BROWSER_PANEL);
  protected readonly icons = {
    bottom: iconFor("panelBottomOpen"),
    close,
    external: iconFor("externalLink"),
    right: iconFor("panelRightOpen"),
  };
  protected readonly hasUrl = computed(() => {
    const { native, view, urlDraft } = this.panel.browser();
    return Boolean(native.activeTab?.url || view?.metrics?.url || view?.url || urlDraft);
  });
}
