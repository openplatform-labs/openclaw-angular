import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { ChatComposerView } from "../../../chat/composer/shell/composer/chat-composer-state";
import { ChatComposerDisabledBanner } from "../../../chat/composer/shell/status/chat-composer-disabled-banner";
import { ChatSelectionAnnotations } from "../../../chat/messages/comments";
import { ComposerQuestionDock } from "../../../chat/questions-approvals";
import { ChatImportBoundary } from "../../../chat/tools/cards/chat-import-boundary";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ComposerPluginActions } from "../../../shared/plugin-host/chat/composer-plugin-actions";
import { PaneOutboxRecovery } from "../send-engine/chat-outbox-recovery-view";
import type { ChatView } from "../view";
import { ChatComposerNotices } from "./chat-composer-notices";
import { ChatFooterNotices } from "./chat-footer-notices";

const queue = lazyComponent(() =>
  import("../../../chat/composer/shell/queue/chat-queue").then((module) => module.ChatQueue),
);

/**
 * What stays above a composer that a plugin draws: what waits for the user, the messages that are
 * not sent yet and the comments for the next one. Port of ChatComposerCompanion in
 * ui/src/pages/chat/chat-view.tsx.
 */
@Component({
  selector: "app-chat-composer-companion",
  imports: [
    ChatComposerDisabledBanner,
    ChatComposerNotices,
    ChatFooterNotices,
    ChatImportBoundary,
    ChatSelectionAnnotations,
    ComposerPluginActions,
    ComposerQuestionDock,
    PaneOutboxRecovery,
  ],
  template: `
    @let chat = view().props();
    @let companion = view().footer.companion();
    <div class="chat-footer__context">
      <app-chat-footer-notices companion [view]="view()" />
      <app-composer-plugin-actions
        kind="composer"
        [chat]="chat"
        [tasks]="composer().tasks.tasks"
        [presented]="view().presented()"
        [toolbar]="false"
      />
      <div class="agent-chat__composer-notices">
        <app-chat-composer-notices [notices]="view().notices.composer()" />
      </div>
      <app-composer-question-dock [panel]="composer().question()" />
      @if (companion.guidance; as banner) {
        <app-chat-composer-disabled-banner [banner]="banner" />
      }
      @if (queueInputs(); as inputs) {
        <app-chat-import-boundary inline [source]="queueView" [inputs]="inputs" />
      }
      @if (companion.annotations) {
        <app-chat-selection-annotations
          [attachments]="chat.attachments ?? []"
          [disabled]="companion.annotationsDisabled"
        />
      }
      @if (companion.recovery; as recovery) {
        <openclaw-chat-outbox-recovery
          [state]="recovery.state"
          [identity]="recovery.identity"
          (restored)="recovery.onRestored()"
        />
      }
    </div>
  `,
  // The frame of the composer that would load them is not there.
  styleUrl: "../../../chat/composer/shell/frame/styles/frame.css",
  styles: `
    app-chat-composer-companion > .chat-footer__context {
      width: calc(100% - var(--chat-composer-side-inset));
      max-width: var(--chat-thread-max-width);
      margin: var(--chat-composer-top-margin) auto 0;
    }

    @media (max-width: 768px),
      (max-width: 932px) and (max-height: 500px) and (orientation: landscape) {
      app-chat-composer-companion > .chat-footer__context {
        position: relative;
        width: calc(100% - 2 * var(--chat-mobile-edge-inset));
        margin-inline: auto;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposerCompanion {
  readonly view = input.required<ChatView>();
  readonly composer = input.required<ChatComposerView>();

  protected readonly queueView = queue;
  protected readonly queueInputs = computed(() => {
    const controls = this.composer().queue();
    return controls && { controls };
  });

  constructor() {
    const waiting = computed(() => this.queueInputs() !== undefined);
    effect(() => {
      if (waiting()) {
        untracked(queue.load);
      }
    });
  }
}
