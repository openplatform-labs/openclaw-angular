import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { currentThemeBranding } from "@ui/app/theme-branding.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ThemeBrandingIcon } from "../../../shared/brand/theme-brand-icon";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import { readSidebarBrandPresentation } from "../session-data/substitutes/brand-presentation";
import { GatewayIdentityPlaceholder } from "./gateway-skeleton";
import { SIDEBAR_HOST } from "./sidebar-context";
import { SidebarMenuTitle } from "./sidebar-menu-title";

/** The name of the Gateway or product, on the button that opens the menu of agents. */
@Component({
  selector: "app-sidebar-workspace-header",
  imports: [GatewayIdentityPlaceholder, SidebarMenuTitle, ThemeBrandingIcon, TranslatePipe],
  template: `
    @let brand = view();
    <div class="sidebar-workspace-header sidebar-workspace-header--rail">
      <button
        #button
        type="button"
        class="sidebar-workspace-header__main"
        aria-haspopup="menu"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="brand.name + ' · ' + ('agentChip.workspaceMenuLabel' | t)"
        (pointermove)="menus.scheduleAgentMenuHoverOpen(button, $event)"
        (pointerleave)="menus.handleAgentMenuTriggerPointerLeave()"
        (pointerdown)="$event.stopPropagation()"
        (click)="$event.stopPropagation(); menus.toggleAgentMenu(button)"
        (contextmenu)="$event.preventDefault(); !open() && menus.toggleAgentMenu(button)"
      >
        <span
          class="sidebar-workspace-header__mark"
          aria-hidden="true"
          [class.sidebar-workspace-header__mark--neutral]="
            !brand.pending && brand.branding.brandIcon !== 'claw'
          "
        >
          @if (brand.pending) {
            <app-gateway-identity-placeholder kind="agent" />
          } @else {
            <openclaw-theme-branding-icon [branding]="brand.branding" />
          }
        </span>
        <span class="sidebar-agent-card__text">
          <app-sidebar-menu-title [name]="brand.name" />
          @if (brand.environment) {
            <span class="control-ui-environment-pill">{{ brand.environment }}</span>
          }
        </span>
      </button>
    </div>
  `,
  styleUrl: "./styles/agent-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarWorkspaceHeader {
  private readonly host = inject(SIDEBAR_HOST);
  protected readonly menus = this.host.menus;
  private readonly button = viewChild.required<ElementRef<HTMLElement>>("button");
  protected readonly open = computed(() => this.menus.agentMenuPosition !== null);
  protected readonly view = this.host.select(
    readBrand,
    (a, b) => JSON.stringify(a) === JSON.stringify(b),
  );

  constructor() {
    // The menu of agents returns the focus here after it has switched to all agents.
    const { menus } = this;
    const focus = () => this.button().nativeElement.focus();
    menus.focusAgentRoster = focus;
    inject(DestroyRef).onDestroy(() => {
      if (menus.focusAgentRoster === focus) {
        menus.focusAgentRoster = undefined;
      }
    });
  }
}

function readBrand(owner: SidebarOwner) {
  const { theme, config } = owner.sessionDataContext;
  const current = theme.branding ?? currentThemeBranding();
  const saved = owner.sidebarSnapshot?.brand;
  // The last visit showed an agent, so its name is not that of the workspace.
  const cached = saved?.agentId ? undefined : saved;
  return {
    pending: owner.connectionPending,
    name: (cached ?? readSidebarBrandPresentation(owner)).name,
    branding: cached
      ? {
          ...current,
          brandName: cached.name,
          brandIcon: cached.icon,
          artwork: cached.iconUrl
            ? { icons: { [cached.icon]: { url: cached.iconUrl } } }
            : undefined,
        }
      : current,
    environment: config.current.environment?.label,
  };
}
