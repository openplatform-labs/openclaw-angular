import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { isNativeEmbedHost } from "@ui/app/native-web-chrome.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { requestDebugOverlayToggle } from "@ui/pages/debug/debug-overlay-contract.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { Kbd, KeyboardHintsService } from "../../../shared/ui/kbd";
import { DebugPageStore } from "../state/debug-page.store";
import { CommandLaneRows } from "./command-lane-rows";

const COLUMNS = ["lane", "active", "queued", "group", "blocked"] as const;

/** How busy the queues of commands are, in a table that becomes a list on a phone. */
@Component({
  selector: "app-debug-lanes",
  imports: [CdsButton, CommandLaneRows, Kbd, SettingsSection, TranslatePipe],
  template: `
    <app-settings-section
      [heading]="'debug.lanes.title' | t"
      [description]="'debug.lanes.subtitle' | t"
    >
      <cds-button
        data-section-action
        class="debug-overlay-open"
        kind="tertiary"
        size="sm"
        (click)="openOverlay()"
      >
        @if (overlayText(); as text) {
          <span>{{ text[0] }}<kbd [appKbd]="shortcut"></kbd>{{ text[1] }}</span>
        } @else {
          {{ "debug.overlay.open" | t }}
        }
      </cds-button>
      <div #pane class="data-table-container command-lanes-table-wrap" tabindex="-1">
        <table class="data-table command-lanes-table settings-table--stacked" role="table">
          <thead>
            <tr>
              @for (column of columns; track column) {
                <th scope="col">{{ "debug.lanes." + column | t }}</th>
              }
            </tr>
          </thead>
          <tbody
            appCommandLaneRows
            [lanes]="store.data().lanes"
            [dynamic]="store.data().dynamic"
          ></tbody>
        </table>
      </div>
    </app-settings-section>
  `,
  styleUrl: "./debug-lanes.css",
  // The overlay shows the same rows, and the layout for a phone needs the class names.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugLanes {
  protected readonly store = inject(DebugPageStore);
  private readonly hints = inject(KeyboardHintsService);
  /** Scrolls when there are many lanes. */
  readonly pane = viewChild.required<ElementRef<HTMLElement>>("pane");

  protected readonly columns = COLUMNS;
  protected readonly shortcut = KEYBOARD_SHORTCUT_COMBOS.debugOverlay;
  protected readonly openOverlay = requestDebugOverlayToggle;
  protected readonly overlayText = computed(() => {
    if (isNativeEmbedHost() || !this.hints.visible()) return null;
    const mark = "{shortcut}";
    const [before = "", after = ""] = t("debug.overlay.openWithShortcut", { shortcut: mark }).split(
      mark,
    );
    return [before, after] as const;
  });
}
