import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  ViewEncapsulation,
  viewChildren,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  chatCommentLineEnd,
  resolveChatCommentAnchor,
} from "@ui/pages/chat/components/chat-comment-anchor.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { currentChatComments, dispatchChatCommentAction } from "./comment-actions";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

const PIN_SIZE = 24;
/** Keeps a pin clear of the scrollbar. */
const PIN_EDGE = 28;

export type ChatCommentPinsHandle = {
  visiblePin(id: string): HTMLButtonElement | undefined;
};

/** The transcript in which the commented messages are looked up. */
export type ChatCommentPinsTranscript = {
  readonly messageElements: { readonly elements: ReadonlyMap<string, HTMLElement> };
  readonly contentElement: HTMLElement | null;
};

type PlacedPin = { readonly pin: HTMLButtonElement; readonly left: number; readonly top: number };

/**
 * A pin at the end of each commented passage of the transcript, which opens the comment. Put it
 * into `.chat-thread`, which it follows on scroll, on resize and on changes above a passage.
 *
 *     <openclaw-chat-comment-pins [threadState]="threadState()" [transcript]="session()"
 *       [attachments]="attachments()" [sessionKey]="sessionKey()" [disabled]="disabled()" />
 *
 * Port of ui/src/pages/chat/components/chat-comment-pins.tsx.
 */
