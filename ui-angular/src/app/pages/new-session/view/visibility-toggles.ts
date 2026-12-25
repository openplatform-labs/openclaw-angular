import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { VisibilityControl } from "../submission/visibility-control";

/** "Start as draft", where the Gateway can do that, and incognito. */
@Component({
  selector: "app-new-session-visibility-toggles",
  imports: [IconDirective, Tooltip],
  template: `
    @for (toggle of control().toggles(); track toggle.mode) {
      <!-- Around the button, because one that is disabled does not notice the mouse. -->
      <span
        class="new-session-page__toggle-anchor"
        [appTooltip]="toggle.description"
        [appTooltipOptions]="{ describe: false }"
      >
        <button
          type="button"
          role="switch"
          [class]="
            (inHeader() ? 'mobile-header__control' : 'shell-chrome-controls__button') +
            ' new-session-page__' +
            toggle.mode +
            '-toggle' +
            (toggle.active ? ' new-session-page__' + toggle.mode + '-toggle--active' : '')
          "
          [attr.aria-label]="toggle.ariaLabel"
          [attr.aria-checked]="toggle.active"
          [attr.aria-description]="toggle.mode === 'incognito' ? toggle.description : null"
          [disabled]="toggle.disabled"
          (click)="toggle.toggle()"
        >
          <svg [appIcon]="icons[toggle.mode]"></svg>
          @if (toggle.active && !inHeader()) {
            <span class="new-session-page__{{ toggle.mode }}-toggle-label">{{ toggle.label }}</span>
          }
        </button>
      </span>
    }
  `,
  styleUrl: "./styles/visibility.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionVisibilityToggles {
  readonly control = input.required<VisibilityControl>();
  readonly inHeader = input(false, { transform: booleanAttribute });

  protected readonly icons = { draft: iconFor("draft"), incognito: iconFor("incognito") };
}
