import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  untracked,
} from "@angular/core";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { showToast } from "@ui/lib/toast.ts";
import { releaseDisplacedChatAttachmentPayloads } from "@ui/pages/chat/attachment-payload-store.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import { currentAttachments } from "@ui/pages/chat/components/chat-attachment-draft.ts";
import { stagedAttachmentBytes } from "@ui/pages/chat/components/chat-attachments.ts";
import { createChatSelectionAttachment } from "@ui/pages/chat/components/chat-selection-attachment.ts";
import { focusWithoutTooltip } from "../../../shared/floating/tooltip-surface";
import { showChatAnnotationEditor } from "../../transcript/view/selection-popup";
import {
  currentChatComments,
  type ChatCommentAction,
  type CommentAttachment,
} from "./comment-actions";

/**
 * Changes and removes the comments of a draft. It shows nothing itself: it answers the
 * `openclaw-comment-action` events of pins and previews anywhere in the `.chat` element around it,
 * and opens the editor for one comment.
 *
 *     <openclaw-chat-comment-controller
 *       [props]="attachmentControls()" [sessionKey]="sessionKey()" [paneId]="paneId()"
 *       [presented]="presented()" [disabled]="!canSend()"
 *       [onFocusComposer]="focusComposer" [visiblePin]="visiblePin" [sourceBubbles]="sourceBubbles"
 *     />
 *
 * Port of ui/src/pages/chat/components/chat-comment-actions.runtime.ts.
 */
