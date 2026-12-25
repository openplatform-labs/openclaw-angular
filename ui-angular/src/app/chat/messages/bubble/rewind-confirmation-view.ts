import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
  ElementRef,
  type EnvironmentInjector,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Checkbox } from "../../../shared/ui/checkbox";
import {
  registerRewindConfirmationView,
  type RewindConfirmationRequest,
} from "../../transcript/view/rewind-confirmation";
import { useMessageStyles } from "./message-styles";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/** "Rewind to this point?" beside the button that asks. Its owner places, closes and focuses it. */
@Component({
  selector: "app-rewind-confirmation",
  imports: [Checkbox, TranslatePipe],
  template: `
    <p class="chat-confirm-popover__text">{{ question() }}</p>
    <app-checkbox
      #remember
      class="chat-confirm-popover__remember"
      [label]="'chat.messages.dontAskAgain' | t"
    />
    <div class="chat-confirm-popover__actions">
      <button
        #cancel
        class="chat-confirm-popover__cancel"
        type="button"
        (click)="request().cancel()"
      >
        {{ "common.cancel" | t }}
      </button>
      <button
        #yes
        class="chat-confirm-popover__yes"
        type="button"
        (click)="request().confirm(remember.checked())"
      >
        {{ "chat.messages.rewind" | t }}
      </button>
    </div>
  `,
  host: {
    class: "chat-confirm-popover",
    role: "dialog",
    "aria-modal": "true",
    "[attr.aria-label]": "question()",
    "(click)": "$event.stopPropagation()",
    "(keydown.tab)": "wrapFocus($event, true)",
    "(keydown.shift.tab)": "wrapFocus($event, false)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RewindConfirmation {
  readonly request = input.required<RewindConfirmationRequest>();

  protected readonly question = computed(() => t("chat.messages.rewindConfirm"));
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly cancelButton = viewChild.required<ElementRef<HTMLButtonElement>>("cancel");
  private readonly remember = viewChild.required(Checkbox);
  private readonly rememberHost = viewChild.required<Checkbox, ElementRef<HTMLElement>>(Checkbox, {
    read: ElementRef,
  });
  private readonly yes = viewChild.required<ElementRef<HTMLButtonElement>>("yes");

  constructor() {
    useMessageStyles();
  }

  /** The dialog is modal: Tab goes round in it. */
  protected wrapFocus(event: Event, forward: boolean): void {
    const { activeElement } = this.element.ownerDocument;
    const yes = this.yes().nativeElement;
    if (forward && activeElement === yes) {
      event.preventDefault();
      this.remember().focus();
    } else if (!forward && this.rememberHost().nativeElement.contains(activeElement)) {
      event.preventDefault();
      yes.focus();
    }
  }
}

/** Call it once where the chat routes start, and the result when they end. */
export function provideRewindConfirmationView(injector: EnvironmentInjector): () => void {
  const application = injector.get(ApplicationRef);
  return registerRewindConfirmationView((request) => {
    const view = createComponent(RewindConfirmation, { environmentInjector: injector });
    view.setInput("request", request);
    application.attachView(view.hostView);
    view.changeDetectorRef.detectChanges();
    request.container.append(view.instance.element);
    return {
      element: view.instance.element,
      cancelButton: view.instance.cancelButton().nativeElement,
      dispose: () => view.destroy(),
    };
  });
}
