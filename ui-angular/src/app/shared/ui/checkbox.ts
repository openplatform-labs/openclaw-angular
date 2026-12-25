import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  viewChild,
} from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { CdsCheckbox } from "../carbon/elements/checkbox";

let instances = 0;

/**
 *     <app-checkbox [label]="'x.accept' | t" [(checked)]="accepted" />
 *     <app-checkbox [(checked)]="all"><b>Rich</b> label</app-checkbox>
 *
 * Unlike a bare `cds-checkbox`, it can refuse a change and keeps showing the owner's
 * `indeterminate` after a click.
 */
@Component({
  selector: "app-checkbox",
  imports: [CdsCheckbox],
  template: `
    <cds-checkbox
      #box
      [id]="id"
      [labelText]="label()"
      [hideLabel]="hideLabel()"
      [checked]="checked()"
      [indeterminate]="indeterminate()"
      [disabled]="disabled()"
      [readonly]="readonly()"
      [invalid]="invalid()"
      [invalidText]="invalidText()"
      [helperText]="helperText()"
      [name]="name()"
      [value]="value()"
      (cds-checkbox-changed)="change($event.detail.checked)"
    >
      <ng-content />
    </cds-checkbox>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Checkbox {
  private readonly injector = inject(Injector);

  readonly checked = model(false);
  /** Leave it out to project a label with markup. */
  readonly label = input("");
  /** Keeps the label as the name only, for a cell or a row that shows the text itself. */
  readonly hideLabel = input(false, { transform: flag });
  readonly indeterminate = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly readonly = input(false, { transform: flag });
  readonly invalid = input(false, { transform: flag });
  readonly invalidText = input("");
  readonly helperText = input("");
  readonly name = input("");
  readonly value = input("on");
  /** Asked before a change. `false` refuses it, and the box goes back. */
  readonly accept = input<(checked: boolean) => boolean>();

  /** Carbon gives every box the same id. */
  protected readonly id = `app-checkbox-${(instances += 1)}`;
  private readonly box =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-checkbox"]>>("box");

  focus(options?: FocusOptions): void {
    this.box().nativeElement.focus(options);
  }

  protected change(checked: boolean): void {
    if (this.accept()?.(checked) !== false) this.checked.set(checked);
    // The box has changed itself. Unchanged bindings would not write to it again.
    afterNextRender(
      () => {
        const box = this.box().nativeElement;
        box.checked = this.checked();
        box.indeterminate = this.indeterminate();
      },
      { injector: this.injector },
    );
  }
}
