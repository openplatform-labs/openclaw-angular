import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
  viewChild,
} from "@angular/core";
import { nextRadio } from "@ui/components/solid/radio-navigation.ts";
import { flag } from "../carbon/carbon-element";
import { CdsRadioButton, CdsRadioButtonGroup } from "../carbon/elements/radio-button";
import { mediaQuery, NARROW } from "./media-query";
import { rowControl } from "./row-inputs";

export interface SettingsSegmentedOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  /** A tooltip. */
  readonly title?: string;
  readonly testId?: string;
  readonly disabled?: boolean;
}

let instances = 0;

/**
 * A few values of a setting, all visible:
 *
 *     <app-settings-segmented [options]="modes()" [(value)]="mode" (reselect)="reset()" />
 *
 * Inside a settings row it takes the name, `saving` and read-only from the row. For views of a page
 * and for filters use SettingsSegmentedButtons.
 */
@Component({
  selector: "app-settings-segmented",
  imports: [CdsRadioButton, CdsRadioButtonGroup],
  template: `
    <cds-radio-button-group
      #group
      role="radiogroup"
      [attr.aria-label]="row.name()"
      [attr.aria-describedby]="describedBy()"
      [attr.aria-required]="required() ? 'true' : null"
      [attr.aria-busy]="row.saving() ? 'true' : null"
      [name]="id"
      [value]="value()"
      [disabled]="disabled()"
      [readOnly]="row.readOnly()"
      [orientation]="orientation() ?? (narrow() ? 'vertical' : 'horizontal')"
      (valueChange)="change($event)"
    >
      @for (option of options(); track option.value) {
        <cds-radio-button
          [value]="option.value"
          [disabledItem]="option.disabled ?? false"
          [attr.title]="option.title"
          [attr.data-test-id]="option.testId"
          ><span>{{ option.label }}</span></cds-radio-button
        >
      }
    </cds-radio-button-group>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      max-width: 100%;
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
export class SettingsSegmented<T extends string> {
  readonly value = model.required<T>();
  readonly options = input.required<readonly SettingsSegmentedOption<T>[]>();
  /** Needed outside a settings row. */
  readonly label = input<string>();
  /** The id of a text about the choice. */
  readonly describedBy = input<string>();
  readonly disabled = input(false, { transform: flag });
  /** Refuses changes, but keeps the focus and the look. */
  readonly saving = input(false, { transform: flag });
  readonly required = input(false, { transform: flag });
  /** By default side by side, and below each other on a narrow page. */
  readonly orientation = input<"horizontal" | "vertical">();
  /** Asked before a change. `false` refuses it, and the selection goes back. */
  readonly accept = input<(value: T) => boolean>();
  /** The value that is selected already was chosen again. */
  readonly reselect = output<T>();

  protected readonly id = `app-settings-segmented-${(instances += 1)}`;
  protected readonly row = rowControl(this);
  protected readonly narrow = mediaQuery(NARROW);
  private readonly held = computed(() => this.row.saving() || this.row.readOnly());
  private readonly group =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-radio-button-group"]>>("group");
  /** The value before a click on a text, which the browser follows with a click on the input. */
  private before: T | undefined;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // Before Carbon, which mixes up the sides from right to left and, read-only, blocks every key.
    host.addEventListener("keydown", (event) => this.move(event), { capture: true });
    host.addEventListener("click", (event) => this.press(event), { capture: true });
  }

  focus(options?: FocusOptions): void {
    const radios = this.radios();
    const selected = radios.find((radio) => radio.getAttribute("value") === this.value());
    (selected ?? radios[0])?.focus(options);
  }

  protected change(value: string): void {
    const option = this.options().find((candidate) => candidate.value === value);
    if (!option || option.value === this.value()) return;
    if (this.accept()?.(option.value) === false) {
      this.group().nativeElement.value = this.value();
      return;
    }
    this.value.set(option.value);
  }

  private radios(): HTMLElementTagNameMap["cds-radio-button"][] {
    return [...this.group().nativeElement.querySelectorAll("cds-radio-button")].filter(
      (radio) => !radio.disabled && !radio.disabledItem,
    );
  }

  private move(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Tab") {
      if (this.row.readOnly()) event.stopPropagation();
      return;
    }
    if (this.held()) {
      if (/^(Arrow.*|Enter| )$/u.test(event.key)) stop(event);
      return;
    }
    const next = event.key.startsWith("Arrow") && nextRadio(event, this.radios());
    if (!next) return;
    stop(event);
    next.focus();
    next.click();
  }

  private press(event: MouseEvent): void {
    const radio = event.target instanceof Element && event.target.closest("cds-radio-button");
    if (!radio) return;
    if (this.held()) {
      stop(event);
      return;
    }
    const before = this.before ?? this.value();
    const origin = event.composedPath()[0];
    const last = origin === radio || origin instanceof HTMLInputElement;
    this.before = last ? undefined : before;
    if (last && !this.disabled() && radio.getAttribute("value") === before) {
      this.reselect.emit(before);
    }
  }
}

function stop(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}
