import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import {
  type DesktopHostSetup,
  hostDesktopSetupCopy,
} from "@ui/components/desktop/host-desktop-setup.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { createReturningFocus } from "./retain-content-focus";

/** The hints of the Systems page, in the words of this panel. */
const HINTS: Readonly<Record<string, string>> = {
  "systems.desktopSetupEnableHint": "desktop.hostDesktopEnableHint",
  "systems.screenSharingSetupHint": "desktop.hostScreenSharingSetupHint",
  "systems.desktopServerSetupHint": "desktop.hostDesktopServerSetupHint",
};

/** The computer of the Gateway shares no screen yet: what is missing, and the switch if possible. */
@Component({
  selector: "app-desktop-host-setup",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    @let host = facts();
    <div>{{ "desktop.hostDesktopOff" | t }}</div>
    <h2>{{ host.title | t }}</h2>
    <div>{{ host.hint | t }}</div>
    @if (host.network; as key) {
      <div>{{ key | t }}</div>
    }
    @if (host.account; as key) {
      <div>{{ key | t }}</div>
    }
    @if (host.detail; as detail) {
      <div>{{ detail }}</div>
    }
    @if (setup().error; as error) {
      <app-inline-alert compact tone="danger">{{ error }}</app-inline-alert>
    }
    @if (host.ready) {
      <button
        appButton
        type="button"
        class="desktop-button desktop-button--primary"
        [disabled]="!setup().canEnable || setup().busy"
        (click)="enable($event)"
      >
        {{ (setup().busy ? "systems.desktopSetupEnabling" : "systems.enableDesktopAccess") | t }}
      </button>
      <div>
        {{
          (setup().canEnable ? "systems.desktopSetupApplyHint" : "systems.desktopSetupAdminHint")
            | t
        }}
      </div>
    }
    @if (!host.ready || !setup().canEnable) {
      <button
        appButton
        type="button"
        kind="tertiary"
        class="desktop-button"
        [disabled]="loading()"
        (click)="checkAgain($event)"
      >
        {{ (loading() ? "desktop.refreshing" : "systems.desktopSetupCheckAgain") | t }}
      </button>
    }
  `,
  styles: `
    h2 {
      margin: 0;
      color: var(--text);
      font-size: 18px;
      line-height: 24px;
    }
  `,
  host: { class: "desktop-status", role: "status" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopHostSetupNotice {
  readonly setup = input.required<DesktopHostSetup>();
  readonly loading = input.required<boolean>();

  protected readonly facts = computed(() => {
    const { desktopSetup, platform } = this.setup().environment;
    const state = desktopSetup?.state;
    const mac = platform === "darwin";
    const { title, hint } = hostDesktopSetupCopy(state, mac, false);
    return {
      title,
      hint: HINTS[hint] ?? hint,
      ready: state === "ready" || state === "managed",
      network:
        state === "needs-server" || state === "ready"
          ? mac
            ? "desktop.screenSharingNetwork"
            : "desktop.desktopServerNetwork"
          : null,
      account:
        state === "ready"
          ? mac
            ? "desktop.hostScreenSharingAccount"
            : "desktop.hostDesktopServerAccount"
          : null,
      detail: state === "unsupported" ? desktopSetup?.detail : null,
    };
  });
  private readonly keepFocus = createReturningFocus(() => !this.loading() && !this.setup().busy);

  protected enable(event: Event): void {
    this.keepFocus(event);
    this.setup().onEnable();
  }

  protected checkAgain(event: Event): void {
    this.keepFocus(event);
    this.setup().onCheckAgain();
  }
}
