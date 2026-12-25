import { afterNextRender, ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { ShellRootService } from "../root/shell-root.service";
import { LoginGate } from "./login-gate";

/** The login page of the application, for the view "login" of ShellRootService. */
@Component({
  selector: "app-login-view",
  imports: [LoginGate],
  template: `
    <openclaw-login-gate
      [connection]="root.login"
      [resourceBasePath]="resourceBasePath"
      [offersSettings]="root.loginOffersSettings()"
      (openSettings)="root.openGatewaySettings()"
    />
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginView {
  protected readonly root = inject(ShellRootService);
  protected readonly resourceBasePath = inject(APPLICATION_CONTEXT).resourceBasePath;

  constructor() {
    // The picture of the last visit must not cover the page.
    afterNextRender(() => finishBootFrame());
  }
}