@Component({
  selector: "openclaw-chat-comment-controller",
  template: "",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatCommentController {
  readonly props = input.required<ChatAttachmentControlsProps>();
  readonly disabled = input(false);
  readonly sessionKey = input.required<string>();
  readonly paneId = input.required<string>();
  readonly presented = input(true);
  readonly onFocusComposer = input<() => void>();
  /** The pin of a comment in the transcript, if the reader can see it. */
  readonly visiblePin = input<(id: string) => HTMLElement | undefined>();
  /** The messages in which the commented text can be marked. */
  readonly sourceBubbles = input<() => Iterable<HTMLElement> | undefined>();

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private editorOwner: AbortController | undefined;
  private editingId: string | undefined;
  private focusFrame: number | undefined;

  private readonly readScope = computed(
    () => ({ signal: this.props().readSignal, sessionKey: this.sessionKey() }),
    {
      equal: (before, next) =>
        before.signal === next.signal && before.sessionKey === next.sessionKey,
    },
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect((onCleanup) => {
      const { signal } = this.readScope();
      this.retireEditor();
      if (signal) {
        onCleanup(listen(signal, "abort", () => this.retireEditor(), { once: true }));
      }
    });
    effect(() => {
      const attachments = currentAttachments(this.props());
      const comments = currentChatComments(attachments, this.sessionKey());
      const { editingId } = this;
      if (
        !this.presented() ||
        this.disabled() ||
        (editingId && !comments.some((item) => item.id === editingId))
      ) {
        this.retireEditor();
      }
    });
    afterNextRender(() => {
      const root = this.host.closest(".chat");
      if (root) {
        const action = (event: Event) => this.handleAction(event);
        destroyRef.onDestroy(listen(root, "openclaw-comment-action", action));
      }
    });
    destroyRef.onDestroy(() => this.retireEditor());
  }

  private retireEditor(): void {
    this.editorOwner?.abort();
    this.editorOwner = undefined;
    this.editingId = undefined;
    if (this.focusFrame !== undefined) {
      cancelAnimationFrame(this.focusFrame);
      this.focusFrame = undefined;
    }
  }

  private canChange(signal: AbortSignal | undefined): boolean {
    return untracked(() => {
      const props = this.props();
      return (
        this.host.isConnected &&
        this.presented() &&
        !this.disabled() &&
        !signal?.aborted &&
        props.readSignal === signal &&
        Boolean(props.onAttachmentsChange)
      );
    });
  }

  private changeAttachments(current: ChatAttachment[], next: ChatAttachment[]): boolean {
    if (this.props().onAttachmentsChange?.(next) === false) {
      releaseDisplacedChatAttachmentPayloads(next, [current]);
      return false;
    }
    releaseDisplacedChatAttachmentPayloads(current, [next]);
    return true;
  }

  private comments(): CommentAttachment[] {
    return currentChatComments(currentAttachments(this.props()), this.sessionKey());
  }

  private focusComposer(): void {
    this.onFocusComposer()?.();
  }

  private handleAction(event: Event): void {
    if (!(event instanceof CustomEvent) || !this.canChange(this.props().readSignal)) {
      return;
    }
    const detail: ChatCommentAction | undefined = event.detail;
    if (detail?.action === "delete-all") {
      event.stopPropagation();
      this.clearComments();
      return;
    }
    const attachment = this.comments().find((item) => item.id === detail?.id);
    if (!attachment) {
      return;
    }
    event.stopPropagation();
    if (detail?.action === "delete") {
      this.deleteComment(attachment.id, detail.focusDelete);
    } else if (detail?.action === "edit" && event.target instanceof HTMLElement) {
      void this.editComment(attachment, detail.anchor ?? event.target);
    }
  }

  private clearComments(): void {
    this.retireEditor();
    const removed = new Set(this.comments().map((item) => item.id));
    if (removed.size === 0) {
      return;
    }
    const current = currentAttachments(this.props());
    this.changeAttachments(
      current,
      current.filter((item) => !removed.has(item.id)),
    );
    this.focusComposer();
  }

  private deleteComment(id: string, focusDelete?: (id: string) => void): void {
    this.retireEditor();
    const { readSignal } = this.props();
    const sessionKey = this.sessionKey();
    const comments = this.comments();
    const index = comments.findIndex((item) => item.id === id);
    const next = comments[index + 1] ?? comments[index - 1];
    const current = currentAttachments(this.props());
    this.changeAttachments(
      current,
      current.filter((item) => item.id !== id),
    );
    if (!focusDelete || !next) {
      this.focusComposer();
      return;
    }
    this.focusFrame = requestAnimationFrame(() => {
      this.focusFrame = undefined;
      if (this.canChange(readSignal) && this.sessionKey() === sessionKey) {
        focusDelete(next.id);
      }
    });
  }

  private async editComment(attachment: CommentAttachment, trigger: HTMLElement): Promise<void> {
    const { readSignal } = this.props();
    if (!this.canChange(readSignal)) {
      return;
    }
    this.retireEditor();
    const owner = new AbortController();
    this.editorOwner = owner;
    this.editingId = attachment.id;
    const { selectionAnnotation: annotation } = attachment;
    const sessionKey = this.sessionKey();
    const anchor = this.visiblePin()?.(attachment.id) ?? trigger;
    const restoreFocus = (target = anchor) => {
      if (target.isConnected && !target.hidden) {
        focusWithoutTooltip(target);
      } else {
        this.focusComposer();
      }
    };
    const focusReplacement = (id: string) => {
      this.focusFrame = requestAnimationFrame(() => {
        this.focusFrame = undefined;
        if (this.canChange(readSignal) && this.sessionKey() === sessionKey) {
          restoreFocus(this.visiblePin()?.(id));
        }
      });
    };
    try {
      const opened = await showChatAnnotationEditor(
        {
          paneId: this.paneId(),
          anchorRect: anchor.getBoundingClientRect(),
          anchorElement: anchor,
          ...(areUiSessionKeysEquivalent(annotation.sessionKey, sessionKey) && {
            selectionAnchor: { selection: annotation, bubbles: this.sourceBubbles()?.() },
          }),
          comment: annotation.comment,
          expanded: true,
          readSignal: owner.signal,
          onSave: (comment) => {
            const saved = this.canChange(readSignal)
              ? this.replaceComment(attachment.id, comment)
              : undefined;
            if (saved) {
              this.retireEditor();
              // The pin of the replacement exists after the next render.
              afterNextRender(() => focusReplacement(saved.id), { injector: this.injector });
            }
            return saved !== null;
          },
          onDelete: () => {
            if (this.canChange(readSignal)) {
              this.deleteComment(attachment.id);
            }
          },
          onCancel: () => {
            this.retireEditor();
            restoreFocus(trigger);
          },
        },
        () =>
          !owner.signal.aborted &&
          this.canChange(readSignal) &&
          this.sessionKey() === sessionKey &&
          anchor.isConnected,
      );
      if (!opened && this.editorOwner === owner) {
        this.retireEditor();
      }
    } catch (error) {
      if (this.editorOwner === owner && this.canChange(readSignal)) {
        this.retireEditor();
        showToast({ severity: "error", message: formatUiError(error) });
      }
    }
  }

  /** Null when the new text was refused, undefined when the comment is gone. */
  private replaceComment(id: string, comment: string): ChatAttachment | null | undefined {
    const props = this.props();
    const current = currentAttachments(props);
    const annotation = current.find((item) => item.id === id)?.selectionAnnotation;
    if (!annotation) {
      return undefined;
    }
    const others = current.filter((item) => item.id !== id);
    const replacement = createChatSelectionAttachment(
      { ...annotation, comment },
      props,
      stagedAttachmentBytes(props, others),
    );
    const next = replacement && current.map((item) => (item.id === id ? replacement : item));
    return next && this.changeAttachments(current, next) ? replacement : null;
  }
}
