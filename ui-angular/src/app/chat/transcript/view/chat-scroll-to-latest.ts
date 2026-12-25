import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * The round button above the composer that says that there are new messages below, and goes there.
 * It stands between the conversation and the footer, and takes no place:
 *
 *     <app-chat-scroll-to-latest [visible]="view.interactions.scrollToLatest().visible"
 *       [bindButton]="view.elements.scrollToLatest.bind"
 *       (wheel)="view.interactions.onWheel($event)"
 *       (pressed)="view.interactions.onScrollToLatest($event)" />
 *
 * `pressed` gives the button: its owner moves the focus before the button becomes inert.
 *
 * Port of the button in ui/src/pages/chat/chat-view.tsx.
 */
@Component({
  selector: "app-chat-scroll-to-latest",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="chat-scroll-to-bottom-wrap">
      <button
        #button
        type="button"
        class="chat-scroll-to-bottom"
        [attr.data-visible]="visible()"
        [attr.inert]="visible() ? null : ''"
        [attr.aria-hidden]="!visible()"
        [attr.aria-label]="label() ?? ('chat.actions.scrollToLatest' | t)"
        (click)="pressed.emit(button)"
      >
        <svg [appIcon]="arrow"></svg>
      </button>
    </div>
  `,
  styleUrl: "./styles/scroll-to-latest.css",
  // The composer looks the button up, and moves it with variables of the chat.
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatScrollToLatest implements AfterViewInit {
  readonly visible = input.required({ transform: flag });
  readonly label = input<string>();
  /** Gets the button while it is on the page. The result releases it. */
  readonly bindButton = input<(button: HTMLButtonElement) => void | (() => void)>();
  readonly pressed = output<HTMLButtonElement>();

  protected readonly arrow = iconFor("arrowDown");
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>("button");
  private readonly destroyRef = inject(DestroyRef);

  ngAfterViewInit(): void {
    const release = this.bindButton()?.(this.button().nativeElement);
    if (release) {
      this.destroyRef.onDestroy(release);
    }
  }
}
