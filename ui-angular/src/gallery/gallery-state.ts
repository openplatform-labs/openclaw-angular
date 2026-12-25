import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** A labelled state inside a section: `<gallery-state label="Busy">…</gallery-state>`. */
@Component({
  selector: "gallery-state",
  template: `
    <h2>{{ label() }}</h2>
    <ng-content />
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      padding-block: var(--space-4);
      border-top: 1px solid var(--border);
    }

    h2 {
      margin: 0 0 var(--space-3);
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryState {
  readonly label = input.required<string>();
}
