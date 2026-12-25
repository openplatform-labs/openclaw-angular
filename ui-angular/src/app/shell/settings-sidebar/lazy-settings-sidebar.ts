import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, type Type } from "@angular/core";
import { LazyPart } from "../outlet/lazy-part";
import { SettingsSidebarFallback } from "./settings-sidebar-fallback";
import type { SettingsSidebarProps } from "./settings-sidebar-props";

/**
 * The navigation of the settings, for the shell: an outline until its code is there, and a way to
 * try again when that failed. Needs the ShellFrame of the shell.
 *
 * As a child of `.shell-nav`, while `view().settingsTakeover`:
 *
 *     <app-lazy-settings-sidebar
 *       [sidebarProps]="{ ...view().settingsSidebarProps, footerStatus: shown.footerStatus() }" />
 *
 * At the start of the page area, while `view().embedNavigation`:
 *
 *     <app-lazy-settings-sidebar [sidebarProps]="view().settingsSidebarProps" />
 */
@Component({
  selector: "app-lazy-settings-sidebar",
  imports: [NgComponentOutlet, SettingsSidebarFallback],
  template: `
    @let state = sidebar.state();
    @if (state.status === "ready") {
      <ng-container [ngComponentOutlet]="state.value" [ngComponentOutletInputs]="inputs()" />
    } @else {
      <app-settings-sidebar-fallback
        [sidebarProps]="sidebarProps()"
        [failed]="state.status === 'error'"
        [retrying]="state.status === 'error' && state.retrying"
        (retry)="sidebar.retry()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LazySettingsSidebar {
  readonly sidebarProps = input.required<SettingsSidebarProps>();

  protected readonly inputs = computed(() => ({ sidebarProps: this.sidebarProps() }));
  protected readonly sidebar = new LazyPart<Type<unknown>>({
    load: async () => (await import("./shell-settings-sidebar")).ShellSettingsSidebar,
  });

  constructor() {
    this.sidebar.open();
  }
}
