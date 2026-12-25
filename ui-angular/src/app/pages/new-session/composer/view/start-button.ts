import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { SendButton } from "../../../../chat/composer/shell";
import { Tooltip } from "../../../../shared/floating/tooltip.directive";
import { ShortcutHint } from "../../../../shared/ui/kbd";
import type { StartControl } from "../start-control";

/** Starts the session. The tooltip has the keys, or says what is missing. */
@Component({
  selector: "app-new-session-start-button",
  imports: [SendButton, ShortcutHint, Tooltip],
  template: `
    @let start = control();
    <!-- Around the button, because one that is disabled does not notice the mouse. -->
    <span
      class="chat-send-btn-tooltip"
      [appTooltip]="start.shortcuts.length > 0 ? shortcuts : start.tooltip"
      [appTooltipOptions]="{ describe: false }"
      (pointerdown)="pressed.emit($event)"
    >
      <button
        appSendButton
        class="new-session-page__start-submit"
        [class.new-session-page__start-submit--busy]="start.busy"
        [label]="start.label"
        [icon]="start.icon"
        [busy]="start.busy"
        [disabled]="start.disabled"
        [attr.aria-disabled]="start.disabled"
        [attr.aria-description]="reason()"
        (click)="submitted.emit()"
      ></button>
    </span>
    <ng-template #shortcuts>
      <span class="new-session-page__start-shortcuts">
        @for (shortcut of start.shortcuts; track shortcut.label) {
          @if (!$first) {
            <span aria-hidden="true">·</span>
          }
          <app-shortcut-hint [label]="shortcut.label" [combo]="shortcut.combo" />
        }
      </span>
    </ng-template>
  `,
  styles: `
    .new-session-page__start-shortcuts {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    .new-session-page__start-submit--busy svg {
      animation: new-session-start-spin 2.25s linear infinite;
    }

    @keyframes new-session-start-spin {
      to {
        transform: rotate(360deg);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .new-session-page__start-submit--busy svg {
        animation: none;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionStartButton {
  readonly control = input.required<StartControl>();
  readonly submitted = output();
  /** Before the click, which a disabled button does not get. */
  readonly pressed = output<PointerEvent>();

  /** What is missing, for assistive technology. The label is the name already. */
  protected readonly reason = computed(() => {
    const { label, tooltip } = this.control();
    return tooltip && tooltip !== label ? tooltip : null;
  });
}
