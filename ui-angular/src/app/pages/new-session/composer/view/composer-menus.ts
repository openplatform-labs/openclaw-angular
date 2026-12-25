import { computed, type Signal } from "@angular/core";
import type { Overlay } from "@ui/components/overlay-types.ts";
import type { NewSessionComposerTextarea } from "@ui/pages/new-session/composer-textarea.ts";
import {
  resolveEmojiMenuView,
  resolveMentionMenuView,
  resolveSkillMenuView,
  resolveSlashMenuView,
} from "../../../../chat/composer-menus";
import { NEW_SESSION_PANE_ID } from "../composer-frame";
import type { NewSessionComposer } from "../new-session-composer";

/** The open lists of the composer, as the shared menu components take them. */
export function createComposerMenuViews(
  composer: NewSessionComposer,
  textarea: Signal<NewSessionComposerTextarea>,
) {
  const { frame, menus } = composer;
  return {
    slash: computed(() => {
      const { slashMenuHost, slashMenuVisible, visibleMessage } = frame();
      return slashMenuVisible
        ? resolveSlashMenuView(menus().slash, slashMenuHost, visibleMessage, {})
        : null;
    }),
    skill: computed(() => {
      const { skillMenuHost, skillMenuVisible } = frame();
      return skillMenuVisible ? resolveSkillMenuView(menus().skill, skillMenuHost) : null;
    }),
    mention: computed(() => resolveMentionMenuView(menus().mention, frame().mentionMenuHost)),
    emoji: computed(() => {
      frame();
      return resolveEmojiMenuView(menus().emoji, NEW_SESSION_PANE_ID, textarea().getTextarea());
    }),
    /** The popup of the emoji stands at the caret, so the state of the list places it. */
    registerEmojiPopup: (overlay: Overlay): (() => void) => {
      const { emoji } = menus();
      emoji.popupRef(overlay);
      const element = textarea().getTextarea();
      if (element) {
        emoji.updatePresentation(element, emoji.state.target?.start ?? null);
      }
      return () => emoji.popupRef();
    },
  };
}
