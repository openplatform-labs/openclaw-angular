import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { isSidebarNewTabActive, sidebarSidePanels } from "@ui/pages/chat/sidebar-layout.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PluginSvgIcon } from "../../../shared/cards/plugin-svg-icon";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { PanelTabIcon, PanelTabStrip, type PanelTab } from "../../../shared/panel/tab-strip";
import { IconButton } from "../../../shared/ui/icon-button";
import { HostedPanelIcon } from "./panel-icons";
import { PanelTypeMenu } from "./panel-type-menu";
import { REGION_CONTEXT, REGION_RUNTIME } from "./region-context";
import { createRegionTabs, type RegionTab } from "./region-tabs";
import { SidebarFrameControls } from "./sidebar-frame-controls";

/** Puts the controls that a panel made into the header, and leaves them alone when it goes. */
@Directive({ selector: "[appHostedActions]" })
export class HostedActionsDirective {
  readonly appHostedActions = input.required<HTMLElement>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect({
      write: (onCleanup) => {
        const actions = this.appHostedActions();
        if (actions.parentElement !== host) {
          host.append(actions);
        }
        onCleanup(() => {
          if (actions.parentElement === host) {
            actions.remove();
          }
        });
      },
    });
  }
}

/** Tabs and controls above the side panel. Source: chat-sidebar-region-header.tsx. */
@Component({
  selector: "header[appSidebarRegionHeader]",
  imports: [
    AgentIdentityAvatar,
    HostedActionsDirective,
    HostedPanelIcon,
    IconButton,
    IconDirective,
    PanelTabIcon,
    PanelTabStrip,
    PanelTypeMenu,
    PluginSvgIcon,
    SidebarFrameControls,
    TranslatePipe,
  ],
  template: `
    @let desktop = tabs.desktop();
    <div class="side-panel__header-tabs">
      <app-panel-tab-strip
        reorderable
        separateTabs
        [class.tabstrip--desktop]="desktop"
        [tabs]="list()"
        [activeId]="tabs.state().activeId"
        [controls]="contentIdOf"
        [focusOwner]="runtime.tabFocus"
        (tabSelect)="tabs.select($event.id, $event.event)"
        (tabClose)="tabs.close($event)"
        (tabMove)="tabs.move($event.sourceId, $event.targetId, $event.placement)"
      >
        <ng-template [panelTabIcon]="list()" let-tab>
          @if (tab.hostedTab; as hosted) {
            <app-hosted-panel-icon [tab]="hosted" />
          } @else if (tab.conversationAvatar; as agent) {
            <openclaw-agent-identity-avatar [agent]="agent" />
          } @else if (tab.iconName; as icon) {
            <app-plugin-svg-icon [icon]="icon" [iconSvg]="tab.iconSvg" />
          }
        </ng-template>
      </app-panel-tab-strip>
      @if (desktop) {
        @if (list().length > 0 && context.callbacks()?.newTab; as newTab) {
          <button
            appIconButton
            class="rail-header__action tabstrip-new"
            [icon]="icons.plus"
            [size]="28"
            [label]="'browser.newTab' | t"
            [disabled]="tabs.closing()"
            (click)="newTab.open()"
          ></button>
        }
      } @else {
        @if (tabs.hostedActions(); as actions) {
          <div
            class="rail-header__actions side-panel__actions"
            [appHostedActions]="actions"
          ></div>
        }
        @if (!context.mobileHost()) {
          <app-panel-type-menu />
        } @else if (list().length > 0 && !newTabActive()) {
          <button
            appIconButton
            class="rail-header__action tabstrip-new"
            [icon]="icons.plus"
            [size]="28"
            [label]="'browser.newTab' | t"
            (click)="runtime.openMobileLauncher()"
          ></button>
        }
      }
    </div>
    @if (desktop) {
      <div class="rail-header__actions side-panel__actions">
        @if (tabs.hostedActions(); as actions) {
          <div class="side-panel__hosted-actions" [appHostedActions]="actions"></div>
        }
        @if (headerLink(); as link) {
          <a
            class="rail-header__action side-panel__link"
            target="_blank"
            rel="noopener"
            [href]="link.href"
            [title]="link.label"
            [attr.aria-label]="link.label"
          >
            <svg [appIcon]="icons.externalLink"></svg>
          </a>
        }
        <app-sidebar-frame-controls
          [closing]="tabs.closing()"
          [closable]="closable()"
          [hasConversation]="hasConversation()"
          (closeAll)="tabs.closeAll()"
        />
      </div>
    }
  `,
  styleUrl: "./styles/side-panel-header.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "rail-header side-panel__header",
    "[class.side-panel__header--occupied]": "list().length > 0",
    "data-region-header": "side",
    "(mousedown)": "drag($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarRegionHeader {
  protected readonly context = inject(REGION_CONTEXT);
  protected readonly runtime = inject(REGION_RUNTIME);
  protected readonly icons = iconData;
  protected readonly drag = beginNativeWindowDrag;

  protected readonly tabs = createRegionTabs(this.context, this.runtime);
  protected readonly list = computed((): readonly RegionTabView[] => this.tabs.state().tabs);
  protected readonly newTabActive = computed(() => isSidebarNewTabActive(this.context.layout()));
  protected readonly closable = computed(() => this.list().some((tab) => tab.closable !== false));
  protected readonly hasConversation = computed(() =>
    sidebarSidePanels(this.context.layout()).some((panel) => panel.slot === "conversation"),
  );
  protected readonly headerLink = computed(() => {
    const { open, expanded, expandedSide } = this.context.layout();
    if (!open || (expanded && !expandedSide) || this.newTabActive()) {
      return undefined;
    }
    const slot = this.tabs.state().active?.slot;
    return this.context.panelDefinitions().find((definition) => definition.slot === slot)
      ?.headerLink;
  });
  protected readonly contentIdOf = (tab: PanelTab): string =>
    this.list().find((entry) => entry.id === tab.id)?.contentId ?? "";
}

type RegionTabView = RegionTab & Pick<PanelTab, "icon">;
