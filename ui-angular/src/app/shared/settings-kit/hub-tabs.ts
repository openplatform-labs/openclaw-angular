import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { reclaimHubTabFocus, rememberHubTabFocus } from "@ui/components/hub-tabs-focus.ts";
import { nextRadio } from "@ui/components/solid/radio-navigation.ts";
import { CdsContentSwitcher, CdsContentSwitcherItem } from "../carbon/elements/content-switcher";
import { CdsTab, CdsTabs } from "../carbon/elements/tabs";
import { mediaQuery } from "./media-query";

export interface HubTab<T extends string = string> {
  readonly value: T;
  readonly label: string;
  /** A word or a number after the label. */
  readonly badge?: string | null;
  readonly count?: number | null;
  readonly disabled?: boolean;
  readonly testId?: string;
}

/**
 * The tabs of a page whose address or state names the open tab:
 *
 *     <app-hub-tabs id="memory" [label]="'x.tabs' | t" [tabs]="tabs()" [active]="tab()"
 *       (tabSelect)="open($event)" />
 *     <div role="tabpanel" [attr.aria-labelledby]="'memory-tab-' + tab()">…</div>
 *
 * The strip never changes the tab itself. The arrow keys move the focus, Enter, Space and a click
 * select. When the next page has the same tabs, the focus moves on to them. `null` as the active tab
 * selects none.
 */
