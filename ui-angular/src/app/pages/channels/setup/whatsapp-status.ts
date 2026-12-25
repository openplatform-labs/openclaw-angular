import { booleanAttribute, ChangeDetectionStrategy, Component, input } from "@angular/core";

/** Where the setup of WhatsApp stands, with what that means. */
@Component({
  selector: "app-whatsapp-status",
  template: `
    <span [class.text-shimmer]="waiting()">{{ label() }}</span>
    @if (detail(); as detail) {
      <span class="whatsapp-setup__detail">{{ detail }}</span>
    }
  `,
  host: {
    class: "whatsapp-setup__status",
    "[class.stacked]": "!waiting()",
    "[attr.role]": "role()",
  },
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-2);
      align-items: center;
      color: var(--text-strong);
      font-size: var(--control-ui-text-sm);
      font-weight: 560;
      overflow-wrap: anywhere;
    }

    :host(.stacked) {
      display: grid;
      gap: 2px;
      justify-items: start;
    }

    .whatsapp-setup__detail {
      color: var(--muted);
      font-weight: 400;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WhatsAppStatus {
  readonly label = input.required<string>();
  readonly detail = input("");
  /** Something is still to come. */
  readonly waiting = input(false, { transform: booleanAttribute });
  readonly role = input<"status" | "alert">("status");
}
