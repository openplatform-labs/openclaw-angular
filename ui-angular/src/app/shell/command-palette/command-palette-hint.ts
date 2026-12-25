import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { Kbd, KeyboardHintsService, type KbdKeys } from "../../shared/ui/kbd";

/** What a key does in the palette. Not shown where there is no keyboard. */
@Component({
  selector: "app-command-palette-hint",
  imports: [Kbd],
  template: `
    @if (hints.visible()) {
      <kbd [appKbd]="keys()"></kbd>
      <span>{{ label() }}</span>
    }
  `,
  host: { class: "cmd-palette__hint", "[hidden]": "!hints.visible()" },
  styles: `
    :host(:not([hidden])) {
      display: inline-flex;
      gap: 7px;
      align-items: center;
    }

    kbd {
      gap: 2px;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border: 1px solid color-mix(in srgb, var(--text) 10%, transparent);
      border-radius: calc(6px * var(--openclaw-corner-radius-scale));
      background: transparent;
      color: var(--muted);
      font-family: inherit;
      font-size: 11px;
      font-weight: var(--control-ui-font-weight-normal);
      line-height: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteHint {
  readonly keys = input.required<KbdKeys>();
  readonly label = input.required<string>();

  protected readonly hints = inject(KeyboardHintsService);
}