@Component({
  selector: "app-hub-tabs",
  imports: [CdsContentSwitcher, CdsContentSwitcherItem, CdsTab, CdsTabs],
  template: `
    @if (variant() === "segmented") {
      <cds-content-switcher
        role="tablist"
        [size]="touch() ? '' : 'sm'"
        selectionMode="manual"
        [attr.aria-label]="label()"
        [attr.id]="id() + '-tabs'"
        [attr.tabindex]="entry()"
        [selectedIndex]="-1"
        [value]="active() ?? ''"
        (cds-content-switcher-beingselected)="ask($event)"
      >
        @for (tab of tabs(); track tab.value) {
          <cds-content-switcher-item
            [attr.id]="id() + '-tab-' + tab.value"
            [attr.data-test-id]="tab.testId"
            [value]="tab.value"
            [disabled]="tab.disabled ?? false"
            >{{ tab.label }}{{ extras(tab) }}</cds-content-switcher-item
          >
        }
      </cds-content-switcher>
    } @else {
      <cds-tabs
        role="group"
        selectionMode="manual"
        [attr.aria-label]="label()"
        [attr.id]="id() + '-tabs'"
        [attr.tabindex]="entry()"
        [selectedItemAssistiveText]="''"
        [selectingItemsAssistiveText]="''"
        [selectedIndex]="-1"
        [value]="active() ?? ''"
        (cds-tabs-beingselected)="ask($event)"
      >
        @for (tab of tabs(); track tab.value) {
          <cds-tab
            [attr.id]="id() + '-tab-' + tab.value"
            [attr.data-test-id]="tab.testId"
            [value]="tab.value"
            [disabled]="tab.disabled ?? false"
            [tabTitle]="tab.label + extras(tab)"
            ><span class="tab"
              >{{ tab.label + " " }}
              @if (tab.count !== undefined && tab.count !== null) {
                <span class="badge">{{ tab.count + " " }}</span>
              }
              @if (tab.badge) {
                <span class="badge">{{ tab.badge }}</span>
              }
            </span></cds-tab
          >
        }
      </cds-tabs>
    }
  `,
  host: {
    "[attr.id]": "null",
    "[class]": "'hub-tabs ' + id() + '-hub-tabs'",
    "[attr.data-variant]": "variant()",
    "(focusin)": "inside.set(true)",
    "(focusout)": "inside.set(false)",
  },
  styles: `
    :host {
      display: block;
      min-width: 0;
      max-width: 100%;
    }

    :host([data-variant="sub"]) cds-tabs {
      --cds-body-compact-01-font-size: var(--control-ui-text-sm);
      --cds-heading-compact-01-font-size: var(--control-ui-text-sm);
    }

    :host([data-variant="segmented"]) {
      width: fit-content;
    }

    .tab {
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }

    .badge {
      min-width: 16px;
      padding: 2px 5px;
      border-radius: var(--radius-full);
      background: var(--cds-tag-background-gray);
      color: var(--cds-tag-color-gray);
      font-size: 10px;
      font-weight: 700;
      line-height: 12px;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }

    @media (forced-colors: active) {
      .badge {
        border: 1px solid CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HubTabs<T extends string> {
  /** The start of all ids: the strip is `<id>-tabs`, a tab is `<id>-tab-<value>`. */
  readonly id = input.required<string>();
  readonly tabs = input.required<readonly HubTab<T>[]>();
  readonly active = input.required<T | null>();
  readonly label = input.required<string>();
  readonly variant = input<"primary" | "sub" | "segmented">("primary");
  /** Another tab was chosen. */
  readonly tabSelect = output<T>();
  /** The same, with the element of the tab, for example to keep its place on the page. */
  readonly activate = output<HTMLElement>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly inside = signal(false);
  protected readonly touch = mediaQuery("(pointer: coarse), (max-width: 640px)");
  /** Carbon makes only the selected tab reachable. Without one the strip itself is. */
  protected readonly entry = computed(() => (this.active() !== null || this.inside() ? null : "0"));

  constructor() {
    // Before Carbon, whose arrow keys ignore the direction of the text and stop at the ends.
    this.host.addEventListener("keydown", (event) => this.press(event), { capture: true });
    this.host.addEventListener("focusin", (event) => {
      if (event.target instanceof Element && event.target.id === `${this.id()}-tabs`) {
        this.element(this.tabs().find((tab) => !tab.disabled)?.value)?.focus();
      }
    });
    afterNextRender(() => {
      const active = this.active();
      const element = this.element(active);
      if (active === null || !element) return;
      void element.updateComplete.then(() => reclaimHubTabFocus(this.id(), active, element));
    });
    // The tabs become wider when the font or a count arrives.
    const known = new WeakSet<Element>();
    const sizes = new ResizeObserver(() => {
      if (!this.inside()) this.show(this.element(this.active()));
    });
    afterRenderEffect(() => this.show(this.element(this.active())));
    afterRenderEffect(() => {
      this.variant();
      for (const tab of this.tabs()) {
        const element = this.element(tab.value);
        if (!element || known.has(element)) continue;
        known.add(element);
        sizes.observe(element);
      }
    });
    inject(DestroyRef).onDestroy(() => sizes.disconnect());
  }

  protected extras({ count, badge }: HubTab<T>): string {
    return [count, badge].map((extra) => (extra || extra === 0 ? ` ${extra}` : "")).join("");
  }

  protected ask(event: CustomEvent<{ item: HTMLElement }>): void {
    event.preventDefault();
    this.choose(event.detail.item);
  }

  private choose(element: HTMLElement, byKey = false): void {
    const value = element.getAttribute("value");
    const tab = this.tabs().find((candidate) => candidate.value === value);
    if (!tab || tab.disabled || tab.value === this.active()) return;
    if (byKey) rememberHubTabFocus(this.id(), tab.value, element);
    this.tabSelect.emit(tab.value);
    this.activate.emit(element);
  }

  private press(event: KeyboardEvent): void {
    const { target, key, altKey, ctrlKey, metaKey } = event;
    if (altKey || ctrlKey || metaKey || !(target instanceof HTMLElement)) return;
    if (!target.matches("cds-tab, cds-content-switcher-item")) return;
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) this.choose(target, true);
      return;
    }
    if (key === "ArrowUp" || key === "ArrowDown") return;
    const enabled = this.tabs().flatMap((tab) =>
      tab.disabled ? [] : (this.element(tab.value) ?? []),
    );
    const next = nextRadio(event, enabled);
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    next.focus();
    this.show(next);
  }

  /**
   * Scrolls the strip, never the page. Carbon's own attempt scrolls an element that does not
   * overflow. Once more after the scroll buttons came or went, because they take some of the width.
   */
  private show(tab: HTMLElement | undefined): void {
    if (!tab) return;
    const scroll = () => {
      let strip = tab.assignedSlot?.parentElement;
      while (strip && !scrolls(strip)) strip = strip.parentElement;
      if (!strip) return;
      const { left, right } = strip.getBoundingClientRect();
      const bounds = tab.getBoundingClientRect();
      const hidden = Math.min(0, bounds.left - left) || Math.max(0, bounds.right - right);
      if (hidden !== 0) strip.scrollBy({ left: hidden, behavior: "instant" });
    };
    scroll();
    requestAnimationFrame(scroll);
  }

  private element(value: T | null | undefined) {
    if (value === null || value === undefined) return undefined;
    return [
      ...this.host.querySelectorAll<
        HTMLElementTagNameMap["cds-tab"] | HTMLElementTagNameMap["cds-content-switcher-item"]
      >("cds-tab, cds-content-switcher-item"),
    ].find((element) => element.getAttribute("value") === value);
  }
}

function scrolls(element: HTMLElement): boolean {
  return (
    element.scrollWidth > element.clientWidth && getComputedStyle(element).overflowX !== "visible"
  );
}
