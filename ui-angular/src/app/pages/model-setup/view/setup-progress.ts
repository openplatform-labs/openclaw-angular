import { ChangeDetectionStrategy, Component } from "@angular/core";
import { Spinner } from "../../../shared/ui/spinner";

/** A line that says what runs. */
@Component({
  selector: "app-setup-progress",
  imports: [Spinner],
  template: `<app-spinner [size]="14" /><span><ng-content /></span>`,
  host: { role: "status" },
  styles: `
    :host {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      min-width: 0;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.45;
    }

    app-spinner {
      color: var(--accent);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupProgress {}
