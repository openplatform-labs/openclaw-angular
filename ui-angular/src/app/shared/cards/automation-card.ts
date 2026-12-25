import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { CdsTile } from "../carbon/elements/tile";
import { IconDirective } from "../carbon/icon.directive";
import { iconFor } from "../ui/icons";

/**
 * The card around automations. It has no layout of its own:
 *
 *     <app-automation-card [label]="'chat.sessionDetails.automations' | t">
 *       <div class="row">
 *         <app-automation-card-clock tile />
 *         <a appAutomationCardCopy [heading]="job.name" [detail]="schedule" [href]="href"></a>
 *       </div>
 *     </app-automation-card>
 *
 * With a label the card is a named group.
 */
@Component({
  selector: "app-automation-card",
  imports: [CdsTile],
  template: `<cds-tile><ng-content /></cds-tile>`,
  host: { "[attr.role]": 'label() ? "group" : null', "[attr.aria-label]": "label() || null" },
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    cds-tile {
      box-sizing: border-box;
      min-inline-size: 0;
      min-block-size: 0;
      block-size: auto;
      padding: 0 11px;
      border: 1px solid var(--border);
      border-radius: var(--composer-radius);
      background: var(--card);
      color: var(--text);
      font: 400 calc(13px * var(--control-ui-text-scale, 1)) / 1.4 var(--font-body);
      letter-spacing: normal;
      corner-shape: superellipse(1.5);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationCard {
  readonly label = input<string>();
}

/** The clock in front of an automation, on a tile of its own if wanted. */
@Component({
  selector: "app-automation-card-clock",
  imports: [IconDirective],
  template: `<svg [appIcon]="clock"></svg>`,
  host: { "aria-hidden": "true", "[class.tile]": "tile()" },
  styles: `
    :host {
      display: grid;
      flex: none;
      place-items: center;
      color: var(--muted);

      &.tile {
        width: 30px;
        height: 30px;
        border-radius: var(--radius-sm);
        background: var(--surface-selected);
      }
    }

    svg {
      width: 16px;
      height: 16px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationCardClock {
  readonly tile = input(false, { transform: flag });
  protected readonly clock = iconFor("clock");
}

/** The name of an automation above its schedule. The element can also be the link to it. */
@Component({
  selector: "[appAutomationCardCopy]",
  template: `
    <strong>{{ heading() }}</strong>
    @if (detail()) {
      <small>{{ detail() }}</small>
    }
  `,
  host: { "[class.truncate]": "truncate()" },
  styles: `
    :host {
      display: grid;
      gap: 2px;
      align-content: center;
      min-width: 0;
      min-height: 44px;
      padding: 4px 6px;
      color: inherit;
      overflow-wrap: anywhere;

      &.truncate > * {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    strong {
      font-weight: 550;
    }

    small {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationCardCopy {
  readonly heading = input.required<string>();
  readonly detail = input<string>();
  /** Keeps both on one line each. */
  readonly truncate = input(false, { transform: flag });
}
