import { Directive, input } from "@angular/core";
import type { ChatRowDisplay } from "@ui/lib/chat/row-display-facts.ts";

/**
 * What the last visit saved about the pictures of this row, so that they keep their size and show
 * at once. The message around the pictures sets it:
 *
 *     <div [appChatRowDisplay]="options().displayFacts?.forRow(entryId())">…</div>
 */
@Directive({ selector: "[appChatRowDisplay]" })
export class ChatRowDisplayDirective {
  readonly appChatRowDisplay = input.required<ChatRowDisplay | undefined>();
}
