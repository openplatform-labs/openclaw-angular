import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { ComposerMenuOption } from "../../chat/composer-menus/menus/menu-option";
import type { MentionMenuView } from "../../chat/composer-menus/menus/mention-menu-view";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { MenuHeading } from "../../shared/floating/menu-heading";
import { ViewerAvatar } from "../../shared/identity/viewer-avatar";
import { Button } from "../../shared/ui/button";
import { iconFor } from "../../shared/ui/icons";
import { ScrollStateDirective } from "../../shared/ui/scroll-state";

/** The people that can be named in the text, below it. The focus stays in the text. */
@Component({
  selector: "app-palette-mention-menu",
  imports: [
    Button,
    IconDirective,
    MenuHeading,
    NgTemplateOutlet,
    ScrollStateDirective,
    TranslatePipe,
    ViewerAvatar,
  ],
  templateUrl: "./palette-mention-menu.html",
  styleUrl: "./styles/palette-mention-menu.css",
  host: {
    class: "mention-menu",
    role: "listbox",
    "[id]": "menu().listboxId",
    "[attr.aria-label]": "menu().label",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaletteMentionMenu {
  readonly menu = input.required<MentionMenuView>();

  private readonly list = viewChild.required<ElementRef<HTMLElement>>("list");
  private readonly activeId = computed(() => this.menu().activeId);
  private pointer: { readonly x: number; readonly y: number } | undefined;

  constructor() {
    afterRenderEffect(() => {
      const activeId = this.activeId();
      if (activeId) {
        untracked(this.list)
          .nativeElement.querySelector(`#${CSS.escape(activeId)}`)
          ?.scrollIntoView({ block: "nearest" });
      }
    });
  }

  protected icon(option: ComposerMenuOption) {
    return option.icon?.kind === "icon" ? iconFor(option.icon.name) : null;
  }

  protected person(option: ComposerMenuOption) {
    return option.icon?.kind === "person"
      ? {
          id: option.icon.person.profileId,
          name: option.icon.person.name,
          avatarUrl: option.icon.person.avatarUrl,
          identity: { type: "profile" as const, id: option.icon.person.profileId },
          watchedSessions: [],
        }
      : null;
  }

  /** The list also moves under a pointer that rests, which chooses nothing. */
  protected follow(event: PointerEvent, option: ComposerMenuOption): void {
    if (event.pointerType === "touch") {
      return;
    }
    const { clientX: x, clientY: y } = event;
    const moved = x !== this.pointer?.x || y !== this.pointer.y;
    this.pointer = { x, y };
    if (moved && !option.active) {
      option.hover();
    }
  }
}
