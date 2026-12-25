import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { Kbd, type KeyboardShortcutCombo } from "../ui/kbd";

/** The key of a menu row. The row has it as `aria-keyshortcuts`, so this is decoration. */
@Component({
  selector: "app-menu-shortcut",
  imports: [Kbd],
  template: `
    <kbd [appKbd]="key()"></kbd>
    @if (alias(); as alias) {
      / <kbd [appKbd]="alias"></kbd>
    }
  `,
  host: { class: "oc-menu-shortcut", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuShortcut {
  readonly shortcut = input.required<string>();
  readonly alias = input<KeyboardShortcutCombo>();
  protected readonly key = computed(() => this.shortcut().toUpperCase());
}
