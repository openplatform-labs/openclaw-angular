import { ChangeDetectionStrategy, Component, ElementRef, viewChild } from "@angular/core";
import { createIntersectionObserver } from "../../../core/adapters/observers";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { BackgroundSection } from "../appearance-background/background-section";
import { ChatPreferences } from "../appearance-preferences/chat-preferences";
import { injectConfigProps } from "../appearance-preferences/config-props";
import { MediaDevices } from "../appearance-preferences/media-devices";
import { SessionSources } from "../appearance-preferences/session-sources";
import { SidebarPreferences } from "../appearance-preferences/sidebar-preferences";
import { LobsterSection } from "../appearance-theme/lobster-section";
import { TextSection } from "../appearance-theme/text-section";
import { ThemeSection } from "../appearance-theme/theme-section";

/** How OpenClaw looks and behaves for the person who uses it. */
@Component({
  selector: "app-appearance-section",
  imports: [
    BackgroundSection,
    ChatPreferences,
    LobsterSection,
    MediaDevices,
    SessionSources,
    SettingsPage,
    SidebarPreferences,
    TextSection,
    ThemeSection,
  ],
  template: `
    <app-settings-page>
      <app-theme-section />
      <app-text-section />
      <openclaw-appearance-background />
      <app-chat-preferences />
      <app-media-devices />
      <app-sidebar-preferences #sidebar />
      <app-session-sources #sources />
      <app-lobster-section />
    </app-settings-page>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppearanceSection {
  private readonly props = injectConfigProps();
  private readonly sidebar = viewChild.required("sidebar", { read: ElementRef<HTMLElement> });
  private readonly sources = viewChild.required("sources", { read: ElementRef<HTMLElement> });

  constructor() {
    // What the lower half needs from the gateway is asked for shortly before it comes into view.
    createIntersectionObserver(
      () => [this.sidebar().nativeElement, this.sources().nativeElement],
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) {
          this.props().onAppearanceDataNeeded();
        }
      },
      { rootMargin: "400px 0px" },
    );
  }
}
