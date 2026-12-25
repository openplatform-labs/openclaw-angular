import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";
import { DesktopConnection } from "./desktop-connection";
import { DesktopCredentials } from "./desktop-credentials";
import { DesktopNotices } from "./desktop-notices";
import { DesktopPicker } from "./desktop-picker";
import { DesktopRail } from "./desktop-rail";
import { DesktopRecovery } from "./desktop-recovery";
import { DesktopTouchControls } from "./desktop-touch-controls";

/** What the state of the connection asks for: the list, the forms, the recovery or the screen. */
@Component({
  selector: "app-desktop-content",
  imports: [
    Button,
    DesktopConnection,
    DesktopCredentials,
    DesktopNotices,
    DesktopPicker,
    DesktopRail,
    DesktopRecovery,
    DesktopTouchControls,
    TranslatePipe,
  ],
  template: `
    @let view = panel.view();
    @if (view.documentMode && !shown.hasScreen()) {
      <div class="desktop-toolbar">
        <button
          appButton
          type="button"
          kind="secondary"
          class="desktop-button"
          (click)="panel.view().onDocumentClose()"
        >
          {{ "desktop.back" | t }}
        </button>
      </div>
    }
    <app-desktop-notices />
    @let bar = shown.platform() && (view.machine || shown.openWindowHref());
    @if (shown.hasScreen()) {
      @if (view.documentMode) {
        <app-desktop-touch-controls />
      } @else {
        <app-desktop-connection />
      }
    } @else {
      @switch (shown.state()) {
        @case ("picker") {
          <app-desktop-picker />
        }
        @case ("credentials") {
          @if (bar && shown.desktop()) {
            <app-desktop-rail recovery />
          }
          <app-desktop-credentials />
        }
        @default {
          @if (bar) {
            <app-desktop-rail recovery />
          }
          <app-desktop-recovery />
        }
      }
    }
  `,
  styleUrls: ["../styles/desktop-content.css", "../styles/desktop-buttons.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "desktop-content",
    role: "group",
    tabindex: "-1",
    "[attr.aria-label]": "i18n.t('desktop.title')",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopContent {
  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  protected readonly i18n = inject(I18nService);
}
