import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import {
  controlUiStatusSidebarBrand,
  controlUiStatusSidebarContent,
} from "@openclaw-src/shared/control-ui-status-sidebar.ts";
import { NAVIGATION_RAIL_WIDTH } from "@ui/app/navigation-surface.ts";
import { loadSettings } from "@ui/app/settings.ts";

/**
 * A picture of the navigation in the width it will have, for the splash:
 *
 *     <app-connecting-splash><app-splash-sidebar splashSidebar /></app-connecting-splash>
 */
@Component({
  selector: "app-splash-sidebar",
  template: `<aside class="connect-splash__sidebar status-sidebar" [innerHTML]="picture"></aside>`,
  styleUrl: "./styles/splash-sidebar.css",
  encapsulation: ViewEncapsulation.None,
  host: { "aria-hidden": "true", "[style.width.px]": "width" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SplashSidebar {
  protected readonly width = loadSettings().navWidth + NAVIGATION_RAIL_WIDTH;
  /** Constant markup of the repository. */
  protected readonly picture = inject(DomSanitizer).bypassSecurityTrustHtml(
    `<svg width="0" height="0" style="position: absolute">${controlUiStatusSidebarBrand}</svg>${controlUiStatusSidebarContent}`,
  );
}
