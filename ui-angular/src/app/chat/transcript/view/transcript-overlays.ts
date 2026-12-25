import {
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  Injectable,
} from "@angular/core";
import { provideChatThreadMenu } from "../../header/menu/chat-thread-menu";
import { provideRewindConfirmationView } from "../../messages/bubble/rewind-confirmation-view";
import { registerChatCommentViews } from "../../messages/comments/register-comment-views";

/**
 * What opens over a transcript: the menu of a message, the toolbar for selected text, the editor of
 * a comment and the question before a rewind. ui/src has one place for each of them, whatever the
 * number of panes, so they are set up once, with the first transcript.
 */
@Injectable({ providedIn: "root" })
export class TranscriptOverlays {
  constructor() {
    const environment = inject(EnvironmentInjector);
    const menu = createEnvironmentInjector([provideChatThreadMenu()], environment, "chat menus");
    const releases = [
      registerChatCommentViews(environment),
      provideRewindConfirmationView(environment),
      () => menu.destroy(),
    ];
    inject(DestroyRef).onDestroy(() => releases.forEach((release) => release()));
  }
}
