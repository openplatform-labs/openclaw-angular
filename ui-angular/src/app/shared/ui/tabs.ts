import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  input,
  model,
  viewChild,
} from "@angular/core";
import { CdsTab, CdsTabs } from "../carbon/elements/tabs";
import { IconDirective } from "../carbon/icon.directive";
import type { CarbonIcon, IconData } from "./icons";

export interface TabOption {
  readonly value: string;
  readonly label: string;
  readonly icon?: CarbonIcon | IconData;
  readonly disabled?: boolean;
}

/**
 * Tabs of a page or a card.
 *
 *     <app-tabs [label]="'x.views' | t" [tabs]="tabs()" [(active)]="view" />
 *     <div appTabPanel [label]="…" [active]="view() === 'log'">…</div>
 *
 * The arrow keys move the focus, Enter and Space select. With `activation="auto"` the arrow keys
 * select as well: only for panels that are there at once.
 */
@Component({
  selector: "app-tabs",
  imports: [CdsTab, CdsTabs, IconDirective],
  template: `
    <cds-tabs
      #strip
      role="group"
      [attr.aria-label]="label()"
      [type]="type()"
      [size]="size()"
      [selectionMode]="activation() === 'manual' ? 'manual' : 'automatic'"
      [selectedItemAssistiveText]="''"
      [selectingItemsAssistiveText]="''"
      [value]="active()"
      (cds-tabs-beingselected)="ask($event)"
      (focusin)="startAt($event)"
      (valueChange)="active.set($event)"
    >
      @for (tab of tabs(); track tab.value) {
        <cds-tab [value]="tab.value" [disabled]="tab.disabled ?? false"
          ><span class="tab">
            @if (tab.icon; as icon) {
              <svg [appIcon]="icon"></svg>
            }
            {{ tab.label }}</span
          ></cds-tab
        >
      }
    </cds-tabs>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .tab {
      display: inline-flex;
      gap: var(--space-2);
      align-items: center;
    }

    svg {
      flex: none;
      width: 16px;
      height: 16px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Tabs {
  readonly tabs = input.required<readonly TabOption[]>();
  readonly active = model.required<string>();
  readonly label = input.required<string>();
  readonly activation = input<"manual" | "auto">("manual");
  readonly type = input<"" | "contained">("");
  readonly size = input<"sm" | "md" | "lg">("md");
  /** Asked before another tab is selected. `false` keeps the current one. */
  readonly accept = input<(value: string) => boolean>();

  private readonly strip =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-tabs"]>>("strip");

  /** Puts the focus on the selected tab. */
  focus(): void {
    const tabs = [...this.strip().nativeElement.querySelectorAll("cds-tab")];
    tabs.find((tab) => tab.getAttribute("value") === this.active())?.focus();
  }

  /** Carbon marks the tab where the arrow keys start only once, when the strip appears. */
  protected startAt(event: FocusEvent): void {
    const focused = event.target instanceof Element ? event.target.closest("cds-tab") : null;
    if (!focused || this.activation() === "auto") return;
    for (const tab of this.strip().nativeElement.querySelectorAll("cds-tab")) {
      tab.highlighted = tab === focused;
    }
  }

  protected ask(event: CustomEvent<{ item: HTMLElement }>): void {
    const value = event.detail.item.getAttribute("value") ?? "";
    if (this.accept()?.(value) === false) event.preventDefault();
  }
}

/** The part of the page that belongs to a tab. Name it like the tab, which cannot be referenced. */
@Directive({
  selector: "[appTabPanel]",
  host: {
    role: "tabpanel",
    tabindex: "0",
    "[attr.aria-label]": "label()",
    "[hidden]": "!active()",
  },
})
export class TabPanel {
  readonly label = input.required<string>();
  readonly active = input.required<boolean>();
}
