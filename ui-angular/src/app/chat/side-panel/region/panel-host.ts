import {
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  InjectionToken,
  type OnInit,
} from "@angular/core";
import type { SidebarPanelHost } from "@ui/pages/chat/components/chat-sidebar-panel-host.ts";

export type RegisterPanelHost = (element: SidebarPanelHost) => () => void;

/**
 * For a view in the side region: hands over the element that carries `hostedTabs`,
 * `handleToggleRequest` or `activateTerminalHost`, and returns the function that takes it back.
 * Each panel of the region provides it.
 */
export const REGISTER_PANEL_HOST = new InjectionToken<RegisterPanelHost>("RegisterPanelHost");

/**
 * Hands its element to the region that it is in, if any. For the root of a panel:
 *
 *     hostDirectives: [SidebarPanelHostDirective],
 *     host: { "data-sidebar-panel-host": "" },
 *
 * or, in a template, `<div data-sidebar-panel-host>`.
 */
@Directive({ selector: "[data-sidebar-panel-host]" })
export class SidebarPanelHostDirective implements OnInit {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly register = inject(REGISTER_PANEL_HOST, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const release = this.register?.(this.element);
    if (release) {
      this.destroyRef.onDestroy(release);
    }
  }
}
