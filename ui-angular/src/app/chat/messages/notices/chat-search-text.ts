import { DestroyRef, Directive, ElementRef, inject, type OnInit } from "@angular/core";
import { registerChatSearchTextBlock } from "@ui/pages/chat/components/chat-search-highlight.ts";

/** On an element with text of the transcript: the search in the chat finds and marks it. */
@Directive({ selector: "[appChatSearchText]" })
export class ChatSearchText implements OnInit {
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.#destroyRef.onDestroy(registerChatSearchTextBlock(this.#element));
  }
}
