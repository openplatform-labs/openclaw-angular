import {
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  Injectable,
} from "@angular/core";
import { provideMentionInviteDialog } from "../../new-session/composer/menus/mention-invite";
import { provideMoveToProjectDialog } from "../session-features/substitutes/move-to-project-dialog";

/** The dialogs of a chat that logic opens by a function call. Their code loads with the first use. */
@Injectable({ providedIn: "root" })
export class ChatDialogs {
  constructor() {
    const installed = createEnvironmentInjector(
      [
        provideMoveToProjectDialog({
          load: () =>
            import("../../../chat/header/menu/move-to-project-dialog").then(
              (module) => module.MoveToProjectDialog,
            ),
        }),
        provideMentionInviteDialog({
          load: () =>
            import("./mention-invite-dialog").then((module) => module.MentionInviteDialog),
        }),
      ],
      inject(EnvironmentInjector),
      "ChatDialogs",
    );
    inject(DestroyRef).onDestroy(() => installed.destroy());
  }
}
