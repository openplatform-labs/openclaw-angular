import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { revealInScrollRegion } from "@ui/components/scroll-state.ts";
import { ScrollStateDirective } from "../../../../shared/ui/scroll-state";
import type { ComposerMenuList } from "../menu-option";

/**
 * The frame of every list that opens while someone writes. The focus stays in the text, whose
 * `aria-activedescendant` names the option that is kept visible here.
 */
@Component({
  selector: "app-composer-menu",
  imports: [ScrollStateDirective],
  template: `<div #scroll appScrollState class="slash-menu__scroll"><ng-content /></div>`,
  styleUrls: ["./styles/composer-menu.css", "./styles/composer-menu-option.css"],
  // The frame of the composer places the lists by their class.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "slash-menu",
    role: "listbox",
    "[id]": "list().listboxId",
    "[attr.aria-label]": "list().label",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerMenu {
  readonly list = input.required<ComposerMenuList>();

  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>("scroll");
  private readonly activeId = computed(() => this.list().activeId);
  private x: number | undefined;
  private y: number | undefined;

  constructor() {
    afterRenderEffect(() => {
      const activeId = this.activeId();
      const region = untracked(this.scroll).nativeElement;
      const option = activeId ? region.querySelector(`#${CSS.escape(activeId)}`) : null;
      if (option) {
        revealInScrollRegion(region, option);
      }
    });
  }

  /** False while the list scrolls under a pointer that rests, which chooses nothing. */
  pointerMoved({ clientX, clientY }: PointerEvent): boolean {
    const moved = clientX !== this.x || clientY !== this.y;
    this.x = clientX;
    this.y = clientY;
    return moved;
  }
}
