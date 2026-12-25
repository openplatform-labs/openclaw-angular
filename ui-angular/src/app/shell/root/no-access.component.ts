import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { registerLoginEnglish } from "@ui/i18n/locales/en-login.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { DocumentMessage } from "./document-message.component";
import { ShellRootService } from "./shell-root.service";

registerEnglishCatalog(registerLoginEnglish);

/** The account is signed in and may see nothing. App loads it, because its texts are large. */
@Component({
  selector: "app-no-access",
  imports: [DocumentMessage, TranslatePipe],
  template: `
    <app-document-message
      [message]="'login.noAccess' | t"
      [actionLabel]="'login.gatewaySettings' | t"
      (action)="root.openGatewaySettings()"
    />
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoAccess {
  protected readonly root = inject(ShellRootService);
}
