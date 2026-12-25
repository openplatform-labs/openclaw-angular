import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { type CarbonIcon, IconDirective } from "../carbon/icon.directive";
import type { IconData } from "../ui/icons";

/**
 * What a panel shows when it has nothing to show:
 *
 *     <app-panel-empty-state
 *       [icon]="terminal"
 *       [heading]="'chat.sidePanel.terminal' | t"
 *       [description]="'chat.sidePanel.terminalEmpty' | t"
 *     >
 *       <cds-button data-panel-action size="sm">{{ "browser.start" | t }}</cds-button>
 *     </app-panel-empty-state>
 *
 * `[data-panel-icon]` is for a picture that is not an icon. Other content goes below the description.
 */
@Component({
  selector: "app-panel-empty-state",
  imports: [IconDirective],
  template: `
    <div class="picture" aria-hidden="true">
      @if (icon(); as icon) {
        <svg [appIcon]="icon"></svg>
      }
      <ng-content select="[data-panel-icon]" />
    </div>
    <div class="text" [attr.role]="announced() ? 'status' : null">
      @if (heading()) {
        <strong
          [attr.role]="headingLevel() ? 'heading' : null"
          [attr.aria-level]="headingLevel() ?? null"
          >{{ heading() }}</strong
        >
      }
      @if (description()) {
        <p>{{ description() }}</p>
      }
      <ng-content />
    </div>
    <div class="action"><ng-content select="[data-panel-action]" /></div>
  `,
  host: { "[attr.data-presentation]": "presentation()" },
  styles: `
    :host {
      --picture-size: 32px;

      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      gap: var(--space-4);
      align-items: center;
      width: 100%;
      min-width: 0;
      height: 100%;
      min-height: 0;
      padding: 24px;
      overflow: auto;
      color: var(--muted);
      text-align: center;
    }

    /* In the middle, but from the top on when there is too much of it. */
    :host::before,
    :host::after {
      flex: 1 0 0;
      content: "";
    }

    :host::after {
      flex-grow: 1.2;
    }

    :host([data-presentation])::before,
    :host([data-presentation])::after {
      content: none;
    }

    :host([data-presentation="desktop"]) {
      padding: calc(4 * var(--space-7) + var(--space-3)) calc(var(--space-6) + var(--space-3))
        var(--space-7);
    }

    :host([data-presentation="mobile"]) {
      --picture-size: 36px;

      padding: calc(2 * var(--space-7)) var(--space-6) var(--space-7);
    }

    .picture {
      display: flex;
      flex: none;
      color: var(--icon-decorative);

      svg {
        width: var(--picture-size);
        height: var(--picture-size);
        stroke-width: 1.5px;
      }
    }

    .text {
      display: flex;
      flex: none;
      flex-direction: column;
      gap: var(--space-2);
      align-items: center;
      width: 100%;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    strong {
      color: var(--text);
      font-size: calc(16px * var(--control-ui-text-scale, 1));
      font-weight: 500;
      line-height: 1.25;
    }

    p {
      max-width: 320px;
      margin: 0;
      font-size: calc(13px * var(--control-ui-text-scale, 1));
      line-height: 1.45;
    }

    .action {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      gap: var(--space-2);
      justify-content: center;
      max-width: 100%;
    }

    .picture:empty,
    .text:empty,
    .action:empty {
      display: none;
    }

    :host([data-presentation="mobile"]) {
      strong {
        font-size: calc(20px * var(--control-ui-text-scale, 1));
        line-height: 1.3;
      }

      p {
        max-width: 340px;
        font-size: calc(14px * var(--control-ui-text-scale, 1));
        line-height: 1.4286;
      }

      .action {
        display: grid;
        width: min(100%, 440px);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelEmptyState {
  readonly heading = input("");
  /** Makes the heading a heading of the page, for screen readers. */
  readonly headingLevel = input<number>();
  readonly description = input("");
  readonly icon = input<CarbonIcon | IconData>();
  /** Turn it off inside of an element that announces its changes itself. */
  readonly announced = input(true);
  /** Without it, the text is in the middle of the place. With it, near the top of a panel. */
  readonly presentation = input<"desktop" | "mobile">();
}
