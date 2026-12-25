import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { resolveConfigFieldPresentation } from "@ui/components/config-form.node.shared.ts";
import { SettingsSegmented } from "../../settings-kit/settings-segmented";
import { SettingsSelect } from "../../settings-kit/settings-select";
import { SettingsToggleRow } from "../../settings-kit/settings-toggle-row";
import { Checkbox } from "../../ui/checkbox";
import { Switch } from "../../ui/switch";
import { ConfigBoolean } from "../config-boolean";
import { ConfigSegmented, ConfigSelect } from "../config-choice";
import { ConfigCollectionDraft } from "../config-collection-draft";

/**
 * Test support only: the choices of the settings kit with the markup of the original UI. Its tests
 * read and change native controls, while the kit draws Carbon elements. The inputs, and how a
 * refused change goes back, are those of the kit. config-choice.spec.ts tests the kit's own.
 */
let instances = 0;

@Component({
  selector: "app-settings-select",
  template: `
    <select
      #field
      class="settings-select"
      [attr.aria-label]="name()"
      [attr.aria-describedby]="summaryId()"
      [attr.aria-required]="required() ? 'true' : null"
      [disabled]="disabled()"
      (change)="change(field)"
    >
      @for (option of options(); track option.value) {
        <option
          [value]="option.value"
          [disabled]="option.disabled ?? false"
          [selected]="option.value === value()"
        >
          {{ option.label }}
        </option>
      }
    </select>
  `,
})
class NativeSelect {
  readonly value = model.required<string>();
  readonly options =
    input.required<readonly { value: string; label: string; disabled?: boolean }[]>();
  readonly label = input("");
  readonly disabled = input(false);
  readonly required = input(false);
  readonly accept = input<(value: string) => boolean>();

  private readonly owner = inject(ConfigSelect);
  /** The kit's list has "Required" and the summary in its name. Here the row keeps them. */
  protected readonly name = computed(() => this.label().split(". ")[0]);
  protected readonly summaryId = computed(
    () => resolveConfigFieldPresentation(this.owner.params()).helpId,
  );

  protected change(field: HTMLSelectElement): void {
    if (this.accept()?.(field.value) === false) field.value = this.value();
    else this.value.set(field.value);
  }
}

@Component({
  selector: "app-settings-segmented",
  template: `
    <div
      class="settings-segmented"
      role="radiogroup"
      [attr.aria-label]="label()"
      [attr.aria-describedby]="describedBy()"
      [attr.aria-required]="required() ? 'true' : null"
    >
      @for (option of options(); track option.value; let index = $index) {
        <label class="settings-segmented__btn">
          <input
            #field
            type="radio"
            [name]="id"
            [value]="option.value"
            [checked]="option.value === value()"
            [disabled]="disabled()"
            (click)="press(option.value, field)"
            (keydown)="move($event, index)"
          />
          <span>{{ option.label }}</span>
        </label>
      }
    </div>
  `,
})
class NativeSegmented {
  readonly value = model.required<string>();
  readonly options = input.required<readonly { value: string; label: string }[]>();
  readonly label = input("");
  readonly describedBy = input<string>();
  readonly disabled = input(false);
  readonly required = input(false);
  readonly accept = input<(value: string) => boolean>();
  readonly reselect = output<string>();

  protected readonly id = `native-segmented-${(instances += 1)}`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected press(value: string, field: HTMLInputElement): void {
    if (value === this.value()) this.reselect.emit(value);
    else if (this.accept()?.(value) === false) {
      queueMicrotask(() => {
        field.checked = false;
        for (const radio of this.host.querySelectorAll("input")) {
          radio.checked = radio.value === this.value();
        }
      });
    } else this.value.set(value);
  }

  protected move(event: KeyboardEvent, index: number): void {
    if (event.key === "ArrowRight") this.host.querySelectorAll("input")[index + 1]?.click();
  }
}

@Component({
  selector: "app-switch",
  template: `
    <span hidden [id]="id">{{ label() }}</span>
    <input
      #field
      type="checkbox"
      role="switch"
      class="settings-toggle__input"
      [attr.aria-labelledby]="id"
      [checked]="checked()"
      [disabled]="disabled()"
      (change)="change(field)"
    />
  `,
})
class NativeSwitch {
  readonly checked = model(false);
  readonly label = input("");
  readonly description = input<string>();
  readonly disabled = input(false);
  readonly pending = input(false);
  readonly saving = input(false);
  readonly readOnly = input(false);
  readonly accept = input<(checked: boolean) => boolean>();

  protected readonly id = `native-switch-${(instances += 1)}`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  click(): void {
    this.host.querySelector("input")?.click();
  }

  protected change(field: HTMLInputElement): void {
    if (this.accept()?.(field.checked) === false) field.checked = this.checked();
    else this.checked.set(field.checked);
  }
}

/** The tag itself behaves as the input, because the original tests find it by an attribute there. */
@Component({
  selector: "app-checkbox",
  template: "",
  host: { "(change)": "change()" },
})
class NativeCheckbox {
  readonly checked = model(false);
  readonly label = input("");
  readonly hideLabel = input(false);
  readonly disabled = input(false);
  readonly accept = input<(checked: boolean) => boolean>();

  private next = false;

  constructor() {
    Object.defineProperty(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement, "checked", {
      get: () => this.checked(),
      set: (value: boolean) => (this.next = value),
    });
  }

  protected change(): void {
    if (this.accept()?.(this.next) !== false) this.checked.set(this.next);
  }
}

/** Call it in `beforeEach`. */
export function useNativeControls(): void {
  replace(ConfigSelect, SettingsSelect, NativeSelect);
  replace(ConfigSegmented, SettingsSegmented, NativeSegmented);
  replace(ConfigBoolean, Switch, NativeSwitch);
  replace(SettingsToggleRow, Switch, NativeSwitch);
  replace(ConfigCollectionDraft, Checkbox, NativeCheckbox);
}

function replace(owner: Type<unknown>, control: Type<unknown>, stand: Type<unknown>): void {
  TestBed.overrideComponent(owner, {
    remove: { imports: [control], styleUrls: [] },
    add: { imports: [stand] },
  });
}
