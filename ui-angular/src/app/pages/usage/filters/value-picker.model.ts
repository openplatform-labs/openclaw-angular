import { computed, signal } from "@angular/core";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import type { MenuEntry, MenuItem } from "../../../shared/floating/menu";
import type { FilterField } from "./filter-fields.service";
import { PickerEmpty, PickerSearch, ValueLabel } from "./value-picker-parts";
import { type ValueOption, valueRows } from "./value-rows";

/** The searchable list of one filter, for a menu of its own or a submenu. */
export class ValuePicker {
  readonly query = signal("");
  private readonly onTop = signal<ReadonlySet<string>>(new Set());

  constructor(
    readonly field: FilterField,
    /** Closes the menu after a choice of one value with Enter. A click does it by itself. */
    private readonly close: () => void,
  ) {}

  private readonly rows = computed(() =>
    valueRows(this.field.options(), this.query(), this.onTop()),
  );
  readonly values = computed(() =>
    [...this.rows().pinned, ...this.rows().rest].map(({ value }) => value),
  );

  readonly entries = computed((): MenuEntry[] => {
    const { pinned, rest } = this.rows();
    const empty = pinned.length + rest.length === 0 && this.field.ready();
    return [
      {
        kind: "content",
        id: "search",
        content: { component: PickerSearch, inputs: { picker: this } },
      },
      {
        kind: "group",
        id: "values",
        class: "usage-value-picker__list",
        items: empty
          ? [
              {
                kind: "content",
                id: "empty",
                content: { component: PickerEmpty, inputs: { query: this.query().trim() } },
              },
            ]
          : [
              ...pinned.map((option) => this.item(option)),
              ...(pinned.length > 0 && rest.length > 0
                ? [{ kind: "separator", id: "pinned-end" } as const]
                : []),
              ...rest.map((option) => this.item(option)),
            ],
      },
    ];
  });

  /** When the list opens: an empty search, and what is selected first. */
  reset(): void {
    this.query.set("");
    this.onTop.set(
      new Set(
        this.field
          .options()
          .filter((option) => option.pinned || this.field.isSelected(option.value))
          .map((option) => option.value),
      ),
    );
  }

  /** Enter in the search field. */
  chooseFirst(): boolean {
    const first = this.query().trim() ? this.values()[0] : undefined;
    if (first === undefined) {
      return false;
    }
    this.field.toggle(first);
    if (!this.field.multiple) {
      this.close();
    }
    return true;
  }

  private item(option: ValueOption): MenuItem {
    const { value, label, secondary, count } = option;
    return {
      id: `value:${value}`,
      label: secondary ? `${label}, ${secondary}` : label,
      type: this.field.multiple ? "checkbox" : "radio",
      checked: this.field.isSelected(value),
      closeOnSelect: !this.field.multiple,
      class: "usage-value-picker__option",
      content: { component: ValueLabel, inputs: { option } },
      details: count === undefined ? undefined : formatNumber(count),
      onSelect: () => this.field.toggle(value),
    };
  }
}
