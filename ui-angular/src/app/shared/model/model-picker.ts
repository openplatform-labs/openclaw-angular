import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  modelPickerOptions,
  type ModelPickerOption,
  type ModelPickerParams,
} from "@ui/components/model-picker-options.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { CdsTextInput } from "../carbon/elements/text-input";
import {
  PickerGroupLeading,
  PickerLeading,
  type PickerPlacement,
  SelectPicker,
} from "../select/select-picker";
import { ProviderIcon } from "./provider-icon";
import { injectProviderCatalog } from "./provider-presentation";

export type { ModelPickerOption };
export type CustomModel = NonNullable<ModelPickerParams["custom"]>;

/**
 * One model out of a catalog of any size, with the icons of the providers:
 *
 *     <app-model-picker [label]="'x.model' | t" [options]="models()" [value]="model()"
 *       groupByProvider (valueChange)="save($event)" />
 *
 * The selected model comes first. `value` belongs to the parent, and an unknown one stays visible.
 * With `custom` the list ends with an entry that opens a field for any other model.
 */
@Component({
  selector: "app-model-picker",
  imports: [CdsTextInput, PickerGroupLeading, PickerLeading, ProviderIcon, SelectPicker],
  template: `
    <openclaw-select-picker
      searchable
      menuClass="model-picker__menu"
      [phoneSheet]="false"
      [showOptionTooltips]="false"
      [triggerId]="pickerId()"
      [label]="label()"
      [options]="choices().options"
      [value]="value()"
      [disabled]="disabled()"
      [invalid]="invalid()"
      [describedBy]="describedBy()"
      [triggerTitle]="triggerTitle()"
      [placement]="placement()"
      [searchPlaceholder]="searchPlaceholder()"
      [showSelectedDescription]="showSelectedDetail()"
      [groupBy]="groupBy()"
      (opened)="opened.emit()"
      (valueChange)="choose($event)"
    >
      <ng-template [appPickerLeading]="choices().options" let-option>
        @if (option.provider; as provider) {
          <app-provider-icon [provider]="provider" />
        }
      </ng-template>
      <ng-template appPickerGroupLeading let-group>
        <app-provider-icon [provider]="group.id" [size]="16" />
      </ng-template>
    </openclaw-select-picker>
    @if (custom(); as custom) {
      @if (customShown()) {
        <cds-text-input
          #customField
          hideLabel
          size="sm"
          autocomplete="off"
          [attr.id]="custom.id"
          [label]="custom.label"
          [placeholder]="custom.placeholder ?? ''"
          [invalid]="custom.invalid ?? false"
          [disabled]="disabled()"
          [value]="value()"
          (valueChange)="typing($event)"
          (focusout)="finish(customField.value)"
          (keydown)="enter($event, customField.value)"
        />
      }
    }
  `,
  styles: `
    app-model-picker {
      --picker-icon-inset: 28px;

      display: grid;
      gap: 6px;
      min-width: 0;

      .picker-select__label {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .model-picker__menu {
      .picker-select__option {
        min-height: 32px;
        padding-block: 6px;
      }

      .picker-select__copy {
        flex: 1;
      }

      .picker-select__description {
        overflow-wrap: anywhere;
      }
    }
  `,
  // The list belongs to the picker, but its rows are taller here.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelPicker {
  /** The name of the field, also for the list. */
  readonly label = input.required<string>();
  readonly options = input.required<readonly ModelPickerOption[]>();
  readonly value = input.required<string>();
  /** The id of the trigger, for `<label for="…">`. */
  readonly pickerId = input<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly invalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string>();
  readonly triggerTitle = input<string>();
  readonly placement = input<PickerPlacement>("bottom");
  readonly searchPlaceholder = input<string>();
  readonly showSelectedDetail = input(false, { transform: booleanAttribute });
  /** Groups the list by provider. A grouped list is not windowed, so leave it out for big catalogs. */
  readonly groupByProvider = input(false, { transform: booleanAttribute });
  readonly custom = input<CustomModel>();

  readonly valueChange = output<string>();
  readonly opened = output();

  private readonly catalog = injectProviderCatalog();
  private readonly injector = inject(Injector);
  private readonly picker = viewChild.required(SelectPicker);
  private readonly customField =
    viewChild<ElementRef<HTMLElementTagNameMap["cds-text-input"]>>("customField");

  private readonly customLabel = computed(() => this.custom()?.label);
  protected readonly choices = computed(() => {
    const label = this.customLabel();
    return modelPickerOptions({
      options: this.options(),
      value: this.value(),
      custom: label === undefined ? undefined : { label },
    });
  });
  protected readonly groupBy = computed(() =>
    this.groupByProvider()
      ? ({ provider }: ModelPickerOption) =>
          provider ? { id: provider, label: this.catalog.displayLabel(provider) } : undefined
      : undefined,
  );

  /** What the field last reported. A model of the list must not take the field away while typing. */
  private typed: string | undefined;
  protected readonly customShown = linkedSignal<{ value: string; known: boolean }, boolean>({
    source: () => ({ value: this.value(), known: this.choices().selectedIndex >= 0 }),
    computation: ({ value, known }, previous) =>
      !known || (previous?.value === true && value === this.typed),
  });

  focus(options?: FocusOptions): void {
    this.picker().focus(options);
  }

  protected choose(value: string): void {
    this.typed = undefined;
    if (this.custom() && value === this.choices().customValue) {
      this.customShown.set(true);
      afterNextRender(
        async () => {
          const field = this.customField()?.nativeElement;
          await field?.updateComplete;
          field?.focus();
        },
        { injector: this.injector },
      );
      return;
    }
    this.customShown.set(false);
    this.valueChange.emit(value);
  }

  protected typing(value: string): void {
    if (this.custom()?.commit !== "change") this.commit(value);
  }

  protected finish(value: string): void {
    if (this.custom()?.commit === "change" && value !== this.value() && value !== this.typed) {
      this.commit(value);
    }
  }

  protected enter(event: KeyboardEvent, value: string): void {
    if (event.key === "Enter" && !isComposingKeyboardEvent(event)) this.finish(value);
  }

  private commit(value: string): void {
    this.typed = value;
    this.valueChange.emit(value);
  }
}
