import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import { iconData, type IconName } from "@ui/components/icon-data.ts";
import type { OverlayNativeAdapter } from "@ui/components/overlay-types.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { PhoneSheetChrome, PhoneSheetLayout } from "../floating/menu-sheet";
import { OverlayController, type OverlayPlacement } from "../floating/overlay-controller";
import { SubmenuHover } from "../floating/submenu-hover";
import { HeaderSearch, HeaderSearchField } from "../ui/header-search";
import { IconButton } from "../ui/icon-button";
import { iconFor } from "../ui/icons";
import { KeyboardHintsService } from "../ui/kbd";
import { Spinner } from "../ui/spinner";
import { ListboxNavigation } from "./listbox-navigation";
import { PickerList } from "./picker-list.directive";
import { PickerLoadError, PickerState } from "./picker-state";
import {
  type PickerGroup,
  PickerGroupLeading,
  PickerHeader,
  PickerLeading,
  type PickerOption,
  type PickerPlacement,
  PickerRow,
  type PickerRowContext,
  pickerSearchAttribute,
  PickerTrigger,
} from "./picker-types";
import { PickerWindow } from "./picker-window";

export * from "./picker-types";

type Section<Option> = {
  readonly group?: PickerGroup;
  readonly options: Option[];
  readonly expanded: boolean;
};

/** From here on only the options in view are in the document. */
const WINDOWED_FROM = 500;
/** A shorter list has no search field of its own accord, and is no sheet on a phone. */
const SHORT_LIST = 8;

/** The list of `sheet` is a page inside another surface, and no popover. */
const pageAdapter: OverlayNativeAdapter = {
  isOpen: (surface) => !surface.hidden,
  show: (surface) => {
    surface.hidden = false;
  },
  hide: (surface) => {
    surface.hidden = true;
  },
};

const normalize = (text: string) => text.toLocaleLowerCase().normalize("NFC");
const sameItems = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

@Directive({ selector: "ng-template[appPickerOptionRow]" })
class OptionRowTemplate<Option extends PickerOption> {
  readonly appPickerOptionRow = input.required<readonly Option[]>();

  static ngTemplateContextGuard<Option extends PickerOption>(
    _directive: OptionRowTemplate<Option>,
    context: unknown,
  ): context is PickerRowContext<Option> & { readonly grouped?: boolean } {
    return true;
  }
}

let instances = 0;

/**
 * One choice out of a list that opens beside its trigger:
 *
 *     <openclaw-select-picker [label]="'x.model' | t" [options]="models()" [(value)]="model" />
 *
 * `value` belongs to the parent: the picker shows what it is given, so a choice that the parent does
 * not store changes nothing. A value that is not among the options is shown as it is, and `""` is an
 * option like any other. `[clearable]` adds a button that emits `cleared`, for the parent to set null.
 *
 * The focus stays on the list or its search field, and `aria-activedescendant` names the option. On a
 * phone a list of more than eight options comes up as a sheet. From 500 options on only those in view
 * are rendered, unless they are grouped.
 */
