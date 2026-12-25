import { ChangeDetectionStrategy, Component } from "@angular/core";
import chevron from "@carbon/icons/es/chevron--right/16.js";
import { registerDevicePairSecureAccessEnglish } from "@ui/i18n/locales/en-device-pair-secure-access.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DocsLink } from "../../../shared/settings-kit/links";
import { ConnectCommand } from "../../../shell/login/connect-command";

registerEnglishCatalog(registerDevicePairSecureAccessEnglish);

/** What to do when the gateway only listens on its own computer, so that no phone reaches it. */
@Component({
  selector: "app-secure-access",
  imports: [ConnectCommand, DocsLink, IconDirective, TranslatePipe],
  template: `
    <p>{{ "devices.pairing.secureAccess.intro" | t }}</p>
    <section class="device-pair-setup__command">
      <strong>{{ "devices.pairing.secureAccess.tailscaleTitle" | t }}</strong>
      <p>{{ "devices.pairing.secureAccess.tailscaleSteps" | t }}</p>
      <app-connect-command command="openclaw config set gateway.tailscale.mode serve" />
      <app-docs-link url="https://docs.openclaw.ai/gateway/tailscale">{{
        "devices.pairing.secureAccess.tailscaleGuide" | t
      }}</app-docs-link>
    </section>
    <details class="device-pair-setup__fallback">
      <summary>
        <svg [appIcon]="chevronIcon"></svg>
        {{ "devices.pairing.secureAccess.lanTitle" | t }}
      </summary>
      <p>{{ "devices.pairing.secureAccess.lanWarning" | t }}</p>
      <app-connect-command command="openclaw config set gateway.bind lan" />
      <p>
        {{
          "devices.pairing.secureAccess.lanUndo"
            | t: { command: "openclaw config set gateway.bind loopback" }
        }}
      </p>
    </details>
    <details class="device-pair-setup__fallback">
      <summary>
        <svg [appIcon]="chevronIcon"></svg>
        {{ "devices.pairing.secureAccess.publicTitle" | t }}
      </summary>
      <p>{{ "devices.pairing.secureAccess.publicHint" | t }}</p>
    </details>
    <p>{{ "devices.pairing.secureAccess.afterRestart" | t }}</p>
  `,
  host: { class: "device-pair-setup__command" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecureAccess {
  protected readonly chevronIcon = chevron;
}
