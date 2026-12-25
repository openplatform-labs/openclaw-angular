import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { beginNativeWindowDragFromTopInset } from "@ui/app/native-window-drag.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { SaveIndicatorInput } from "../../pages/config/shell/save-indicator";
import type {
  SettingsSidebarLink,
  SettingsSidebarState,
} from "../../pages/config/shell/settings-sidebar-state";
import { ThemeBrandIcon } from "../../shared/brand/theme-brand-icon";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { BuildLabel } from "../../shared/cards/build-label";
import { Button } from "../../shared/ui/button";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { SearchField } from "../../shared/ui/search-field";
import { GatewayStatus } from "../sidebar/frame/gateway-status";
import type { SettingsAgentChoice } from "./settings-agent-choice";
import { SettingsAgentSelect } from "./settings-agent-select";
import { SettingsSaveIndicator } from "./settings-save-indicator";
import type { SettingsSidebarProps } from "./settings-sidebar-props";

/**
 * The navigation of the settings: a column beside the page, or in the native apps the first page
 * (`embed-list`) and the header of every other page (`embed-page`). ShellSettingsSidebar binds it
 * to the shell.
 */
@Component({
  selector: "app-settings-sidebar",
  imports: [
    BuildLabel,
    Button,
    GatewayStatus,
    IconButton,
    IconDirective,
    NgTemplateOutlet,
    SearchField,
    SettingsAgentSelect,
    SettingsSaveIndicator,
    ThemeBrandIcon,
    TranslatePipe,
  ],
  templateUrl: "./settings-sidebar.html",
  styleUrls: ["./settings-sidebar-frame.css", "./settings-sidebar.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSidebar {
  readonly presentation = input<SettingsSidebarProps["presentation"]>("sidebar");
  readonly navigation = input.required<SettingsSidebarState>();
  readonly agents = input.required<SettingsAgentChoice>();
  /** The name of the current page, for `embed-page`. */
  readonly pageTitle = input("");
  /** In the native apps, instead of the save state while the gateway is not connected. */
  readonly connection = input<GatewayStatusProps | null>(null);
  readonly saveState = input.required<SaveIndicatorInput>();
  readonly footerStatus = input<GatewayStatusProps | null>(null);
  readonly basePath = input("");
  readonly gatewayVersion = input<string | null>(null);

  /** Back to where the person came from. */
  readonly exit = output();
  /** Escape in the empty search field. */
  readonly escape = output();
  /** The version was chosen. */
  readonly about = output();

  protected readonly icons = {
    back: iconFor("chevronLeft"),
    exit: iconFor("arrowLeft"),
    open: iconFor("chevronRight"),
  };
  protected readonly iconFor = iconFor;
  protected readonly dragWindow = beginNativeWindowDragFromTopInset;
  protected readonly scrolled = signal(false);
  private readonly searchField = viewChild(SearchField);

  protected follow(event: MouseEvent, link: SettingsSidebarLink): void {
    handleNavigationClick(event, link.open);
  }

  protected followScroll(event: Event): void {
    this.scrolled.set((event.currentTarget as HTMLElement).scrollTop > 0);
  }

  protected clearSearch(): void {
    this.navigation().search("");
    this.searchField()?.focus();
  }

  /** The field clears its text on Escape, and passes the key on once it is empty. */
  protected leaveSearch(event: KeyboardEvent): void {
    if (event.key === "Escape" && !event.defaultPrevented && !this.navigation().query()) {
      event.preventDefault();
      event.stopPropagation();
      this.escape.emit();
    }
  }
}
