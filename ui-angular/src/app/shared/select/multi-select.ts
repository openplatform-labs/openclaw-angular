import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import { normalizeCsvOrLooseStringList } from "@openclaw/normalization-core/string-normalization";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { OverlayController } from "../floating/overlay-controller";
import { Spinner } from "../ui/spinner";
import { ListboxNavigation } from "./listbox-navigation";
import { PickerList } from "./picker-list.directive";
import { PickerLoadError, PickerState } from "./picker-state";
import { PickerLeading, type PickerOption } from "./picker-types";
import { PickerWindow } from "./picker-window";

export { PickerLeading } from "./picker-types";

export type MultiSelectOption = PickerOption & {
  /** Found by the search, and handed to the artwork. */
  readonly provider?: string;
};

type Row = MultiSelectOption & { readonly custom?: boolean };

const WINDOWED_FROM = 500;
const normalize = (text: string) => text.toLowerCase().normalize("NFC");
const unchanged = (value: string) => value;
const nothing = () => false;

/** What a value such as "anthropic/claude" says about itself when it is not among the options. */
function optionOf(value: string): MultiSelectOption {
  const slash = value.indexOf("/");
  return { value, label: value, provider: slash > 0 ? value.slice(0, slash) : undefined };
}

let instances = 0;

/**
 * Several choices, shown as chips in the order in which they were made, with a field that searches
 * the rest:
 *
 *     <openclaw-multi-select [label]="'x.fallbacks' | t" [options]="models()" [(value)]="fallbacks">
 *       <ng-template [appPickerLeading]="models()" let-option>…</ng-template>
 *     </openclaw-multi-select>
 *
 * `value` belongs to the parent, as in the picker. With `allowCustom`, Enter also takes a text that is
 * no option, and a comma takes a whole list of them. Text that nobody confirmed is dropped on leaving.
 */
