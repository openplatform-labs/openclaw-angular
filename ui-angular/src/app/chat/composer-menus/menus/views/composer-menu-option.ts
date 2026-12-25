import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { ViewerAvatar, type FacepileUser } from "../../../../shared/identity/viewer-avatar";
import { MaskIcon } from "../../../../shared/ui/icons";
import type { ComposerMenuOption } from "../menu-option";
import { ComposerMenu } from "./composer-menu";

/** One row of a ComposerMenu. Port of `renderComposerMenuOption` in chat-composer-menu.tsx. */
@Component({
  selector: "app-composer-menu-option",
  imports: [MaskIcon, ViewerAvatar],
  template: `
    <span class="slash-menu-icon" aria-hidden="true">
      @if (person(); as person) {
        <openclaw-viewer-avatar [user]="person" decorative />
      } @else if (option().icon; as icon) {
        @if (icon.kind === "icon") {
          <i [appMaskIcon]="icon.name" [size]="15" [stroke]="1.6"></i>
        } @else if (icon.kind === "emoji") {
          {{ icon.text }}
        }
      }
    </span>
    <span class="slash-menu-copy">
      @let name = option().name;
      <!-- prettier-ignore -->
      <span class="slash-menu-name">{{ name.before }}@if (name.match) {<mark>{{ name.match }}</mark>}{{ name.after }}@if (option().args; as args) {<span class="slash-menu-args">{{ " " + args }}</span>}</span>
      @if (option().description; as description) {
        <span class="slash-menu-desc">{{ description }}</span>
      }
    </span>
    @if (option().value || option().opensChoices) {
      <span class="slash-menu-trail">
        @if (option().value; as value) {
          <span class="slash-menu-value">{{ value }}</span>
        }
        @if (option().opensChoices) {
          <i class="slash-menu-chevron" appMaskIcon="chevronRight" [size]="14" [stroke]="1.75"></i>
        }
      </span>
    }
  `,
  host: {
    class: "slash-menu-item",
    role: "option",
    "[class.slash-menu-item--active]": "option().active",
    "[class.slash-menu-item--current]": "option().current",
    "[id]": "option().id",
    "[attr.aria-selected]": "option().active",
    "(mousedown)": "press($event)",
    "(click)": "option().select()",
    "(pointermove)": "follow($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerMenuOptionRow {
  readonly option = input.required<ComposerMenuOption>();

  private readonly menu = inject(ComposerMenu);
  /** Stays the same object while another option gets active, so that the picture stays too. */
  protected readonly person = computed(
    (): FacepileUser | null => {
      const { icon } = this.option();
      if (icon?.kind !== "person") {
        return null;
      }
      const { profileId: id, name, avatarUrl } = icon.person;
      return { id, name, avatarUrl, identity: { type: "profile", id }, watchedSessions: [] };
    },
    {
      equal: (a, b) => a?.id === b?.id && a?.name === b?.name && a?.avatarUrl === b?.avatarUrl,
    },
  );

  protected press(event: MouseEvent): void {
    if (this.option().keepsFocus) {
      event.preventDefault();
    }
  }

  protected follow(event: PointerEvent): void {
    if (event.pointerType !== "touch" && this.menu.pointerMoved(event) && !this.option().active) {
      this.option().hover();
    }
  }
}
