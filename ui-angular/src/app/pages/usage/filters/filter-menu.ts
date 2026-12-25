import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import chat from "@carbon/icons/es/chat/16.js";
import cloud from "@carbon/icons/es/cloud/16.js";
import cube from "@carbon/icons/es/cube/16.js";
import filterIcon from "@carbon/icons/es/filter/16.js";
import search from "@carbon/icons/es/search/16.js";
import tools from "@carbon/icons/es/tools/16.js";
import users from "@carbon/icons/es/user--multiple/16.js";
import warning from "@carbon/icons/es/warning--alt/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { Spinner } from "../../../shared/ui/spinner";
import { UsagePageStore } from "../state/usage-page.store";
import {
  FILTER_KEYS,
  type FilterField,
  FilterFields,
  type FilterKey,
  selectionLabel,
} from "./filter-fields.service";
import { ImeField, isPlainEnter } from "./ime";
import { ValuePicker } from "./value-picker.model";

const ICONS = {
  creator: users,
  channel: chat,
  provider: cloud,
  model: cube,
  tool: tools,
} satisfies Record<FilterKey, unknown>;

/** The text query at the top of the menu. */
@Component({
  selector: "app-usage-query-field",
  imports: [IconDirective, ImeField, Spinner, TranslatePipe],
  template: `
    @if (store.querySubmitting()) {
      <app-spinner [size]="14" />
    } @else {
      <svg [appIcon]="search"></svg>
    }
    <input
      #query
      appUsageImeField
      type="text"
      data-form-control
      data-initial-focus
      autocomplete="off"
      spellcheck="false"
      [attr.aria-label]="'usage.query.placeholder' | t"
      [attr.aria-busy]="store.querySubmitting() ? 'true' : null"
      [attr.title]="'usage.query.placeholder' | t"
      [attr.placeholder]="'usage.query.short' | t"
      [value]="store.filters().queryDraft"
      (input)="store.changeQueryDraft(query.value)"
      (focus)="query.setSelectionRange(query.value.length, query.value.length)"
      (keydown)="keydown($event, query)"
    />
  `,
  host: { class: "usage-filter-menu__query" },
  styles: `
    :host {
      display: flex;
      flex: none;
      gap: 8px;
      align-items: center;
      height: 40px;
      margin: calc(-1 * var(--menu-padding)) calc(-1 * var(--menu-padding)) var(--menu-padding);
      padding: 0 12px;
      border-bottom: 1px solid var(--border);
      color: var(--muted);
    }

    :host:has(input:focus-visible) {
      border-bottom-color: var(--ring);
      box-shadow: 0 1px 0 var(--ring);
    }

    svg {
      flex: none;
      width: 14px;
      height: 14px;
    }

    input {
      flex: 1;
      min-width: 0;
      height: 100%;
      padding: 0;
      border: 0;
      outline: 0;
      background: none;
      color: var(--text-strong);
      font: inherit;
      font-size: var(--control-ui-text-sm);

      &::placeholder {
        color: var(--text-tertiary);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueryMenuField {
  protected readonly store = inject(UsagePageStore);
  protected readonly search = search;

  protected keydown(event: KeyboardEvent, field: HTMLInputElement): void {
    const row =
      event.key === "ArrowDown" && !event.isComposing
        ? field.closest('[role="menu"]')?.querySelector<HTMLElement>('[role^="menuitem"]')
        : undefined;
    if (!row && !isPlainEnter(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (row) {
      row.focus();
    } else {
      this.store.applyQuery();
    }
  }
}

/** Every filter behind one button: the text query with suggestions, and a submenu for each field. */
@Component({
  selector: "app-usage-filter-menu",
  imports: [IconButton, Menu, MenuTrigger, TranslatePipe],
  template: `
    <button
      appIconButton
      class="usage-filter-menu__trigger"
      [icon]="filterIcon"
      [label]="'usage.filters.title' | t"
      [appMenuTrigger]="menu"
    ></button>
    <app-menu
      #menu
      panelClass="usage-filter-menu__panel"
      placement="bottom-end"
      [label]="'usage.filters.title' | t"
      [items]="items"
    />
  `,
  styleUrl: "./menus.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "usage-filter-menu", "[style.display]": "'inline-flex'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterMenu {
  private readonly filters = inject(FilterFields);
  private readonly menu = viewChild.required(Menu);
  protected readonly filterIcon = filterIcon;
  private readonly pickers = new Map(
    FILTER_KEYS.map((key) => [
      key,
      new ValuePicker(this.filters.fields[key], () => this.menu().close()),
    ]),
  );

  protected readonly items = computed((): MenuEntry[] => {
    const { filters } = this;
    const suggestions = /\S$/u.test(filters.draft()) ? filters.suggestions() : [];
    return [
      { kind: "content", id: "query", content: { component: QueryMenuField } },
      ...suggestions.map(({ value, label }): MenuItem => ({
        id: `suggest:${value}`,
        label,
        class: "usage-filter-menu__suggestion",
        closeOnSelect: false,
        onSelect: () => filters.applySuggestion(value),
      })),
      // The query has a line of its own.
      ...(suggestions.length > 0 ? [{ kind: "separator" as const, id: "query-end" }] : []),
      ...[...this.pickers].map(([key, picker]): MenuItem => ({
        id: `field:${key}`,
        label: picker.field.label(),
        icon: ICONS[key],
        details: selectionLabel(picker.field),
        class: "usage-filter-menu__field",
        onBeforeShow: () => picker.reset(),
        children: picker.entries,
      })),
      { kind: "separator", id: "fields-end" },
      {
        id: "has-errors",
        label: t("usage.filters.hasErrors"),
        icon: warning,
        type: "checkbox",
        checked: filters.hasErrors(),
        closeOnSelect: false,
        class: "usage-filter-menu__field",
        onSelect: () => filters.toggleErrors(),
      },
    ];
  });
}

/** One filter with a menu of its own. The content is the inside of the button. */
@Component({
  selector: "app-usage-value-picker",
  imports: [Menu, MenuTrigger],
  template: `
    <button type="button" [appMenuTrigger]="menu" [attr.aria-label]="label()">
      <ng-content />
    </button>
    <app-menu
      #menu
      panelClass="usage-value-picker"
      [label]="label()"
      [placement]="placement()"
      [items]="items"
      (beforeShow)="picker().reset()"
    />
  `,
  styleUrl: "./menus.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ValuePickerMenu {
  readonly field = input.required<FilterField>();
  readonly label = input.required<string>();
  readonly placement = input<"bottom-start" | "top-start">("bottom-start");

  private readonly menu = viewChild.required(Menu);
  protected readonly picker = computed(
    () => new ValuePicker(this.field(), () => this.menu().close()),
  );
  protected readonly items = () => this.picker().entries();
}
