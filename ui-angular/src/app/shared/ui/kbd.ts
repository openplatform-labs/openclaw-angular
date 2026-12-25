import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injectable,
  input,
} from "@angular/core";
import { hasKeyboardIcon } from "@ui/components/icon-data-tools.ts";
import { keyboardHints } from "@ui/lib/keyboard-hints.ts";
import {
  formatKeyboardShortcutParts,
  isApplePlatform,
  type KeyboardShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { storeSignal } from "../../core/state/store-signal";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";
import { keyboardIcon } from "./icons";

export type { KeyboardShortcutCombo };
export type KbdKeys = string | number | readonly string[] | KeyboardShortcutCombo;

/** False on a touch device until somebody uses a real keyboard. */
@Injectable({ providedIn: "root" })
export class KeyboardHintsService {
  readonly visible = storeSignal(keyboardHints, () => keyboardHints.visible(), {
    equal: Object.is,
  });
}

function keyParts(keys: KbdKeys, applePlatform?: boolean): readonly string[] {
  if (typeof keys === "string" || typeof keys === "number") return [String(keys)];
  return "key" in keys
    ? formatKeyboardShortcutParts(keys, applePlatform ?? isApplePlatform())
    : keys;
}

/**
 * Keys of the keyboard, in one cap. Takes texts or a combination of
 * `@ui/lib/keyboard-shortcut-contract.ts`, which it writes for the platform:
 *
 *     <kbd appKbd="Esc"></kbd> <kbd [appKbd]="shortcuts.newSession"></kbd>
 *
 * Hidden where shortcuts are of no use (KeyboardHintsService), unless `always` is set.
 */
@Component({
  selector: "kbd[appKbd]",
  imports: [IconDirective],
  template: `
    @for (part of parts(); track $index) {
      @if (part.icon; as icon) {
        <span class="symbol">
          <span class="sr-only">{{ part.text }}</span>
          <svg [appIcon]="icon"></svg>
        </span>
      } @else {
        <span class="text">{{ part.text }}</span>
      }
    }
  `,
  host: { "[hidden]": "!always() && !hints.visible()" },
  styles: `
    :host {
      flex: none;
      padding-inline: 0.4em;
      border-radius: min(4px, var(--radius-sm));
      background: color-mix(in srgb, var(--text) 12%, transparent);
      color: color-mix(in srgb, var(--text) 82%, transparent);
      font-family: var(--font-shortcut);
      font-size: var(--control-ui-text-xs);
      line-height: 1.25;
      white-space: nowrap;
    }

    :host(:not([hidden])) {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      vertical-align: middle;
    }

    /* Keeps the height when there are only symbols. */
    :host::before {
      height: 1lh;
      content: "";
    }

    span + span:not(.sr-only) {
      margin-inline-start: 0.15em;
    }

    .text {
      text-box: trim-both cap alphabetic;
    }

    .symbol {
      position: relative;
      display: inline-flex;
    }

    svg {
      width: 1em;
      height: 1em;
      stroke-width: 2.3;
    }

    @media (forced-colors: active) {
      :host {
        outline: 1px solid ButtonBorder;
        outline-offset: -1px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Kbd {
  protected readonly hints = inject(KeyboardHintsService);

  readonly appKbd = input.required<KbdKeys>();
  readonly always = input(false, { transform: flag });
  /** For a page that shows the keys of another platform. */
  readonly applePlatform = input<boolean>();

  protected readonly parts = computed(() =>
    keyParts(this.appKbd(), this.applePlatform()).map((text) => {
      const symbol = text === "↵" ? "⏎" : text;
      return { text, icon: hasKeyboardIcon(symbol) ? keyboardIcon(symbol) : undefined };
    }),
  );
}

/** A combination with a cap for each key, as in the list of shortcuts. */
@Component({
  selector: "app-shortcut-keys",
  imports: [Kbd],
  template: `
    @for (key of keys(); track $index) {
      <kbd [appKbd]="key" [always]="always()"></kbd>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      gap: 4px;
      align-items: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShortcutKeys {
  readonly combo = input.required<KeyboardShortcutCombo>();
  readonly always = input(false, { transform: flag });
  readonly applePlatform = input<boolean>();
  protected readonly keys = computed(() => keyParts(this.combo(), this.applePlatform()));
}

/** A name with its shortcut, for a tooltip or a menu row. */
@Component({
  selector: "app-shortcut-hint",
  imports: [Kbd],
  template: `<span>{{ label() }}</span
    >&ngsp;<kbd [appKbd]="combo()"></kbd>`,
  styles: `
    :host {
      display: inline-flex;
      gap: 0.5em;
      align-items: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShortcutHint {
  readonly label = input.required<string>();
  readonly combo = input.required<KeyboardShortcutCombo>();
}

/**
 * A translated sentence with `{shortcut}` in it. The content is shown instead where shortcuts are
 * of no use.
 */
@Component({
  selector: "app-shortcut-text",
  imports: [Kbd],
  template: `
    @if (hints.visible()) {
      @for (part of parts(); track $index) {
        @if ($index > 0) {
          <kbd [appKbd]="shortcut()"></kbd>
        }
        {{ part }}
      }
    } @else {
      <ng-content />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShortcutText {
  protected readonly hints = inject(KeyboardHintsService);

  readonly text = input.required<string>();
  readonly shortcut = input.required<KbdKeys>();
  protected readonly parts = computed(() => this.text().split("{shortcut}"));
}
