import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  viewChild,
} from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { CdsToggle } from "../carbon/elements/toggle";

let instances = 0;

/**
 * On and off, applied at once. The label is only spoken: the row around it shows the text.
 *
 *     <app-switch [label]="'x.enabled' | t" [(checked)]="enabled" [saving]="saving()" />
 *
 * `saving` and `readOnly` keep the focus but refuse changes. `saving` also keeps the look, so that
 * nothing flashes for a short moment. `pending` is a placeholder of the same size.
 */
@Component({
  selector: "app-switch",
  imports: [CdsToggle],
  template: `
    <cds-toggle
      #toggle
      [id]="id"
      [size]="size() === 'sm' ? 'sm' : ''"
      [labelText]="name()"
      hideLabel
      [toggled]="checked()"
      [disabled]="disabled() || pending()"
      [readOnly]="readOnly()"
      (cds-toggle-changed)="change($event.detail.toggled)"
      (keydown)="move($event)"
    />
  `,
  host: {
    "[class.skeleton]": "pending()",
    "[attr.data-size]": "size()",
    "[attr.aria-busy]": 'pending() || saving() ? "true" : null',
  },
  styles: `
    /* Holds the hidden button of Carbon, which else stays behind when a page scrolls: a switch
       reached with Tab was then not scrolled into view. */
    :host {
      position: relative;
      display: inline-block;
      flex: none;
      inline-size: 2rem;
      block-size: 1rem;
      border-radius: var(--radius-full);
    }

    :host([data-size="md"]) {
      inline-size: 3rem;
      block-size: 1.5rem;
    }

    /* Carbon repeats a hidden label as text beside the switch. Its tokens and the clip hide it. */
    cds-toggle {
      --cds-body-01-font-size: 0;
      --cds-body-01-letter-spacing: 0;

      display: flex;
      inline-size: 100%;
      block-size: 100%;
      overflow: clip;
      overflow-clip-margin: 4px;
      line-height: 0;
    }

    :host(.skeleton) cds-toggle {
      opacity: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Switch {
  readonly checked = model.required<boolean>();
  readonly label = input.required<string>();
  /** Spoken after the label. */
  readonly description = input<string>();
  readonly size = input<"sm" | "md">("sm");
  readonly disabled = input(false, { transform: flag });
  readonly pending = input(false, { transform: flag });
  readonly saving = input(false, { transform: flag });
  readonly readOnly = input(false, { transform: flag });
  /** Asked before a change. `false` refuses it, and the switch goes back. */
  readonly accept = input<(checked: boolean) => boolean>();

  protected readonly id = `app-switch-${(instances += 1)}`;
  protected readonly name = computed(() =>
    [this.label(), this.description()].filter(Boolean).join(". "),
  );
  private readonly toggle =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-toggle"]>>("toggle");

  focus(options?: FocusOptions): void {
    this.toggle().nativeElement.focus(options);
  }

  /** For a row that switches wherever it is clicked. */
  click(): void {
    if (!this.blocked()) this.change(!this.checked());
  }

  protected change(checked: boolean): void {
    if (this.saving() || this.accept()?.(checked) === false) {
      this.toggle().nativeElement.toggled = this.checked();
      return;
    }
    this.checked.set(checked);
  }

  /** The arrow keys set a side, as in the original. Enter and Space come from the button inside. */
  protected move(event: KeyboardEvent): void {
    const { key, altKey, ctrlKey, metaKey } = event;
    if (key !== "ArrowLeft" && key !== "ArrowRight") return;
    if (altKey || ctrlKey || metaKey || this.blocked()) return;
    event.preventDefault();
    const rtl = getComputedStyle(this.toggle().nativeElement).direction === "rtl";
    const checked = (key === "ArrowRight") !== rtl;
    if (checked !== this.checked()) this.change(checked);
  }

  private blocked(): boolean {
    return this.disabled() || this.pending() || this.saving() || this.readOnly();
  }
}
