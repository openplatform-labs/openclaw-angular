import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  model,
  viewChild,
} from "@angular/core";
import { nextRadio } from "@ui/components/solid/radio-navigation.ts";
import { flag } from "../carbon/carbon-element";
import { CdsRadioButton, CdsRadioButtonGroup } from "../carbon/elements/radio-button";

export type RadioOption<T extends string = string> = {
  readonly value: T;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
};

let instances = 0;

/**
 * One choice out of a few, all visible:
 *
 *     <app-radio-group [legend]="'x.access' | t" [options]="options()" [(value)]="access" />
 */
@Component({
  selector: "app-radio-group",
  imports: [CdsRadioButton, CdsRadioButtonGroup],
  template: `
    <cds-radio-button-group
      #group
      [name]="name() || id"
      [legendText]="legend()"
      [orientation]="orientation()"
      [disabled]="disabled()"
      [invalid]="invalid()"
      [invalidText]="invalidText()"
      [helperText]="helperText()"
      [value]="value()"
      (valueChange)="change($event)"
      (keydown)="move($event)"
    >
      @for (option of options(); track option.value) {
        <cds-radio-button [value]="option.value" [disabledItem]="option.disabled ?? false">
          {{ option.label }}
          @if (option.description) {
            <small>{{ option.description }}</small>
          }
        </cds-radio-button>
      }
    </cds-radio-button-group>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    /* Holds the hidden input of Carbon, so that the focused choice is scrolled into view. */
    cds-radio-button {
      position: relative;
    }

    small {
      display: block;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    /* System colours stay, otherwise the dot of a choice that is off disappears. */
    @media (forced-colors: active) {
      cds-radio-button {
        --cds-border-disabled: GrayText;
        --cds-text-disabled: GrayText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RadioGroup<T extends string> {
  readonly value = model.required<T>();
  readonly legend = input.required<string>();
  readonly options = input.required<readonly RadioOption<T>[]>();
  readonly name = input<string>();
  readonly orientation = input<"horizontal" | "vertical">("vertical");
  readonly disabled = input(false, { transform: flag });
  readonly invalid = input(false, { transform: flag });
  readonly invalidText = input("");
  readonly helperText = input("");
  /** Asked before a change. `false` refuses it, and the selection goes back. */
  readonly accept = input<(value: T) => boolean>();

  protected readonly id = `app-radio-group-${(instances += 1)}`;
  private readonly group =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-radio-button-group"]>>("group");

  protected change(value: string): void {
    const option = this.options().find((candidate) => candidate.value === value);
    if (!option || option.value === this.value()) return;
    if (this.accept()?.(option.value) === false) {
      this.group().nativeElement.value = this.value();
      return;
    }
    this.value.set(option.value);
  }

  /** Carbon only knows the arrow keys along its orientation. Native radio buttons know all four. */
  protected move(event: KeyboardEvent): void {
    const along = this.orientation() === "vertical" ? /^Arrow(Up|Down)$/u : /^Arrow(Left|Right)$/u;
    if (along.test(event.key) || !event.key.startsWith("Arrow")) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const radios = [...this.group().nativeElement.querySelectorAll("cds-radio-button")].filter(
      (radio) => !radio.disabled && !radio.disabledItem,
    );
    const next = nextRadio(event, radios);
    if (!next) return;
    event.preventDefault();
    next.click();
    next.focus();
  }
}
