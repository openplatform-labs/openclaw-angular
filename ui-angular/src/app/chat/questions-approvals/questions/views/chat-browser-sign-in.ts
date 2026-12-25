import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerBrowserEnglish } from "@ui/i18n/locales/en-browser.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { Button } from "../../../../shared/ui/button";
import { ChatActionCard } from "../../../tools/cards/action-card";
import { createBrowserSignIn } from "../browser-sign-in";

registerEnglishCatalog(registerBrowserEnglish);

/**
 * The browser of an agent waits for a sign-in. The user name and the password are read from the
 * form once, when it is sent; no signal, output or attribute carries them.
 */
@Component({
  selector: "app-chat-browser-sign-in",
  imports: [Button, ChatActionCard],
  template: `
    @if (signIn.view(); as view) {
      <!-- Another request gets other fields. -->
      @for (id of [view.id]; track id) {
        <app-chat-action-card
          icon="lock"
          [heading]="view.title"
          [subtitle]="view.error"
          [inline]="!view.fields"
        >
          <form
            #form
            class="chat-sign-in"
            autocomplete="off"
            (submit)="$event.preventDefault(); signIn.submit(form)"
          >
            @if (view.fields; as fields) {
              <label class="field chat-native-field">
                <span>{{ fields.username }}</span>
                <input
                  type="text"
                  required
                  autocomplete="off"
                  autocapitalize="none"
                  spellcheck="false"
                  class="chat-native-input"
                  [disabled]="view.busy"
                />
              </label>
              <label class="field chat-native-field">
                <span>{{ fields.password }}</span>
                <input
                  type="password"
                  required
                  autocomplete="off"
                  class="chat-native-input"
                  [disabled]="view.busy"
                />
              </label>
            }
            <div class="filters">
              @if (view.openLabel) {
                <button
                  appButton
                  type="button"
                  kind="ghost"
                  class="btn--ghost"
                  [disabled]="view.busy"
                  (click)="signIn.open()"
                >
                  {{ view.openLabel }}
                </button>
              }
              <button
                appButton
                type="button"
                kind="tertiary"
                [disabled]="view.busy"
                (click)="signIn.skip()"
              >
                {{ view.skipLabel }}
              </button>
              <button appButton type="submit" class="primary" [disabled]="view.busy">
                {{ view.submitLabel }}
              </button>
            </div>
          </form>
        </app-chat-action-card>
      }
    }
  `,
  styleUrls: ["./styles/native-field.css", "./styles/action-cards.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatBrowserSignIn {
  /** `browserSignIn` of `ChatFooter`. Undefined hides the card. */
  readonly sessionKey = input<string>();
  readonly messages = input<readonly unknown[]>();
  readonly toolMessages = input<readonly unknown[]>();

  protected readonly signIn = createBrowserSignIn({
    props: computed(() => ({
      sessionKey: this.sessionKey(),
      messages: this.messages(),
      toolMessages: this.toolMessages(),
    })),
  });
}
