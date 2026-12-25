import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { NAV_DRAWER_TOGGLE_REGISTRATION } from "@ui/app/navigation-surface.ts";
import { registerRouteElement } from "@ui/app/route-elements.ts";
import {
  SHELL_NAV_DRAWER_TOGGLE_EVENT,
  type ShellNavDrawerToggleDetail,
} from "@ui/components/command-palette-contract.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/**
 * Opens the navigation on a narrow window, from the header of the shell or from a page that draws
 * its own header:
 *
 *     <button appMobileNavToggle class="chat-pane__nav-toggle" [open]="…" [status]="…"></button>
 *
 * The shell listens for the event, and gives the focus back to this button when the drawer closes.
 */
@Component({
  selector: "button[appMobileNavToggle]",
  imports: [IconDirective],
  template: `
    <svg [appIcon]="icon"></svg>
    @if (status()) {
      <span class="gateway-status-dot" aria-hidden="true"></span>
    }
  `,
  styleUrl: "./styles/mobile-nav-toggle.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    type: "button",
    class: "mobile-nav-toggle",
    "[attr.aria-label]": "label()",
    "[attr.aria-expanded]": "open()",
    "[attr.data-connection-status]": "status() || null",
    "(click)": "toggle()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileNavToggle {
  readonly open = input.required<boolean>();
  /** Shows the connection as a dot. */
  readonly status = input<GatewayStatusProps["kind"]>();

  protected readonly icon = iconFor("sessionMenu");
  protected readonly label = computed(() => t(this.open() ? "nav.collapse" : "nav.expand"));
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const unregister = registerRouteElement(this.element, NAV_DRAWER_TOGGLE_REGISTRATION);
      if (unregister) {
        destroyRef.onDestroy(unregister);
      }
    });
  }

  protected toggle(): void {
    window.dispatchEvent(
      new CustomEvent<ShellNavDrawerToggleDetail>(SHELL_NAV_DRAWER_TOGGLE_EVENT, {
        detail: { trigger: this.element },
      }),
    );
  }
}
