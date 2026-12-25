import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { flag } from "../../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../../shared/floating/tooltip.directive";
import { iconFor, type IconName } from "../../../../shared/ui/icons";
import { ShortcutHint } from "../../../../shared/ui/kbd";
import { Spinner } from "../../../../shared/ui/spinner";

registerEnglishCatalog(registerSessionNavigationEnglish);

/**
 * The round button at the end of a composer. It says itself what it does, in a tooltip and to
 * assistive technology; `label` is the short word that some places show beside the sign.
 *
 *     <button appSendButton label="Send" [name]="…" [disabled]="…" (click)="…"></button>
 */
@Component({
  selector: "button[appSendButton]",
  imports: [IconDirective, Spinner],
  template: `
    @if (waiting()) {
      <app-spinner class="chat-send-btn__spinner" [size]="16" />
    } @else {
      <svg [appIcon]="glyph()"></svg>
    }
    <span class="agent-chat__control-label">{{ label() }}</span>
  `,
  styleUrl: "./styles/send-button.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    type: "button",
    class: "chat-send-btn",
    "[class.chat-send-btn--send]": "kind() === 'send'",
    "[class.chat-send-btn--stop]": "kind() === 'stop'",
    "[class.chat-send-btn--sending]": "sending()",
    "[attr.aria-label]": "name() ?? label()",
    "[attr.aria-busy]": "busy() ?? (kind() === 'send' ? waiting() : null)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SendButton {
  readonly kind = input<"send" | "stop">("send");
  readonly label = input.required<string>();
  /** The accessible name, if it says more than `label`. */
  readonly name = input<string>();
  readonly icon = input<IconName>();
  /** Shows a spinner in place of the arrow. */
  readonly waiting = input(false, { transform: flag });
  readonly sending = input(false, { transform: flag });
  /** For `aria-busy`, when it is not the same as `waiting`. */
  readonly busy = input<boolean>();
  protected readonly glyph = computed(() =>
    iconFor(this.icon() ?? (this.kind() === "stop" ? "stop" : "arrowUp")),
  );
}

/** Stops the run. It takes the place of the send button while there is nothing to send. */
@Component({
  selector: "app-chat-abort-action",
  imports: [SendButton, ShortcutHint, Tooltip, TranslatePipe],
  template: `
    @let label = "chat.runControls.stop" | t;
    <button
      appSendButton
      kind="stop"
      [label]="label"
      [disabled]="!stop()"
      [appTooltip]="hint"
      (click)="stop()?.()"
    ></button>
    <ng-template #hint><app-shortcut-hint [label]="label" [combo]="escape" /></ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAbortAction {
  readonly stop = input.required<(() => void) | undefined>();
  protected readonly escape = KEYBOARD_SHORTCUT_COMBOS.escape;
}
