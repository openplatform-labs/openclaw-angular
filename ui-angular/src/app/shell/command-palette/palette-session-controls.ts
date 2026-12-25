import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { PaletteSessionModel, PaletteSessionSettings } from "../../pages/new-session/palette";
import type { PaletteProps } from "./palette-props";

/** The row below a task: with whom, where and with which model it starts, then the content. */
@Component({
  selector: "app-palette-session-controls",
  imports: [PaletteSessionModel, PaletteSessionSettings],
  template: `
    @let settings = session();
    <div class="agent-chat__composer-lead">
      @if (settings) {
        <app-palette-session-settings [session]="settings" />
      }
    </div>
    <div class="agent-chat__composer-trail">
      <div class="agent-chat__composer-controls">
        @if (settings) {
          <app-palette-session-model
            [session]="settings"
            [sending]="palette().draft.messageLocked"
          />
        }
      </div>
      <div class="agent-chat__composer-actions"><ng-content /></div>
    </div>
  `,
  // The buttons are those of a composer and take their sizes from its box.
  styleUrls: [
    "../../chat/composer/shell/frame/styles/box.css",
    "../../chat/composer/shell/frame/styles/footer.css",
    "../../chat/composer/shell/frame/styles/footer-phone.css",
    "./styles/palette-session-controls.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { class: "agent-chat__composer-footer" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaletteSessionControls {
  /** A new object after each change. */
  readonly palette = input.required<PaletteProps>();

  protected readonly session = computed(() => this.palette().draft.settingsView());
}