@Component({
  selector: "openclaw-select-picker",
  imports: [
    HeaderSearch,
    HeaderSearchField,
    IconButton,
    IconDirective,
    NgTemplateOutlet,
    OptionRowTemplate,
    PhoneSheetChrome,
    PickerList,
    PickerLoadError,
    PickerState,
    PickerWindow,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./select-picker.html",
  styleUrls: ["../floating/styles/overlay.css", "./select-picker.css"],
  // The sheet, the multi-select and the owners of row templates style the same classes.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "picker-select",
    "[class.picker-select--submenu]": 'variant() === "submenu"',
    "[class.picker-select--plain]": 'variant() === "plain"',
    "[class.picker-select--sheet]": "sheet()",
    "[attr.data-keyboard]": 'keyboard() ? "" : null',
    "(pointerenter)": "hover($event, true)",
    "(pointerleave)": "hover($event, false)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectPicker<Option extends PickerOption = PickerOption> {
  /** The name of the field. The trigger shows it while nothing is selected. */
  readonly label = input.required<string>();
  readonly options = input.required<readonly Option[]>();
  readonly value = input<string | null>(null);
  readonly placeholder = input<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** The value stays easy to read and the trigger keeps the focus, but the list does not open. */
  readonly readOnly = input(false, { transform: booleanAttribute });
  readonly invalid = input(false, { transform: booleanAttribute });
  /** The id of a text about the field, for example its error. */
  readonly describedBy = input<string>();
  /** For `<label for="…">`. */
  readonly triggerId = input<string>();
  readonly triggerTitle = input<string>();
  /** The accessible name of the trigger. By default the label and what is selected. */
  readonly triggerLabel = input<string>();
  readonly triggerIcon = input<IconName>();
  readonly placement = input<PickerPlacement>("bottom");
  /**
   * `submenu` is a row of a menu or panel with its list at the side; it also opens under the mouse.
   * `plain` leaves the look of the trigger to its `appPickerTrigger` template.
   */
  readonly variant = input<"field" | "submenu" | "plain">("field");
  /** Shows the list as a page over the positioned element around it. Read once. */
  readonly sheet = input(false, { transform: booleanAttribute });
  /** Whether the list is a sheet on a phone. By default a list of more than eight options is. */
  readonly phoneSheet = input<boolean | undefined, boolean | "" | undefined>(undefined, {
    transform: (value) => value === "" || value,
  });
  readonly searchable = input(false, { transform: pickerSearchAttribute });
  readonly searchPlaceholder = input<string>();
  readonly groupBy = input<(option: Option) => PickerGroup | undefined>();
  /** The value as a tooltip of its row. */
  readonly showOptionTooltips = input(true, { transform: booleanAttribute });
  readonly showSelectedDescription = input(false, { transform: booleanAttribute });
  readonly menuClass = input("");
  /** A second name for the parts of the picker: `agent-select` adds `agent-select__label`. */
  readonly partClass = input<string>();
  /** The options are on their way. Those that are there already can be used. */
  readonly loading = input(false, { transform: booleanAttribute });
  /** Why the options could not be loaded. Adds a button that emits `retry`. */
  readonly error = input<string>();
  /** For a list without options. By default "No matches". */
  readonly emptyText = input<string>();
  readonly clearable = input(false, { transform: booleanAttribute });

  readonly valueChange = output<string>();
  readonly cleared = output();
  readonly opened = output();
  readonly closed = output();
  readonly retry = output();

  protected readonly baseId = `openclaw-picker-${(instances += 1)}`;
  protected readonly locked = computed(() => this.disabled() || this.readOnly());
  protected readonly icons = {
    check: iconData.check,
    chevronDown,
    chevronLeft: iconData.chevronLeft,
    x: iconData.x,
  };
  protected readonly leading = contentChild(PickerLeading);
  protected readonly groupLeading = contentChild(PickerGroupLeading);
  protected readonly rowContent = contentChild(PickerRow);
  protected readonly triggerContent = contentChild(PickerTrigger);
  protected readonly header = contentChild(PickerHeader);

  protected readonly partClasses = computed(() => {
    const name = this.partClass();
    const part = (suffix: string) => (name ? `${name}__${suffix}` : "");
    return {
      trigger: part("trigger"),
      label: part("label"),
      badge: part("badge"),
      chevron: part("chevron"),
      option: part("option"),
      /** The attributes by which the browser tests of ui/src find the options of its agent picker. */
      agents: name === "agent-select",
    };
  });

  protected readonly query = signal("");
  protected readonly searching = signal(false);
  /** The keyboard is in use, so the highlighted row gets a line around it. */
  protected readonly keyboard = signal(false);
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly hints = inject(KeyboardHintsService);
  private readonly sheetLayout = inject(PhoneSheetLayout);
  private readonly triggerRef = viewChild.required<ElementRef<HTMLButtonElement>>("trigger");
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");
  private readonly list = viewChild(PickerList);
  private readonly back = viewChild("back", { read: ElementRef });
  private readonly search = viewChild(HeaderSearchField);
  private openedByHover = false;
  private pageScroll: { readonly root: Element; readonly top: number } | undefined;

  protected readonly controller: OverlayController = new OverlayController({
    id: () => this.baseId,
    surface: () => this.surface().nativeElement,
    placement: () => this.resolvedPlacement(),
    disabled: () => this.locked(),
    transient: () => true,
    options: () => ({
      exclusiveGroup: "menu",
      native: this.sheet() ? pageAdapter : undefined,
      reflectTriggerExpanded: false,
      onInitialFocus: (edge) => this.focusInitially(edge),
    }),
    opened: (open) => this.changed(open),
  });

  readonly isOpen = this.controller.isOpen.asReadonly();
  private readonly submenu = new SubmenuHover({
    isOpen: this.isOpen,
    trigger: () => this.trigger,
    surface: () => this.surface().nativeElement,
    open: () => {
      this.keyboard.set(false);
      this.openedByHover = true;
      this.show("none");
    },
    close: () => {
      this.controller.close(this.controller.overlay.containsFocus() ? "return" : "none");
    },
  });

  protected readonly selected = computed(() =>
    this.allOptions().find((option) => option.value === this.value()),
  );
  private readonly allOptions = computed((): readonly Option[] => {
    const value = this.value();
    const options = this.options();
    if (value === null || value === "" || options.some((option) => option.value === value)) {
      return options;
    }
    // Of an unknown value only the fields of PickerOption are known. Templates have to expect that.
    return [...options, { value, label: value } as Option];
  });
  private readonly catalog = computed(() => {
    const groupBy = this.groupBy();
    return this.allOptions().map((option) => ({ option, group: groupBy?.(option) }));
  });
  private readonly searchTexts = computed(() =>
    this.catalog().map(({ option, group }) =>
      normalize([option.label, option.value, option.description, group?.label].join(" ")),
    ),
  );
  /** First the options without a group, then the groups. */
  protected readonly sections = computed((): Section<Option>[] => {
    const terms = normalize(this.query()).split(/\s+/u).filter(Boolean);
    const texts = terms.length > 0 ? this.searchTexts() : undefined;
    const collapsed = this.collapsed();
    const ungrouped: Section<Option> = { options: [], expanded: true };
    const groups = new Map<string, Section<Option>>();
    for (const [index, { option, group }] of this.catalog().entries()) {
      if (texts && !terms.every((term) => texts[index]?.includes(term))) {
        continue;
      }
      let section = group ? groups.get(group.id) : ungrouped;
      if (!section) {
        section = {
          group,
          options: [],
          expanded: Boolean(texts) || !collapsed.has(group?.id ?? ""),
        };
        groups.set(group?.id ?? "", section);
      }
      section.options.push(option);
    }
    return [ungrouped, ...groups.values()];
  });
  /** What the arrow keys reach. */
  protected readonly rows = computed(
    (): readonly Option[] => {
      const [only, ...others] = this.sections().filter((section) => section.expanded);
      return others.length > 0
        ? [only, ...others].flatMap((s) => s?.options ?? [])
        : (only?.options ?? []);
    },
    { equal: sameItems },
  );
  protected readonly navigation = new ListboxNavigation(
    () => this.rows(),
    () => this.value(),
  );
  protected readonly highlighted = this.navigation.highlighted.asReadonly();

  protected readonly asSheet = computed(() => this.controller.mounted() && this.isSheetHere());
  private readonly isSheetHere = computed(
    () =>
      this.sheetLayout.active() &&
      !this.sheet() &&
      this.variant() !== "submenu" &&
      (this.phoneSheet() ?? this.allOptions().length > SHORT_LIST),
  );
  protected readonly windowed = computed(
    () => !this.groupBy() && this.allOptions().length >= WINDOWED_FROM,
  );
  /** The widest texts of a windowed list, whose rows give it no width themselves. */
  protected readonly widest = computed(() => {
    const longest = (texts: readonly (string | undefined)[], count: number) =>
      [...new Set(texts)]
        .filter((text) => text !== undefined)
        .toSorted((a, b) => b.length - a.length)
        .slice(0, count)
        .join("\n");
    const options = this.allOptions();
    return {
      labels: longest(
        options.map(({ label }) => label),
        12,
      ),
      descriptions: longest(
        options.map(({ description }) => description),
        4,
      ),
      badge: longest(
        options.map(({ badgeText }) => badgeText),
        1,
      ),
    };
  });
  protected readonly state = computed(() => {
    if (this.loading()) {
      return "loading";
    }
    if (this.error()) {
      return "error";
    }
    return this.sections().some((section) => section.options.length > 0) ? undefined : "empty";
  });

  protected readonly name = computed(() => {
    const own = this.triggerLabel();
    const selected = this.selected();
    if (own !== undefined) {
      return own;
    }
    const text = selected
      ? [
          selected.label,
          selected.badgeText,
          this.showSelectedDescription() ? selected.description : undefined,
        ]
          .filter(Boolean)
          .join(" · ")
      : this.placeholder();
    return text ? `${this.label()}: ${text}` : this.label();
  });
  protected readonly chevron = computed(() => {
    const own = this.triggerIcon();
    if (this.variant() === "submenu" || this.sheet()) {
      return iconData.chevronRight;
    }
    return own ? iconFor(own) : chevronDown;
  });
  /** The lists that the trigger and the search field belong to. */
  protected readonly controls = computed(() =>
    this.groupBy()
      ? this.sections()
          .map((_, index) => this.groupId(index))
          .join(" ")
      : this.baseId,
  );

  constructor() {
    afterRenderEffect(() => {
      if (this.locked() && this.isOpen()) {
        this.controller.close("none");
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.submenu.stop();
      this.navigation.stopTyping();
    });
  }

  get trigger(): HTMLButtonElement {
    return this.triggerRef().nativeElement;
  }

  focus(options?: FocusOptions): void {
    this.trigger.focus(options);
  }

  open(): void {
    this.show("first");
  }

  close(): boolean {
    return this.controller.close();
  }

  toggle(): void {
    this.submenu.stop();
    this.keyboard.set(false);
    if (!this.isOpen()) {
      this.show("first");
    } else if (this.openedByHover) {
      // The click that follows the mouse onto the trigger.
      this.openedByHover = false;
    } else {
      this.controller.close();
    }
  }

  protected optionId(value: string): string {
    return `${this.baseId}:${value}`;
  }

  protected groupId(index: number): string {
    return `${this.baseId}-group-${index}`;
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229 || event.defaultPrevented || this.locked()) {
      return;
    }
    this.list()?.useKeyboard();
    const editing = event.target instanceof HTMLInputElement;
    if (!editing || event.key.startsWith("Arrow")) {
      this.keyboard.set(true);
    }
    if (this.isOpen()) {
      this.keydownOpen(event, editing);
    } else {
      this.keydownClosed(event);
    }
  }

  protected activeId(): string | null {
    const value = this.highlighted();
    return value === null ? null : this.optionId(value);
  }

  /** In a native `<label>` a click that nobody uses would click the trigger as well. */
  protected choose(event: Event, option: Option): void {
    event.preventDefault();
    this.commit(option.value);
  }

  protected toggleGroup(id: string): void {
    this.collapsed.update((collapsed) => {
      const next = new Set(collapsed);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  protected clear(event: Event): void {
    event.stopPropagation();
    event.preventDefault();
    this.controller.close("none");
    this.focus({ preventScroll: true });
    this.cleared.emit();
  }

  protected retryLoading(): void {
    // The button goes away with the error. The focus must not go with it and close the list.
    this.focusList();
    this.retry.emit();
  }

  protected hover(event: PointerEvent, inside: boolean): void {
    if (this.variant() !== "submenu" || this.sheet() || event.pointerType !== "mouse") {
      return;
    }
    if (inside) {
      this.submenu.enter(this.trigger);
    } else {
      this.submenu.leave(event);
    }
  }

  private show(edge: "first" | "last" | "none", key?: string): void {
    if (this.locked() || this.isOpen()) {
      return;
    }
    this.query.set("");
    this.collapsed.set(new Set());
    const searchable = this.searchable();
    this.searching.set(
      searchable === "always" ||
        (searchable && (Boolean(this.groupBy()) || this.allOptions().length > SHORT_LIST)),
    );
    this.navigation.reset();
    if (!this.controller.openFrom(this.trigger, { focus: edge }) || !key) {
      return;
    }
    if (this.searching()) {
      this.query.set(key);
    } else {
      this.navigation.type(key);
    }
  }

  private changed(open: boolean): void {
    if (open) {
      const root = this.surface().nativeElement.offsetParent;
      if (this.sheet() && root) {
        this.pageScroll = { root, top: root.scrollTop };
        root.scrollTop = 0;
      }
      this.opened.emit();
      return;
    }
    this.navigation.stopTyping();
    this.openedByHover = false;
    if (this.pageScroll) {
      this.pageScroll.root.scrollTop = this.pageScroll.top;
      this.pageScroll = undefined;
    }
    this.closed.emit();
  }

  private focusInitially(edge: "first" | "last"): void {
    if (edge === "last") {
      this.navigation.startAtEnd();
    }
    if (this.sheet() && !this.keyboard()) {
      (this.back()?.nativeElement as HTMLElement | undefined)?.focus({ preventScroll: true });
    } else {
      this.focusList();
    }
  }

  /** The search field, except where that would bring up the keyboard of a phone. */
  private focusList(): void {
    const field =
      this.searching() && !this.isSheetHere() && this.hints.visible()
        ? this.search()?.element
        : undefined;
    if (field) {
      field.focus({ preventScroll: true });
    } else {
      this.list()?.focus();
    }
  }

  private keydownClosed(event: KeyboardEvent): void {
    const { key } = event;
    const printable = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (this.clearable() && this.value() !== null && (key === "Delete" || key === "Backspace")) {
      this.clear(event);
      return;
    }
    if (
      !printable &&
      !["ArrowDown", "ArrowUp", "Enter"].includes(key) &&
      !(this.variant() === "submenu" && key === this.sideKeys().open)
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.show(key === "ArrowUp" ? "last" : "first", printable && key !== " " ? key : undefined);
  }

  private keydownOpen(event: KeyboardEvent, editing: boolean): void {
    const { key } = event;
    const { overlay } = this.controller;
    const button = event.target instanceof Element && event.target.closest("button");
    if (key === "Escape") {
      overlay.keydown(event);
      return;
    }
    if (key === "Tab") {
      // Tab stops at the headings of groups and at the retry button.
      const atRetry = button && button.closest("app-picker-state") !== null;
      const stays = event.shiftKey ? atRetry : this.state() === "error" && !atRetry;
      if (!this.groupBy() && !stays) {
        overlay.request(false, "return");
      }
      return;
    }
    if (this.variant() === "submenu" && !editing && key === this.sideKeys().close) {
      event.preventDefault();
      event.stopPropagation();
      overlay.request(false, "return");
      return;
    }
    if (button && button !== this.trigger && !key.startsWith("Arrow")) {
      return;
    }
    // Keys in here are not for the shortcuts of the page.
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (this.useKey(key, editing)) {
      event.preventDefault();
    }
  }

  private useKey(key: string, editing: boolean): boolean {
    const { navigation } = this;
    switch (key) {
      case "ArrowDown":
        navigation.move(1);
        return true;
      case "ArrowUp":
        navigation.move(-1);
        return true;
      case "Enter":
        this.commitHighlighted();
        return true;
    }
    if (editing) {
      return false;
    }
    switch (key) {
      case "Home":
        navigation.edge("first");
        return true;
      case "End":
        navigation.edge("last");
        return true;
      case " ":
        if (navigation.typing) {
          navigation.type(key);
        } else {
          this.commitHighlighted();
        }
        return true;
    }
    if (key.length !== 1 && key !== "Backspace") {
      return false;
    }
    navigation.type(key);
    return true;
  }

  private commitHighlighted(): void {
    const value = this.highlighted();
    if (value !== null) {
      this.commit(value);
    }
  }

  private commit(value: string): void {
    const option = this.rows().find((row) => row.value === value);
    if (!this.isOpen() || this.locked() || !option || option.disabled) {
      return;
    }
    this.controller.close("return");
    this.valueChange.emit(value);
  }

  private sideKeys(): { readonly open: string; readonly close: string } {
    return this.isRtl()
      ? { open: "ArrowLeft", close: "ArrowRight" }
      : { open: "ArrowRight", close: "ArrowLeft" };
  }

  private resolvedPlacement(): OverlayPlacement {
    if (this.variant() !== "submenu") {
      return `${this.placement()}-start`;
    }
    return this.isRtl() ? "left-start" : "right-start";
  }

  private isRtl(): boolean {
    return getComputedStyle(this.host).direction === "rtl";
  }
}
