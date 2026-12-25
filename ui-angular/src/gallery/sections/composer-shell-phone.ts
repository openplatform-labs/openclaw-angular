import { ChangeDetectionStrategy, Component } from "@angular/core";
import { ChatComposer } from "../../app/chat/composer/shell";
import { APPLICATION_GATEWAY, GatewayService } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { GalleryState } from "../gallery-state";
import { app, createState, PHONE_STATES } from "./composer-shell-fixtures";

/** The composer of a conversation on a phone. Wider pages show it too, but the app does not. */
@Component({
  imports: [ChatComposer, GalleryState],
  template: `
    @for (state of states; track state.label) {
      <gallery-state [label]="state.label">
        <!-- The cards above the composer float over the conversation. -->
        <div style="padding-top: 56px"><app-chat-composer [composer]="state.composer" /></div>
      </gallery-state>
    }
  `,
  providers: [
    { provide: APPLICATION_CONTEXT, useValue: app.context },
    { provide: APPLICATION_GATEWAY, useValue: app.gateway },
    GatewayService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ComposerShellPhoneSection {
  protected readonly states = PHONE_STATES.map((state) => createState(state, true));
}
