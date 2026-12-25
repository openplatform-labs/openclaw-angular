import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  type TemplateRef,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { beginNativeWindowDragFromTopInset } from "@ui/app/native-window-drag.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { resolveMessageSender } from "@ui/lib/chat/sender-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveChatDefaultAvatarPlacement } from "@ui/pages/chat/components/chat-author-avatar.ts";
import { useMessageStyles } from "../../../chat/messages/bubble/message-styles";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { SessionBackgroundTarget } from "../../../shared/session-view/background/session-background-layout";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import type { NewSessionDraftPageView } from "../submission/draft-page-view";
import { DraftError } from "./draft-error";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const submission = lazyComponent(() =>
  import("./draft-submission").then((module) => module.NewSessionSubmission),
);
/** So that the message does not have to wait for its view. */
export const preloadNewSessionSubmission = submission.load;

/** The draft, or the message while its session is created. */
@Component({
  selector: "app-new-session-body",
  imports: [
    DraftError,
    LazyViewError,
    NgComponentOutlet,
    NgTemplateOutlet,
    SessionBackgroundTarget,
  ],
  template: `
    @let pending = view().pendingMessage();
    <div class="sr-only" role="status" aria-live="polite">{{ announcement() }}</div>
    <div
      appSessionBackgroundTarget="scroll"
      class="new-session-page__scroll"
      [class.chat-thread]="pending"
      [class.chat-thread--annotations]="pending"
      [class.chat-thread--direct]="pending && avatarPlacement() === 'footer'"
      [attr.inert]="submitting() && !pending ? '' : null"
      [attr.aria-busy]="submitting() ? 'true' : 'false'"
      (mousedown)="dragWindow($event)"
    >
      @if (view().error(); as error) {
        <app-draft-error [message]="error" />
      }
      @if (pending) {
        @if (submissionView.component(); as component) {
          <ng-container *ngComponentOutlet="component; inputs: submissionInputs()" />
        } @else if (submissionView.failure(); as failure) {
          <app-lazy-view-error
            inline
            [error]="failure.error"
            [stale]="failure.stale"
            (retry)="submissionView.load()"
          />
        } @else {
          <div class="new-session-page__starting chat-thread-inner">
            <div class="chat-group user chat-group--with-footer">
              <div class="chat-group-messages">
                <div class="chat-bubble" [attr.data-message-text]="plainText()">
                  <div class="chat-text new-session-page__plain-message">
                    @for (part of pending.content; track $index) {
                      <span>{{
                        part.type === "text" ? part.text : (part.fileName ?? part.attachment?.label)
                      }}</span>
                    }
                  </div>
                </div>
              </div>
              <div class="chat-group-footer"></div>
            </div>
            <div class="new-session-page__starting-status" role="status">{{ announcement() }}</div>
          </div>
        }
      }
      @if (!pending || view().completion()) {
        <ng-container [ngTemplateOutlet]="draft()" />
      }
    </div>
  `,
  styleUrls: ["./styles/page.css", "./styles/starting.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionBody {
  readonly view = input.required<NewSessionDraftPageView>();
  readonly submitting = input.required<boolean>();
  readonly openImage = input.required<(item: ImageLightboxItem) => void>();
  /** Also below the message, once the session is there but does not open by itself. */
  readonly draft = input.required<TemplateRef<unknown>>();

  protected readonly submissionView = submission;
  protected readonly dragWindow = beginNativeWindowDragFromTopInset;
  protected readonly avatarPlacement = computed(() => {
    const pending = this.view().pendingMessage();
    return resolveChatDefaultAvatarPlacement(
      true,
      pending && resolveMessageSender(pending["__openclaw"]) ? this.view().userId() : null,
    );
  });
  protected readonly announcement = computed(() =>
    this.view().pendingMessage()
      ? (this.view().completion()?.label ?? this.view().statusLabel() ?? t("newSession.starting"))
      : "",
  );
  protected readonly plainText = computed(() =>
    this.view()
      .pendingMessage()
      ?.content.flatMap((part) => (part.type === "text" ? [part.text] : []))
      .join("\n"),
  );
  protected readonly submissionInputs = computed(() => ({
    message: this.view().pendingMessage(),
    avatarPlacement: this.avatarPlacement(),
    openImage: this.openImage(),
    statusLabel: this.view().statusLabel(),
    completion: this.view().completion(),
  }));

  constructor() {
    useMessageStyles();
    const waiting = computed(() => Boolean(this.view().pendingMessage()));
    effect(() => {
      if (waiting()) {
        untracked(submission.load);
      }
    });
  }
}
