import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import {
  ChatComposer,
  ComposerBox,
  ComposerField,
  ComposerFrame,
  SendButton,
} from "../../app/chat/composer/shell";
import { APPLICATION_GATEWAY, GatewayService } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { GalleryState } from "../gallery-state";
import { app, createState, STATES } from "./composer-shell-fixtures";

/** The composer of a conversation, and its parts on other pages. */
@Component({
  imports: [ChatComposer, ComposerBox, ComposerField, ComposerFrame, GalleryState, SendButton],
  template: `
    @for (state of states; track state.label) {
      <gallery-state [label]="state.label">
        <app-chat-composer [composer]="state.composer" />
      </gallery-state>
    }
    <gallery-state label="Another page: a field of its own">
      <app-composer-frame>
        <app-composer-box [textarea]="field">
          <app-composer-field composerEditor placeholder="What should the agent do?">
            <textarea
              #field
              rows="1"
              aria-label="What should the agent do?"
              placeholder="What should the agent do?"
            ></textarea>
          </app-composer-field>
          <button composerActions appSendButton label="Send" disabled></button>
        </app-composer-box>
      </app-composer-frame>
    </gallery-state>
    @for (type of inline; track type) {
      <gallery-state [label]="'In one line: ' + type">
        <app-composer-frame>
          <app-composer-box inline>
            <app-composer-field composerEditor [placeholder]="hint(type)">
              @if (type === "password") {
                <input
                  type="password"
                  autocomplete="off"
                  [attr.aria-label]="hint(type)"
                  [placeholder]="hint(type)"
                />
              } @else {
                <textarea
                  rows="1"
                  [attr.aria-label]="hint(type)"
                  [placeholder]="hint(type)"
                ></textarea>
              }
            </app-composer-field>
            <button composerInlineActions appSendButton label="Send" [waiting]="waiting()"></button>
          </app-composer-box>
        </app-composer-frame>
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
export default class ComposerShellSection {
  protected readonly states = STATES.map((state) => createState(state));
  protected readonly inline = ["text", "password"] as const;
  protected readonly waiting = signal(false);

  protected hint(type: "text" | "password"): string {
    return type === "password" ? "Paste the key of your provider" : "Ask about your setup";
  }
}