@Component({
  selector: "openclaw-multi-select",
  imports: [
    IconDirective,
    NgTemplateOutlet,
    PickerList,
    PickerLoadError,
    PickerState,
    PickerWindow,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./multi-select.html",
  styleUrls: ["../floating/styles/overlay.css", "./select-picker.css", "./multi-select.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[attr.data-keyboard]": 'keyboard() ? "" : null' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MultiSelect {
  readonly label = input.required<string>();
  readonly options = input.required<readonly MultiSelectOption[]>();
  readonly value = input.required<readonly string[]>();
  readonly placeholder = input("");
  readonly allowCustom = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly invalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string>();
  /** For `<label for="…">`. */
  readonly inputId = input<string>();
  /** Values that are neither offered nor accepted, for example the primary model. */
  readonly isExcluded = input<(value: string) => boolean>(nothing);
  /** Two values with the same key are the same choice. */
  readonly valueKey = input<(value: string) => string>(unchanged);
  readonly loading = input(false, { transform: booleanAttribute });
  readonly error = input<string>();

  readonly valueChange = output<string[]>();
  readonly opened = output();
  readonly retry = output();

  protected readonly baseId = `openclaw-multi-select-${(instances += 1)}`;
  protected readonly icons = { chevronDown, x: iconData.x };
  protected readonly leading = contentChild(PickerLeading);
  protected readonly query = signal("");
  protected readonly keyboard = signal(false);
  private readonly field = viewChild.required<ElementRef<HTMLElement>>("field");
  private readonly input = viewChild.required<ElementRef<HTMLInputElement>>("input");
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");
  private readonly list = viewChild(PickerList);

  protected readonly controller: OverlayController = new OverlayController({
    id: () => this.baseId,
    surface: () => this.surface().nativeElement,
    placement: () => "bottom-start",
    disabled: () => this.disabled(),
    transient: () => true,
    options: () => ({
      exclusiveGroup: "menu",
      reflectTriggerExpanded: false,
      interactionElements: () => [this.field().nativeElement],
    }),
    opened: (open) => {
      if (open) {
        this.opened.emit();
      } else {
        this.navigation.stopTyping();
        this.query.set("");
      }
    },
  });
  readonly isOpen = this.controller.isOpen.asReadonly();

  private readonly byKey = computed(() => {
    const key = this.valueKey();
    const options = new Map<string, MultiSelectOption>();
    for (const option of this.options()) {
      const optionKey = key(option.value);
      if (!options.has(optionKey)) {
        options.set(optionKey, option);
      }
    }
    return options;
  });
  private readonly taken = computed(() => new Set(this.value().map(this.valueKey())));
  protected readonly chips = computed(() =>
    this.value().map((value) => {
      const option = this.byKey().get(this.valueKey()(value));
      return { value, option: option ?? optionOf(value) };
    }),
  );
  protected readonly rows = computed((): readonly Row[] => {
    const key = this.valueKey();
    const isExcluded = this.isExcluded();
    const taken = this.taken();
    const text = this.query().trim();
    const textKey = key(text);
    const search = normalize(text);
    const rows: Row[] = [];
    let exact: Row | undefined;
    for (const option of this.options()) {
      const optionKey = key(option.value);
      if (taken.has(optionKey) || isExcluded(option.value)) {
        continue;
      }
      if (optionKey === textKey) {
        exact = option;
      } else if (
        !search ||
        [option.label, option.value, option.provider, option.description].some(
          (part) => part && normalize(part).includes(search),
        )
      ) {
        rows.push(option);
      }
    }
    if (exact) {
      return [exact, ...rows];
    }
    if (this.allowCustom() && text && !taken.has(textKey) && !isExcluded(text)) {
      rows.push({ ...optionOf(text), custom: true });
    }
    return rows;
  });
  protected readonly navigation = new ListboxNavigation(() => this.rows());
  protected readonly highlighted = this.navigation.highlighted.asReadonly();
  protected readonly windowed = computed(() => this.options().length >= WINDOWED_FROM);
  protected readonly state = computed(() => {
    if (this.loading()) {
      return "loading";
    }
    if (this.error()) {
      return "error";
    }
    return this.rows().length > 0 ? undefined : "empty";
  });

  constructor() {
    afterRenderEffect(() => {
      if (this.disabled() && this.isOpen()) {
        this.controller.close("none");
      }
    });
    inject(DestroyRef).onDestroy(() => this.navigation.stopTyping());
  }

  focus(options?: FocusOptions): void {
    this.input().nativeElement.focus(options);
  }

  open(): void {
    if (this.disabled() || this.isOpen()) {
      return;
    }
    this.navigation.reset();
    const input = this.input().nativeElement;
    this.controller.openFrom(input, { positionAnchor: this.field().nativeElement });
  }

  close(): boolean {
    return this.controller.close();
  }

  protected optionId(value: string): string {
    return `${this.baseId}:${value}`;
  }

  protected activeId(): string | null {
    const value = this.isOpen() ? this.highlighted() : null;
    return value === null ? null : this.optionId(value);
  }

  protected useField(event: Event): void {
    if (this.disabled() || (event.target instanceof Element && event.target.closest("button"))) {
      return;
    }
    this.focus();
    this.open();
  }

  protected type(text: string): void {
    this.query.set(text);
    this.navigation.reset();
    this.open();
  }

  protected keydown(event: KeyboardEvent): void {
    if (this.disabled() || event.isComposing || event.keyCode === 229 || event.defaultPrevented) {
      return;
    }
    const { key } = event;
    this.list()?.useKeyboard();
    if (key.startsWith("Arrow")) {
      this.keyboard.set(true);
    }
    if (key === "," && this.allowCustom()) {
      event.preventDefault();
      this.add(normalizeCsvOrLooseStringList(this.query()));
    } else if (key === "Backspace" && !this.query() && this.value().length > 0) {
      event.preventDefault();
      this.removeAt(this.value().length - 1);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      if (!this.isOpen()) {
        this.open();
      } else {
        this.navigation.move(key === "ArrowDown" ? 1 : -1);
      }
    } else if (this.isOpen()) {
      this.keydownOpen(event);
    }
  }

  protected choose(event: Event, value: string): void {
    event.preventDefault();
    const row = this.rows().find((candidate) => candidate.value === value);
    if (row && !row.disabled) {
      this.add(row.custom ? normalizeCsvOrLooseStringList(this.query()) : [row.value]);
    }
  }

  protected removeAt(index: number): void {
    if (this.disabled()) {
      return;
    }
    this.valueChange.emit(this.value().filter((_, position) => position !== index));
    this.focus();
  }

  protected retryLoading(): void {
    // The button goes away with the error. The focus must not go with it and close the list.
    this.focus();
    this.retry.emit();
  }

  private keydownOpen(event: KeyboardEvent): void {
    const highlighted = this.highlighted();
    switch (event.key) {
      case "Escape":
        this.controller.overlay.keydown(event);
        return;
      case "Enter":
        event.preventDefault();
        if (highlighted !== null) {
          this.choose(event, highlighted);
        }
        return;
      case "Tab":
        // The retry button is the next stop.
        if (this.state() !== "error" || event.shiftKey) {
          this.controller.close("return");
        }
    }
  }

  private add(values: readonly string[]): void {
    const key = this.valueKey();
    const taken = new Set(this.taken());
    const additions: string[] = [];
    for (const text of values) {
      const value = text.trim();
      const valueKey = key(value);
      const isOffered = !this.isExcluded()(value) && !this.byKey().get(valueKey)?.disabled;
      if (value && !taken.has(valueKey) && isOffered) {
        taken.add(valueKey);
        additions.push(value);
      }
    }
    this.query.set("");
    if (additions.length > 0) {
      this.valueChange.emit([...this.value(), ...additions]);
    }
    this.navigation.reset();
  }
}
