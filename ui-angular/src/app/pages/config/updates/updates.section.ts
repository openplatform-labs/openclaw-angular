import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import arrowLeft from "@carbon/icons/es/arrow--left/16.js";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ConfigPageService } from "../shell/config-page.service";
import { CurrentUpdateView, UpdateWarnings } from "./current-update";
import { DeviceUpdatesView } from "./device-updates-view";
import { UpdateDetails } from "./update-details";
import { UpdateEvent } from "./update-event";
import { UpdatesFacts } from "./updates-facts";
import { createUpdatesPage } from "./updates-page";

/** Updates of the gateway: the state now, what happened before, and the settings about it. */
@Component({
  selector: "app-updates-section",
  imports: [
    CurrentUpdateView,
    DeviceUpdatesView,
    IconDirective,
    InlineAlert,
    RetryAction,
    SettingsPage,
    TranslatePipe,
    UpdateDetails,
    UpdateEvent,
    UpdatesFacts,
    UpdateWarnings,
  ],
  templateUrl: "./updates.section.html",
  styleUrl: "./updates.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdatesSection {
  private readonly page = inject(ConfigPageService);
  protected readonly updates = createUpdatesPage(
    inject(APPLICATION_CONTEXT),
    this.page.state,
    this.page.view.fullHistory,
  );
  protected readonly gateway = this.updates.gateway;
  protected readonly arrowLeft = arrowLeft;
}
