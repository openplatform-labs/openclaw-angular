import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiEnvironment } from "@openclaw-src/gateway/control-ui-bootstrap-contract.ts";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { controlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ShortcutHint, ShortcutText } from "../../../shared/ui/kbd";
import { GatewayStatus } from "./gateway-status";
import { GatewayWordmarkText } from "./gateway-wordmark";
import { MobileHeaderNotice, type MobileHeaderNoticeContent } from "./mobile-header-notice";
import { MobileNavToggle } from "./mobile-nav-toggle";

/**
 * The header of the shell on a narrow window. `floating` lays it over the page, with the title and
 * the actions of the page. The new session action goes inside the element.
 */
@Component({
  selector: "openclaw-app-topbar",
  imports: [
    GatewayStatus,
    GatewayWordmarkText,
    IconDirective,
    MobileHeaderNotice,
    MobileNavToggle,
    ShortcutHint,
    ShortcutText,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./app-topbar.html",
  // The back button has the look of the toggle, whose component is not there then.
  styleUrls: [
    "./styles/mobile-nav-toggle.css",
    "./styles/topbar.css",
    "./styles/topbar-floating.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppTopbar {
  readonly navDrawerOpen = input(false);
  readonly gatewayStatus = input<GatewayStatusProps | null>(null);
  readonly resourceBasePath = input("");
  readonly environment = input<ControlUiEnvironment | null>(null);
  readonly floating = input(false);
  /** During the first connection there is nowhere to go yet. */
  readonly navigationLocked = input(false);
  readonly onBack = input<(() => void) | undefined>();
  readonly pageTitle = input("");
  /** Gets the place where the page puts its actions. */
  readonly registerPageActions = input<((slot: HTMLElement) => () => void) | undefined>();
  readonly openPalette = output();

  private readonly pageActions = viewChild<ElementRef<HTMLElement>>("pageActions");

  protected readonly icons = {
    back: iconFor("chevronLeft"),
    search: iconFor("search"),
  };
  protected readonly toggleShortcut = KEYBOARD_SHORTCUT_COMBOS.toggleSidebar;
  protected readonly paletteKeys = ["⌘", "K"];
  protected readonly dragWindow = beginNativeWindowDrag;
  protected readonly logo = computed(() =>
    controlUiPublicAssetPath("apple-touch-icon.png", this.resourceBasePath()),
  );
  private readonly recovering = computed(() => {
    const status = this.gatewayStatus();
    return status?.kind && status.kind !== "connected"
      ? { kind: status.kind, onRetry: status.onRetry }
      : null;
  });
  protected readonly connecting = computed(() => (this.floating() ? null : this.recovering()));
  protected readonly notice = computed((): MobileHeaderNoticeContent | null => {
    const status = this.floating() ? this.recovering() : null;
    return status && { kind: "gateway", status: status.kind, onRetry: status.onRetry };
  });

  constructor() {
    afterRenderEffect((onCleanup) => {
      const slot = this.pageActions()?.nativeElement;
      const register = this.registerPageActions();
      if (slot && register) {
        onCleanup(register(slot));
      }
    });
  }
}
