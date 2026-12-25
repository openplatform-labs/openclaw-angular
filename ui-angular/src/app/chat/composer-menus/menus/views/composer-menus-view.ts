import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { ComposerEditor } from "../../../composer/editor";
import { connectInvocationMenus } from "../../../model-controls/model/picker-dismissal";
import type { ComposerMenuState } from "../composer-menus";
import { EmojiMenu } from "./emoji-menu";
import { HumanMentionMenuView } from "./human-mention-menu";
import { SkillMenu } from "./skill-menu";
import { SlashMenu } from "./slash-menu";

/**
 * Every list that can open while someone writes: commands, skills, emoji and people. It stands in
 * the `agent-chat__input` box of the composer, before the text:
 *
 *     const editor = createComposerEditor({ ... });
 *     const menus = createComposerMenus({ editor, props });
 *
 *     <app-composer-menus [editor]="editor" [menus]="menus" />
 *     <openclaw-composer-editor [editor]="editor" />
 */
@Component({
  selector: "app-composer-menus",
  imports: [EmojiMenu, HumanMentionMenuView, SkillMenu, SlashMenu],
  template: `
    @if (menus().slash(); as view) {
      <app-slash-menu [view]="view" />
    }
    @if (menus().skills(); as view) {
      <app-skill-menu [view]="view" />
    }
    @if (menus().emoji(); as view) {
      <app-emoji-menu
        [view]="view"
        [paneId]="editor().options.paneId()"
        [textarea]="editor().options.composer.element.current()"
        [registerPopup]="menus().registerEmojiPopup"
      />
    }
    @if (menus().mentions(); as view) {
      <app-human-mention-menu [view]="view" />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerMenusView {
  readonly editor = input.required<ComposerEditor>();
  readonly menus = input.required<ComposerMenuState>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    connectInvocationMenus({
      element: () => host.querySelector<HTMLElement>(".slash-menu--commands, .skill-menu"),
      textarea: () => untracked(() => this.editor().options.composer.element.textarea),
      dismiss: (reason) => untracked(() => this.menus().dismiss(reason)),
    });
  }
}