@Component({
  selector: "openclaw-chat-comment-pins",
  imports: [Button, TranslatePipe],
  template: `
    @for (attachment of comments(); track attachment.id; let index = $index) {
      <button
        #pin
        appButton
        type="button"
        class="chat-comment-pin"
        [icon]="icon"
        [attr.data-attachment-id]="attachment.id"
        [attr.aria-label]="'chat.messages.editAnnotation' | t: { number: '' + (index + 1) }"
        [title]="attachment.selectionAnnotation.comment || attachment.selectionAnnotation.text"
        [disabled]="disabled()"
        (pointerup)="$event.stopPropagation()"
        (click)="edit($event, attachment.id)"
      ></button>
    }
  `,
  styleUrl: "./styles/comment-pins.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCommentPins implements ChatCommentPinsHandle {
  /** Gets this component as `commentPins` as long as it is mounted. */
  readonly threadState = input<{ commentPins?: ChatCommentPinsHandle }>();
  readonly transcript = input<ChatCommentPinsTranscript>();
  readonly attachments = input<readonly ChatAttachment[]>([]);
  readonly sessionKey = input("");
  readonly disabled = input(false);

  protected readonly icon = iconFor("messageSquare");
  protected readonly comments = computed(() =>
    currentChatComments(this.attachments(), this.sessionKey(), "source"),
  );
  private readonly pins = viewChildren<unknown, ElementRef<HTMLButtonElement>>("pin", {
    read: ElementRef,
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private root: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | undefined;
  private observedContent: Element | undefined;
  /** The commented messages, once every pin has its place. */
  private anchors: readonly HTMLElement[] | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect((onCleanup) => {
      const state = this.threadState();
      if (state) {
        state.commentPins = this;
        onCleanup(() => {
          if (state.commentPins === this) {
            state.commentPins = undefined;
          }
        });
      }
    });
    effect(() => {
      this.transcript();
      this.comments();
      untracked(() => this.queueLayout());
    });
    afterNextRender(() => {
      this.root = this.host.closest(".chat-thread");
      if (this.root) {
        destroyRef.onDestroy(this.follow(this.root));
      }
    });
    destroyRef.onDestroy(() => cancelLayout(this.host));
  }

  visiblePin(id: string): HTMLButtonElement | undefined {
    const thread = this.root?.getBoundingClientRect();
    return (
      thread &&
      this.buttons().find((pin) => {
        if (!pin.isConnected || pin.dataset["attachmentId"] !== id || pin.hidden) {
          return false;
        }
        const bounds = pin.getBoundingClientRect();
        return (
          bounds.width > 0 &&
          bounds.height > 0 &&
          bounds.top >= Math.max(thread.top, 0) &&
          bounds.bottom <= Math.min(thread.bottom, window.innerHeight) &&
          bounds.left >= Math.max(thread.left, 0) &&
          bounds.right <= Math.min(thread.right, window.innerWidth)
        );
      })
    );
  }

  protected edit(event: Event, id: string): void {
    event.stopPropagation();
    dispatchChatCommentAction(event, id, "edit");
  }

  private buttons(): HTMLButtonElement[] {
    return this.pins().map((pin) => pin.nativeElement);
  }

  private follow(root: HTMLElement): () => void {
    const queueLayout = () => this.queueLayout();
    const resizes = new ResizeObserver(queueLayout);
    this.resizeObserver = resizes;
    resizes.observe(root);
    const changes = new MutationObserver((records) => {
      if (records.some((record) => this.canMovePins(record.target))) {
        queueLayout();
      }
    });
    changes.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    const stopScroll = listen(root, "scroll", queueLayout, { passive: true });
    queueLayout();
    return () => {
      resizes.disconnect();
      changes.disconnect();
      stopScroll();
    };
  }

  /** Not when only something after every commented message has changed, such as a streaming one. */
  private canMovePins(target: Node): boolean {
    return (
      !this.host.contains(target) &&
      !this.anchors?.every((bubble) => {
        const position = bubble.compareDocumentPosition(target);
        return (
          (position & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
          (position &
            (Node.DOCUMENT_POSITION_CONTAINED_BY | Node.DOCUMENT_POSITION_DISCONNECTED)) ===
            0
        );
      })
    );
  }

  private queueLayout(): void {
    if (this.host.isConnected) {
      scheduleLayout(this.host, () => this.layoutPins());
    }
  }

  private observeContent(content: Element | undefined): void {
    if (content === this.observedContent) {
      return;
    }
    if (this.observedContent) {
      this.resizeObserver?.unobserve(this.observedContent);
    }
    if (content) {
      this.resizeObserver?.observe(content);
    }
    this.observedContent = content;
  }

  /** Measures, and returns what then moves the pins. */
  private layoutPins(): (() => void) | undefined {
    const { root } = this;
    if (!root) {
      return undefined;
    }
    const content = this.transcript()?.contentElement;
    this.observeContent(content?.isConnected ? content : undefined);
    const origin = this.host.getBoundingClientRect();
    const edge = root.getBoundingClientRect().right - PIN_EDGE;
    const placedPins: PlacedPin[] = [];
    const hiddenPins: HTMLButtonElement[] = [];
    const anchors: HTMLElement[] = [];
    let complete = true;
    const pins = this.buttons();
    for (const { id, selectionAnnotation } of this.comments()) {
      const pin = pins.find((item) => item.dataset["attachmentId"] === id);
      if (!pin) {
        complete = false;
        continue;
      }
      const anchor = resolveChatCommentAnchor(
        this.transcript()?.messageElements.elements.values() ?? [],
        selectionAnnotation,
      );
      const line = anchor && chatCommentLineEnd(anchor);
      if (!line) {
        hiddenPins.push(pin);
        complete = false;
        continue;
      }
      anchors.push(anchor.bubble);
      let left = Math.min(line.right + 4, edge) - origin.left;
      let top = line.top + (line.height - PIN_SIZE) / 2 - origin.top;
      const isOccupied = (placed: PlacedPin) =>
        Math.abs(placed.left - left) < PIN_SIZE && Math.abs(placed.top - top) < PIN_SIZE;
      while (placedPins.some(isOccupied)) {
        if (left + PIN_SIZE * 2 <= edge - origin.left) {
          left += PIN_SIZE;
        } else {
          top += PIN_SIZE;
        }
      }
      placedPins.push({ pin, left, top });
    }
    this.anchors = complete ? anchors : null;
    return () => {
      for (const pin of hiddenPins) {
        pin.hidden = true;
      }
      for (const { pin, left, top } of placedPins) {
        pin.hidden = false;
        pin.style.left = `${left}px`;
        pin.style.top = `${top}px`;
      }
    };
  }
}
