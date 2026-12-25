import {
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  type OnInit,
} from "@angular/core";
import type { MessageActionDetails } from "@ui/pages/chat/components/chat-message-markdown.types.ts";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";

/**
 * Marks the element of one message. Search, jumps, the position rail and the context menu of the
 * transcript find the message through it.
 */
@Directive({
  selector: "[appMessageElement]",
  host: {
    "[attr.data-message-id]": "appMessageElement()",
    "[attr.data-entry-id]": "entryId() || null",
  },
})
export class MessageElement implements OnInit {
  readonly appMessageElement = input.required<string>();
  readonly entryId = input<string>();
  readonly messageActions = input<MessageActionDetails | null>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly row = inject(TranscriptRowContext, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // The context menu reads the property of the element itself.
    effect(() => Object.assign(this.element, { messageActions: this.messageActions() }));
  }

  ngOnInit(): void {
    const register = this.row?.messageElementRef(this.appMessageElement());
    register?.(this.element);
    this.destroyRef.onDestroy(() => register?.(undefined));
  }
}
