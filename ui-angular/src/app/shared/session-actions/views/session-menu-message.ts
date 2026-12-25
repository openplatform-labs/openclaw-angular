import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** A line of text in a session menu: why a list is empty, or what went wrong. */
@Component({
  selector: "app-session-menu-message",
  template: "{{ label() }}",
  host: { "[attr.role]": "role()" },
  styles: `
    :host {
      display: block;
      padding: 6px 8px;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      line-height: 1.4;
      overflow-wrap: anywhere;
    }

    :host([role="alert"]) {
      color: var(--cds-text-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionMenuMessage {
  readonly role = input.required<"status" | "alert">();
  readonly label = input.required<string>();
}
