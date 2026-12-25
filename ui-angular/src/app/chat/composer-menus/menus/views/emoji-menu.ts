import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { createOverlay, findOverlayParent } from "@ui/components/overlay-lifecycle.ts";
import type { Overlay } from "@ui/components/overlay-types.ts";
import { acquireNativeOverlaySurface } from "@ui/lib/native-overlay-occlusion.ts";
import { paneDomId } from "@ui/pages/chat/components/chat-composer-dom.ts";
import type { EmojiMenuView } from "../mention-menu-view";
import { ComposerMenu } from "./composer-menu";
import { ComposerMenuOptionRow } from "./composer-menu-option";

/**
 * Emoji for a shortcode such as ":smi", in a popup at the caret. The state of the list opens and
 * places the popup, for which it gets the overlay. Port of chat-composer-emoji.tsx.
 */
@Component({
  selector: "app-emoji-menu",
  imports: [ComposerMenu, ComposerMenuOptionRow],
  template: `
    <div #surface class="oc-overlay emoji-menu-popup" popover="manual">
      <app-composer-menu class="emoji-menu" [list]="view()">
        @for (option of view().options; track option.id) {
          <app-composer-menu-option [option]="option" />
        }
      </app-composer-menu>
    </div>
  `,
  styleUrls: ["../../../../shared/floating/styles/overlay.css", "./styles/emoji-menu.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmojiMenu {
  readonly view = input.required<EmojiMenuView>();
  readonly paneId = input.required<string>();
  readonly textarea = input.required<HTMLTextAreaElement | null>();
  /** Returns what takes the popup away from the state again. */
  readonly registerPopup = input.required<(overlay: Overlay) => () => void>();

  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");

  constructor() {
    let release: (() => void) | undefined;
    afterNextRender(() =>
      untracked(() => {
        const overlay = createOverlay(paneDomId(this.paneId(), "emoji-popup"), undefined, {
          acquireOcclusion: acquireNativeOverlaySurface,
          exclusiveGroup: "menu",
          dismissOutsideFocus: false,
        });
        overlay.bindSurface(this.surface().nativeElement);
        const textarea = this.textarea();
        if (textarea) {
          overlay.setParent(findOverlayParent(textarea));
        }
        const unregister = this.registerPopup()(overlay);
        release = () => {
          unregister();
          overlay.dispose();
        };
      }),
    );
    inject(DestroyRef).onDestroy(() => release?.());
  }
}
