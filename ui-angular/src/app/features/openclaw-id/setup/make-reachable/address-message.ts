import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

/** A sentence with the address of a Claw in it, which stands out. */
@Component({
  selector: "app-address-message",
  // The text has its own element: next to the address, a line break would become a space.
  template: `@for (part of parts(); track $index) {
    @if ($index > 0) {
      <strong>{{ address() }}</strong>
    }
    <span>{{ part }}</span>
  }`,
  styles: `
    strong {
      color: var(--text-strong);
      font-weight: 500;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddressMessage {
  readonly message = input.required<string>();
  readonly hostname = input.required<string>();
  protected readonly address = computed(() => `https://${this.hostname()}`);
  protected readonly parts = computed(() => this.message().split(this.address()));
}
