import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  viewChild,
} from "@angular/core";
import { ChannelIcon } from "../ui/channel-icon";
import {
  type PickerOption,
  type PickerPlacement,
  PickerLeading,
  pickerSearchAttribute,
  SelectPicker,
} from "./select-picker";

export type ChannelPickerOption = PickerOption & {
  /** "neutral" is a choice that is no channel, such as "last", and has no picture. */
  readonly kind?: "channel" | "neutral";
  readonly pictureUrl?: string;
};

/** A SelectPicker for channels, with their pictures. A channel that is gone stays selected. */
@Component({
  selector: "openclaw-channel-picker",
  imports: [ChannelIcon, PickerLeading, SelectPicker],
  template: `
    <openclaw-select-picker
      [label]="label()"
      [options]="options()"
      [value]="value()"
      [placeholder]="placeholder()"
      [disabled]="disabled()"
      [invalid]="invalid()"
      [describedBy]="describedBy()"
      [triggerId]="triggerId()"
      [placement]="placement()"
      [searchable]="searchable()"
      [loading]="loading()"
      [error]="error()"
      [clearable]="clearable()"
      (valueChange)="valueChange.emit($event)"
      (cleared)="cleared.emit()"
      (opened)="opened.emit()"
      (retry)="retry.emit()"
    >
      <ng-template [appPickerLeading]="options()" let-option>
        @if (option.kind !== "neutral") {
          <app-channel-icon
            variant="picker"
            [channelId]="option.value"
            [label]="option.label"
            [pictureUrl]="option.pictureUrl"
          />
        }
      </ng-template>
    </openclaw-select-picker>
  `,
  styles: `
    :host {
      --picker-icon-inset: 32px;

      display: block;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelPicker {
  readonly label = input.required<string>();
  readonly options = input.required<readonly ChannelPickerOption[]>();
  readonly value = input<string | null>(null);
  readonly placeholder = input<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly invalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string>();
  readonly triggerId = input<string>();
  readonly placement = input<PickerPlacement>("bottom");
  readonly searchable = input(false, { transform: pickerSearchAttribute });
  readonly loading = input(false, { transform: booleanAttribute });
  readonly error = input<string>();
  readonly clearable = input(false, { transform: booleanAttribute });

  readonly valueChange = output<string>();
  readonly cleared = output();
  readonly opened = output();
  readonly retry = output();

  private readonly picker = viewChild.required(SelectPicker);

  focus(options?: FocusOptions): void {
    this.picker().focus(options);
  }
}
