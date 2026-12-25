import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { Button } from "../../../../shared/ui/button";
import type { TemplateSignInCard } from "../creator-sign-in";
import { CLAWHUB_LOGO } from "./clawhub-logo";

registerEnglishCatalog(registerTemplateCreatorEnglish);

/** Signs in to ClawHub, where drafts are published, with a code that the reader enters there. */
@Component({
  selector: "app-template-sign-in-card",
  imports: [Button, TranslatePipe],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <openclaw-chat-clawhub-card>
      <div class="chat-clawhub-card clawhub-wrap template-creator__sign-in">
        <div class="chat-clawhub-card__listing">
          <span class="chat-clawhub-card__icon" aria-hidden="true"
            ><img alt="" [src]="logo"
          /></span>
          <span class="chat-clawhub-card__identity">
            <strong class="chat-clawhub-card__name clawhub-wrap">{{
              "templatesDraft.clawHub" | t
            }}</strong>
            <span
              class="chat-clawhub-card__status"
              role="status"
              [attr.data-approval-code]="signIn().showsCode() ? '' : null"
              >{{ signIn().status() }}</span
            >
            @if (signIn().manual(); as manual) {
              <span role="alert">{{ manual.message }}</span>
            }
          </span>
        </div>
        <div class="chat-clawhub-card__actions clawhub-wrap">
          @if (signIn().manual(); as manual) {
            <button appButton type="button" kind="tertiary" (click)="signIn().cancel()">
              {{ "common.cancel" | t }}
            </button>
            <a
              appButton
              target="_blank"
              rel="noopener noreferrer"
              [href]="manual.verificationUrl"
              >{{ "templatesDraft.signInOpen" | t }}</a
            >
          } @else {
            <button
              appButton
              type="button"
              class="chat-clawhub-card__sign-in"
              [busy]="signIn().starting()"
              (click)="signIn().activate()"
            >
              <span class="template-creator__sign-in-labels">
                <span [attr.aria-hidden]="signIn().showsCode() ? 'true' : null">{{
                  "templatesDraft.signIn" | t
                }}</span>
                <span [attr.aria-hidden]="signIn().showsCode() ? null : 'true'">{{
                  "templatesDraft.signInCopyOpen" | t
                }}</span>
              </span>
            </button>
          }
        </div>
      </div>
    </openclaw-chat-clawhub-card>
  `,
  styleUrls: ["../../../../chat/tools/rich-cards/styles/clawhub-card.css", "./sign-in-card.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateSignInCardView {
  readonly signIn = input.required<TemplateSignInCard>();
  protected readonly logo = CLAWHUB_LOGO;
}
