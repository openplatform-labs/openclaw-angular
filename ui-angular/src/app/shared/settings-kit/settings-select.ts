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
import { CdsSelect, CdsSelectItem } from "../carbon/elements/select";
import { mediaQuery } from "./media-query";
import { rowControl } from "./row-inputs";

export interface SettingsSelectOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly disabled?: boolean;
}

/**
 * A choice out of a short list, for the right side of a row:
 *
 *     <app-settings-select [options]="voices()" [(value)]="voice" />
 *
 * Inside a settings row it takes the name, `saving` and read-only from the row. For long lists,
 * searching or icons use `openclaw-select-picker`.
 */
@Component({
  selector: "app-settings-select",
  imports: [CdsSelect, CdsSelectItem],
  template: `
    <cds-select
      #select
      hideLabel
      [labelText]="row.name()"
      [size]="touch() ? 'md' : 'sm'"
      [value]="shown()"
      [disabled]="disabled()"
      [readonly]="row.readOnly()"
      [required]="required()"
      (cds-select-selected)="change($event.detail.value)"
      (keydown)="hold($event)"
    >
      @for (entry of entries(); track entry.option.value) {
        <cds-select-item
          [attr.data-value]="entry.option.value"
          [value]="entry.key"
          [selected]="entry.option.value === value()"
          [disabled]="entry.option.disabled ?? false"
          >{{ entry.option.label }}</cds-select-item
        >
      }
    </cds-select>
  `,
  host: { "[attr.aria-busy]": 'row.saving() ? "true" : null' },
  styles: `
    :host {
      display: block;
      flex: 0 1 auto;
      width: 220px;
      min-width: 0;
      max-width: 100%;
    }

    cds-select {
      display: block;
    }

    /* Keeps its look and the focus. */
    :host([aria-busy="true"]) cds-select {
      pointer-events: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSelect<T extends string> {
  readonly value = model.required<T>();
  readonly options = input.required<readonly SettingsSelectOption<T>[]>();
  /** Needed outside a settings row. */
  readonly label = input<string>();
  readonly disabled = input(false, { transform: flag });
  readonly saving = input(false, { transform: flag });
  readonly required = input(false, { transform: flag });
  /** Asked before a change. `false` refuses it, and the old value comes back. */
  readonly accept = input<(value: T) => boolean>();

  protected readonly row = rowControl(this);
  protected readonly touch = mediaQuery("(pointer: coarse), (max-width: 640px)");
  /**
   * Carbon shows the value of the list as its tooltip, and screen readers read that too. So Carbon
   * gets the label as the value. Equal labels differ in characters that are not drawn.
   */
  protected readonly entries = computed(() => {
    const used = new Map<string, number>();
    return this.options().map((option) => {
      const text = option.label || option.value;
      const count = used.get(text) ?? 0;
      used.set(text, count + 1);
      return { option, key: text + "\u200b".repeat(count) };
    });
  });
  protected readonly shown = computed(
    () => this.entries().find(({ option }) => option.value === this.value())?.key ?? "",
  );
  private readonly held = computed(() => this.row.saving() || this.row.readOnly());
  private readonly select =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-select"]>>("select");

  focus(options?: FocusOptions): void {
    const select = this.select().nativeElement;
    // A new element has no field to focus until Carbon has drawn it.
    if (select.hasUpdated) select.focus(options);
    else void select.updateComplete.then(() => select.focus(options));
  }

  protected change(key: string): void {
    const option = this.entries().find((entry) => entry.key === key)?.option;
    if (!option || this.held() || this.accept()?.(option.value) === false) {
      this.select().nativeElement.value = this.shown();
      return;
    }
    this.value.set(option.value);
  }

  /** Carbon marks a read-only list, but the keys would still change it. */
  protected hold(event: KeyboardEvent): void {
    if (this.held() && event.key !== "Tab" && event.key !== "Escape") event.preventDefault();
  }
}
