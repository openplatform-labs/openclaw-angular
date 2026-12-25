import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  viewChild,
} from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import search from "@carbon/icons/es/search/16.js";
import { registryFor } from "@ui/components/overlay-registry.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";
import { IconButton } from "./icon-button";
import { KeyboardHintsService } from "./kbd";

const isComposing = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;

/**
 * The text field of a HeaderSearch, or a search field on its own in a heading:
 *
 *     <input appHeaderSearchField label="…" autoFocus [(query)]="query" (closed)="open.set(false)" />
 *
 * Inside `<app-header-search>` it takes label, text and state from there. Put it there yourself
 * when it needs more, for example `role="combobox"` with `aria-activedescendant`, or `(keydown)`:
 * ignore events there that are composing or `defaultPrevented`.
 */
@Component({
  selector: "input[appHeaderSearchField]",
  template: "",
  host: {
    type: "search",
    autocomplete: "off",
    spellcheck: "false",
    "[attr.aria-label]": "name()",
    "[attr.placeholder]": "hint()",
    "[attr.autofocus]": 'initialFocus() === "popover" ? "" : null',
    "[attr.data-initial-focus]": 'initialFocus() === "menu" ? "" : null',
    "[value]": "text()",
    "[disabled]": "off()",
    "(input)": "write(element.value)",
    "(keydown)": "handleKey($event)",
    "(click)": "$event.stopPropagation()",
  },
  styles: `
    :host {
      flex: 1 1 0;
      width: 0;
      min-width: 0;
      padding: 0;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
    }

    :host::placeholder {
      color: var(--muted);
      opacity: 1;
    }

    :host::-webkit-search-cancel-button {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderSearchField {
  private readonly parent = inject(HeaderSearch, { optional: true });
  private readonly hints = inject(KeyboardHintsService);
  readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  readonly label = input<string>();
  readonly placeholder = input<string>();
  readonly query = model("");
  readonly disabled = input(false, { transform: flag });
  /** Takes the focus as soon as it appears. */
  readonly autoFocus = input(false, { transform: flag });
  /** Set it to false while something else, such as an open list, should get Escape first. */
  readonly ownsEscape = input(true, { transform: flag });
  /** Escape in a field of its own. In a HeaderSearch it clears the text. */
  readonly closed = output();

  protected readonly name = computed(() => this.label() ?? this.parent?.label());
  protected readonly hint = computed(
    () => this.placeholder() ?? this.parent?.placeholder() ?? this.name(),
  );
  protected readonly text = computed(() => (this.parent ? this.parent.query() : this.query()));
  protected readonly off = computed(() => this.parent?.disabled() ?? this.disabled());
  protected readonly initialFocus = computed(() =>
    this.hints.visible() ? this.parent?.initialFocus() : undefined,
  );

  constructor() {
    afterNextRender(() => {
      if (this.autoFocus()) this.focus();
    });
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
    this.element.setSelectionRange(this.element.value.length, this.element.value.length);
  }

  protected write(text: string): void {
    (this.parent ?? this).query.set(text);
  }

  protected handleKey(event: KeyboardEvent): void {
    if (event.key !== "Escape" || isComposing(event) || event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!this.ownsEscape() || (this.parent && !this.parent.query())) return;
    event.preventDefault();
    event.stopPropagation();
    if (this.parent) this.parent.query.set("");
    else this.closed.emit();
  }
}

/** Opens and closes a HeaderSearchField in the heading of a menu. */
@Component({
  selector: "app-header-search-toggle",
  imports: [IconButton, TranslatePipe],
  template: `
    <button
      appIconButton
      data-form-control
      [size]="28"
      [icon]="open() ? close : search"
      [label]="open() ? (closeLabel() ?? ('common.close' | t)) : label()"
      [tooltip]="false"
      [disabled]="disabled()"
      (click)="$event.stopPropagation(); toggled.emit()"
    ></button>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderSearchToggle {
  readonly open = input.required<boolean>();
  readonly label = input.required<string>();
  readonly closeLabel = input<string>();
  readonly disabled = input(false, { transform: flag });
  readonly toggled = output();
  protected readonly close = close;
  protected readonly search = search;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const injector = inject(Injector);
    let wasOpen = false;
    effect(() => {
      const closing = wasOpen && !this.open();
      wasOpen = this.open();
      if (!closing) return;
      // Escape in the field removes it together with the focus.
      afterNextRender(
        () => {
          if (host.ownerDocument.activeElement === host.ownerDocument.body) {
            host.querySelector("button")?.focus();
          }
        },
        { injector },
      );
    });
  }
}

/**
 * The search at the top of a menu, a picker or another floating surface. Typing anywhere in the
 * surface goes to the field, and Escape clears the text before it closes the surface.
 *
 *     <app-header-search [label]="'common.search' | t" [(query)]="query" initialFocus="menu" />
 */
@Component({
  selector: "app-header-search",
  imports: [HeaderSearchField, IconDirective, TranslatePipe],
  template: `
    <ng-content select="[searchLeading]" />
    <svg class="icon" [appIcon]="searchIcon"></svg>
    <ng-content select="input"><input appHeaderSearchField /></ng-content>
    @if (query() && !disabled()) {
      <button
        type="button"
        data-form-control
        [attr.aria-label]="'common.clearSearch' | t"
        (click)="clear($event)"
      >
        <svg [appIcon]="closeIcon"></svg>
      </button>
    }
  `,
  host: {
    "[attr.data-searching]": 'query() || focused() ? "" : null',
    "[class.focused]": "focused()",
    "(click)": "focusFrom($event)",
    "(focusin)": "focused.set(true)",
    "(focusout)": "focused.set(holds($event.relatedTarget))",
  },
  styles: `
    :host {
      display: flex;
      flex: none;
      gap: var(--header-search-gap, 8px);
      align-items: center;
      min-width: 12rem;
      min-height: var(--menu-item-height);
      margin-block-end: 6px;
      padding-block-end: 6px;
      padding-inline: 8px 2px;
      border-block-end: 1px solid var(--cds-border-subtle);
      color: var(--muted);
      font-size: var(--control-ui-text-md);
      line-height: 1.4;
      cursor: text;
    }

    /* The line below the field shows the focus, as the caret alone is hard to find. */
    :host(.focused) {
      border-block-end-color: var(--ring);
      box-shadow: 0 1px 0 var(--ring);
    }

    .icon {
      flex: none;
      width: var(--header-search-icon-slot, 16px);
      height: 14px;
    }

    button {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 24px;
      height: 24px;
      margin-block: -4px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-full);
      background: transparent;
      color: var(--muted);

      &:hover {
        background: var(--cds-background-hover);
        color: var(--cds-icon-primary);
      }

      &:focus-visible {
        outline-offset: 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderSearch {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly hints = inject(KeyboardHintsService);

  readonly query = model("");
  readonly label = input.required<string>();
  readonly placeholder = input<string>();
  readonly disabled = input(false, { transform: flag });
  /** Which kind of surface gives the field its focus on opening. Not on a touch device. */
  readonly initialFocus = input<"popover" | "menu">();

  protected readonly searchIcon = search;
  protected readonly closeIcon = close;
  protected readonly focused = signal(false);
  private readonly projected = contentChild(HeaderSearchField);
  private readonly own = viewChild(HeaderSearchField);

  constructor() {
    const doc = this.host.ownerDocument;
    const typeAnywhere = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isComposing(event) || this.disabled()) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length !== 1 || event.key === " ") return;
      const inField = event
        .composedPath()
        .some(
          (target) =>
            target instanceof Element &&
            target.matches('input, textarea, select, [contenteditable="true"]'),
        );
      if (inField || !this.surface()) return;
      this.focus();
      event.stopImmediatePropagation();
    };
    doc.addEventListener("keydown", typeAnywhere, true);
    inject(DestroyRef).onDestroy(() => doc.removeEventListener("keydown", typeAnywhere, true));

    afterNextRender(() => {
      if (this.initialFocus() !== "popover" || this.disabled() || !this.hints.visible()) return;
      const surface = this.surface();
      const active = doc.activeElement;
      if (surface && (!active || active === surface || !surface.contains(active))) this.focus();
    });
  }

  focus(): void {
    (this.projected() ?? this.own())?.focus();
  }

  protected holds(target: EventTarget | null): boolean {
    return target instanceof Node && this.host.contains(target);
  }

  protected focusFrom(event: Event): void {
    if (!(event.target instanceof Element && event.target.closest("button, input"))) this.focus();
  }

  protected clear(event: Event): void {
    event.stopPropagation();
    this.query.set("");
    this.focus();
  }

  /** The floating surface on top, when this search belongs to it. */
  private surface(): HTMLElement | undefined {
    const top = registryFor(this.host.ownerDocument).stack.at(-1);
    return top?.open && top.surface.contains(this.host) && this.host.checkVisibility()
      ? top.surface
      : undefined;
  }
}
