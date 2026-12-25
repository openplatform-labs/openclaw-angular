import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { flag } from "../carbon/carbon-element";

/** The column of a settings page: sections below each other, 760 px wide, or 1120 px when `wide`. */
@Component({
  selector: "app-settings-page",
  template: `<ng-content />`,
  styleUrl: "./styles/page.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "settings-page",
    "[class.settings-page--wide]": "wide()",
    "[attr.aria-busy]": 'busy() ? "true" : null',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
  readonly wide = input(false, { transform: flag });
  readonly busy = input(false, { transform: flag });

  constructor() {
    reportShellLayout(() => ({ settingsPage: true, settingsWide: this.wide() }));
  }
}

/** The part of a page below its header. With `fillHeight` it takes the rest of the window. */
@Component({
  selector: "app-settings-workspace",
  template: `<div class="settings-workspace__body"><ng-content /></div>`,
  styleUrl: "./styles/page.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "settings-workspace",
    "[class.settings-workspace--fill-height]": "fillHeight()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsWorkspace {
  readonly fillHeight = input(false, { transform: flag });

  constructor() {
    reportShellLayout(() => ({ settingsWorkspace: true }));
  }
}

/**
 * The title of a page:
 *
 *     <app-settings-page-header [heading]="'x.title' | t" [subtitle]="'x.subtitle' | t">
 *       <cds-button data-page-action size="sm">…</cds-button>
 *     </app-settings-page-header>
 *
 * Markup goes into `[data-page-heading]` and `[data-page-subtitle]`. Outside the settings the shell shows the
 * title in its toolbar. `stacked` keeps it on the page.
 */
@Component({
  selector: "app-settings-page-header",
  template: `
    <div>
      <h1 #title class="page-title">{{ heading() }}<ng-content select="[data-page-heading]" /></h1>
      <div class="page-subtitle">{{ subtitle() }}<ng-content select="[data-page-subtitle]" /></div>
    </div>
    <div class="page-header-actions"><ng-content select="[data-page-action]" /></div>
  `,
  styleUrl: "./styles/page-header.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "content-header content-header--settings",
    "[class.content-header--stacked]": "stacked()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPageHeader {
  readonly heading = input("");
  readonly subtitle = input<string | null>();
  readonly stacked = input(false, { transform: flag });

  private readonly title = viewChild.required<ElementRef<HTMLHeadingElement>>("title");

  constructor() {
    reportShellLayout(() => ({ toolbarHeader: !this.stacked() }));
  }

  /** For after a change that removes what had the focus. */
  focusHeading(): void {
    const { nativeElement } = this.title();
    nativeElement.tabIndex = -1;
    nativeElement.focus({ preventScroll: true });
  }
}
