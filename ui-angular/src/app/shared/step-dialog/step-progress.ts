import { ChangeDetectionStrategy, Component } from "@angular/core";
import { Spinner } from "../ui/spinner";

/** Something that the gateway does by itself, with what it is doing. */
@Component({
  selector: "app-step-progress",
  imports: [Spinner],
  template: `<app-spinner [size]="18" /><span><ng-content /></span>`,
  host: { role: "status", "aria-busy": "true" },
  styles: `
    :host {
      display: flex;
      gap: 12px;
      align-items: center;
      min-height: 44px;
      padding: 12px 14px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg);
    }

    app-spinner {
      color: var(--accent);
    }

    span {
      min-width: 0;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepProgress {}
