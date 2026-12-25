import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  type TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { SessionTitlePlaceholder } from "../../../shared/session-view/session-title-placeholder";
import { iconFor } from "../../../shared/ui/icons";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import {
  MobileHeaderNotice,
  type MobileHeaderNoticeContent,
} from "../../../shell/sidebar/frame/mobile-header-notice";
import { MobileNavToggle } from "../../../shell/sidebar/frame/mobile-nav-toggle";

registerEnglishCatalog(registerChatSessionEnglish);

/** The buttons for the dashboard and the panels in the phone header. */
@Component({
  selector: "app-mobile-header-panel-controls",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (!compactActions()) {
      @if (onOpenDashboard(); as open) {
        <button
          #dashboard
          type="button"
          class="mobile-header__control mobile-header__dashboard"
          [attr.aria-label]="'pluginUi.dashboardTitle' | t"
          (click)="open(dashboard)"
        >
          <svg [appIcon]="icons.dashboard"></svg>
        </button>
      }
      <button
        #panels
        type="button"
        class="mobile-header__control"
        [attr.aria-label]="'chat.sessionHeader.panels' | t"
        [attr.aria-expanded]="panelsOpen()"
        [disabled]="!onOpenPanels()"
        (click)="onOpenPanels()?.(panels)"
      >
        <span class="mobile-header__glyph" aria-hidden="true">
          <svg [appIcon]="panelsOpen() ? icons.open : icons.closed"></svg>
        </span>
      </button>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileHeaderPanelControls {
  /** Without room for them, these are rows of the session menu. */
  readonly compactActions = input(false, { transform: booleanAttribute });
  readonly panelsOpen = input(false, { transform: booleanAttribute });
  /** Without one there is no such button. */
  readonly onOpenDashboard = input<(source: HTMLElement) => void>();
  /** Without one the button cannot be used. */
  readonly onOpenPanels = input<(source: HTMLElement) => void>();

  protected readonly icons = {
    closed: iconFor("panelBottomClose"),
    dashboard: iconFor("layoutDashboard"),
    open: iconFor("panelBottomOpen"),
  };
}

/**
 * The header of the phone layout for a conversation that does not exist yet: a draft, or a session
 * that is being created. Source: ui/src/pages/chat/components/chat-pane-mobile-header.tsx.
 */
@Component({
  selector: "app-chat-pane-mobile-header",
  imports: [
    IconDirective,
    MobileHeaderNotice,
    MobileHeaderPanelControls,
    MobileNavToggle,
    NgTemplateOutlet,
    SessionTitlePlaceholder,
    TextOverflowDirective,
    Tooltip,
    TranslatePipe,
  ],
  template: `
    <div
      class="agent-chat__header--mobile"
      [class.mobile-header--incognito]="incognito()"
      role="group"
      [attr.aria-label]="title()"
      tabindex="-1"
    >
      <button
        appMobileNavToggle
        class="mobile-header__navigation"
        [open]="navDrawerOpen()"
      ></button>
      @if (incognito()) {
        <button
          type="button"
          class="mobile-header__control mobile-header__incognito"
          [attr.aria-label]="'sessionsView.incognitoLabel' | t"
          [appTooltip]="'sessionsView.incognitoDescriptionTooltip' | t"
          [appTooltipOptions]="{ placement: 'bottom', openOnClick: true }"
        >
          <svg [appIcon]="icon"></svg>
        </button>
      }
      <div class="mobile-header__identity mobile-header__identity--title-only">
        <div class="mobile-header__title-row">
          <button
            type="button"
            class="mobile-header__title"
            [attr.aria-label]="title() + ' — ' + ('chat.details' | t)"
            disabled
          >
            <span appTextOverflow class="mobile-header__title-text">
              @if (titlePending()) {
                <app-session-title-placeholder />
              } @else {
                {{ title() }}
              }
            </span>
          </button>
        </div>
      </div>
      <div class="mobile-header__capsule">
        <ng-container [ngTemplateOutlet]="draftControls() ?? null" />
        <app-mobile-header-panel-controls [compactActions]="compactActions()" />
        @if (actions(); as actions) {
          <div class="mobile-header__actions"><ng-container [ngTemplateOutlet]="actions" /></div>
        }
      </div>
      @if (notice(); as notice) {
        <app-mobile-header-notice [notice]="notice" />
      }
    </div>
  `,
  styleUrl: "./styles/mobile-header.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPaneMobileHeader {
  readonly title = input.required<string>();
  readonly titlePending = input(false, { transform: booleanAttribute });
  readonly incognito = input(false, { transform: booleanAttribute });
  readonly navDrawerOpen = input(false, { transform: booleanAttribute });
  readonly compactActions = input(false, { transform: booleanAttribute });
  /** The menu at the end of the header. */
  readonly actions = input<TemplateRef<unknown>>();
  /** Controls in front of the panels. */
  readonly draftControls = input<TemplateRef<unknown>>();
  readonly notice = input<MobileHeaderNoticeContent>();

  protected readonly icon = iconFor("incognito");
}
