import { ChangeDetectionStrategy, Component } from "@angular/core";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { injectConfigProps } from "../appearance-preferences/config-props";
import { ChatAppNotifications } from "./chat-app-notifications";
import { NativeNotificationsSection } from "./native-notifications";
import { WebPushSection } from "./web-push-section";

/** What notifies the person, and where: the desktop app or else this browser, and chat accounts. */
@Component({
  selector: "app-notifications-section",
  imports: [ChatAppNotifications, NativeNotificationsSection, SettingsPage, WebPushSection],
  template: `
    <app-settings-page>
      @if (props().nativeNotifications; as native) {
        <app-native-notifications [native]="native" />
      } @else {
        <app-web-push-section />
      }
      <app-chat-app-notifications />
    </app-settings-page>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsSection {
  protected readonly props = injectConfigProps();
}
