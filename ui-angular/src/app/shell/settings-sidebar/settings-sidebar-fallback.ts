import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { titleForRoute, visibleSettingsNavigationGroups } from "@ui/app-navigation.ts";
import { beginNativeWindowDragFromTopInset } from "@ui/app/native-window-drag.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../../shared/ui/button";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { GatewayStatus } from "../sidebar/frame/gateway-status";
import type { SettingsSidebarProps } from "./settings-sidebar-props";

/** In the place of the settings navigation while its code loads, and when that failed. */
@Component({
  selector: "app-settings-sidebar-fallback",
  imports: [Button, GatewayStatus, IconButton, TranslatePipe],
  template: `
    @let props = sidebarProps();
    @if (props.presentation === "embed-list" || props.presentation === "embed-page") {
      <section
        [class]="
          props.presentation === 'embed-list' ? 'settings-embed-list' : 'native-embed-header'
        "
        [attr.aria-busy]="failed() ? 'false' : 'true'"
      >
        @if (props.presentation === "embed-page") {
          <button
            appButton
            kind="ghost"
            type="button"
            class="native-embed-header__back"
            [icon]="icons.back"
            (click)="props.onExit()"
          >
            {{ "common.back" | t }}
          </button>
        }
        <h1 class="page-title">{{ title() }}</h1>
        <p class="settings-sidebar__empty" [attr.role]="failed() ? 'alert' : 'status'">
          {{ (failed() ? "nav.settingsLoadFailed" : "common.loading") | t }}
        </p>
        @if (failed()) {
          <button
            appButton
            kind="secondary"
            type="button"
            [busy]="retrying()"
            (click)="retry.emit()"
          >
            {{ "common.retry" | t }}
          </button>
        }
      </section>
    } @else {
      <aside class="settings-sidebar" [attr.aria-busy]="failed() ? null : 'true'">
        <header class="settings-sidebar__header" (mousedown)="dragWindow($event)">
          <button
            appIconButton
            class="settings-sidebar__back"
            [icon]="icons.exit"
            [label]="'nav.exitSettings' | t"
            (click)="props.onExit()"
          ></button>
          <h1 class="settings-sidebar__title">{{ "nav.settings" | t }}</h1>
          @if (!failed()) {
            <div class="settings-sidebar__agent settings-sidebar__agent--header" aria-hidden="true">
              <span class="skeleton settings-sidebar__loading-agent"></span>
            </div>
          }
        </header>
        @if (failed()) {
          <div class="settings-sidebar__nav">
            <div class="settings-sidebar__empty settings-sidebar__empty--action" role="alert">
              <p>{{ "nav.settingsLoadFailed" | t }}</p>
              <button
                appButton
                kind="secondary"
                type="button"
                [busy]="retrying()"
                (click)="retry.emit()"
              >
                {{ "common.retry" | t }}
              </button>
            </div>
          </div>
        } @else {
          <div class="settings-sidebar__search" aria-hidden="true">
            <span class="skeleton settings-sidebar__loading-search"></span>
          </div>
          <div
            class="settings-sidebar__nav settings-sidebar__loading"
            role="status"
            aria-busy="true"
            [attr.aria-label]="'common.loading' | t"
          >
            @for (group of groups(); track $index) {
              <div class="settings-sidebar__group" aria-hidden="true">
                @if (group.label) {
                  <span class="skeleton settings-sidebar__loading-group-label"></span>
                }
                @for (row of group.rows; track $index) {
                  <span class="settings-sidebar__item settings-sidebar__loading-item">
                    <span class="skeleton settings-sidebar__loading-icon"></span>
                    <span class="skeleton settings-sidebar__loading-label"></span>
                  </span>
                }
              </div>
            }
          </div>
        }
        @if (props.footerStatus; as status) {
          <footer class="settings-sidebar__footer">
            <app-gateway-status row [status]="status" />
          </footer>
        }
      </aside>
    }
  `,
  styleUrls: ["./settings-sidebar-frame.css", "./settings-sidebar-fallback.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSidebarFallback {
  readonly sidebarProps = input.required<SettingsSidebarProps>();
  readonly failed = input(false, { transform: booleanAttribute });
  readonly retrying = input(false, { transform: booleanAttribute });
  readonly retry = output();

  protected readonly icons = { back: iconFor("chevronLeft"), exit: iconFor("arrowLeft") };
  protected readonly dragWindow = beginNativeWindowDragFromTopInset;
  protected readonly title = computed(() => {
    const { presentation, embeddedPluginTitle, activeRouteId } = this.sidebarProps();
    return presentation === "embed-list"
      ? t("nav.settings")
      : (embeddedPluginTitle ?? titleForRoute(activeRouteId, t));
  });
  /** As many rows as the navigation will have, so that nothing moves when it comes. */
  protected readonly groups = computed(() => {
    const { canAdmin, nativeDeviceSettings, pluginTabs } = this.sidebarProps();
    return visibleSettingsNavigationGroups(canAdmin, nativeDeviceSettings ?? null).map((group) => ({
      label: Boolean(group.labelKey),
      rows: [
        ...group.routes,
        ...(group.labelKey === "nav.settingsGroupAgents" ? (pluginTabs ?? []) : []),
      ],
    }));
  });
}
