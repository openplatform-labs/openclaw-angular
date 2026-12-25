import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { iconFor } from "../../../shared/ui/icons";

/** Fills the page when there is nothing to list: a picture, why, and what to do between the tags. */
@Component({
  selector: "app-workshop-empty",
  imports: [IconDirective, SettingsGroup],
  template: `
    <app-settings-group>
      <div class="sw-empty">
        <svg aria-hidden="true" [appIcon]="wand"></svg>
        @if (heading(); as heading) {
          <strong>{{ heading }}</strong>
        }
        <p>{{ message() }}</p>
        <ng-content />
      </div>
    </app-settings-group>
  `,
  styles: `
    /* From ui/src/styles/skill-workshop.css. */
    :host {
      display: block;
    }

    .sw-empty {
      display: grid;
      gap: var(--space-2);
      justify-items: center;
      padding: 48px var(--space-5);
      color: var(--muted);
      text-align: center;
      text-wrap: pretty;
    }

    svg {
      width: 28px;
      height: 28px;
    }

    strong {
      color: var(--text-strong);
    }

    p {
      max-width: 60ch;
      margin: 0 0 var(--space-1);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopEmpty {
  readonly heading = input<string>();
  readonly message = input.required<string>();
  protected readonly wand = iconFor("wandSparkles");
}
