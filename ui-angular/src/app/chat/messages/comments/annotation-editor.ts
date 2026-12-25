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
  inputBinding,
  signal,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { resolveChatCommentAnchor } from "@ui/pages/chat/components/chat-comment-anchor.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import {
  isChatSelectionPopupElement,
  removeChatSelectionPopup,
  type ChatAnnotationEditorOptions,
} from "../../transcript/view/selection-popup";
import {
  mountChatSelectionPopup,
  positionChatSelectionPopup,
} from "../../transcript/view/selection-toolbar";

registerEnglishCatalog(registerChatMessageMetadataEnglish);
registerEnglishCatalog(registerChatSessionEnglish);

/** The name under which `annotation-editor.css` colours the commented text. */
const COMMENT_HIGHLIGHT = "openclaw-comment";

/**
 * The small form in which a comment is written. `expanded` is for one that exists: it has Delete,
 * Cancel and Save. Open it with `showChatAnnotationEditor` of the transcript.
 *
 * Port of ui/src/pages/chat/components/chat-annotation-editor.tsx.
 */
@Component({
  selector: "app-chat-annotation-editor",
  imports: [Button, IconButton, TranslatePipe],
  templateUrl: "./annotation-editor.html",
  host: {
    class: "chat-annotation-editor",
    "[class.chat-annotation-editor--expanded]": "options().expanded",
    role: "dialog",
    "[attr.aria-label]": "label()",
    "(keydown)": "keydown($event)",
  },
  styleUrl: "./styles/annotation-editor.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAnnotationEditor {
  readonly options = input.required<ChatAnnotationEditorOptions>();

  protected readonly icons = {
    confirm: iconFor("cornerDownLeft"),
    send: iconFor("arrowUp"),
    remove: iconFor("trash"),
  };
  protected readonly recordCompositionEnd = recordCompositionEnd;
  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly saving = signal(false);
  /** In a side chat a text is sent at once; without one only the side chat opens. */
  protected readonly sending = signal(false);
  protected readonly label = computed(() => t("chat.messages.annotationEditor"));
  protected readonly actionLabel = computed(() =>
    !this.options().sideChat
      ? t("chat.messages.saveAnnotation")
      : this.sending()
        ? t("chat.runControls.sendMessage")
        : t("chat.rail.show"),
  );

  private readonly text = viewChild.required<ElementRef<HTMLTextAreaElement>>("text");
  private readonly controls = viewChildren<unknown, ElementRef<HTMLButtonElement>>("control", {
    read: ElementRef,
  });
  private readonly popup = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private closed: AbortSignal | undefined;

  /** Takes the place and the focus, once it is on the page. */
  open(dispose: () => void): void {
    const options = this.options();
    const { anchorElement, comment, readSignal, selectionAnchor } = options;
    const text = this.text().nativeElement;
    const closed = mountChatSelectionPopup(this.popup, {
      paneId: options.paneId,
      layout: () => this.resize(),
      dispose,
      onEscape: () => options.onCancel?.(),
      dismissOnScroll: () => text.value === comment,
    });
    this.closed = closed;
    if (anchorElement) {
      const moves = new MutationObserver(() => this.position());
      moves.observe(anchorElement, { attributes: true });
      listen(closed, "abort", () => moves.disconnect(), { once: true });
    }
    const source =
      selectionAnchor?.bubbles &&
      resolveChatCommentAnchor(selectionAnchor.bubbles, selectionAnchor.selection);
    if (source && typeof Highlight !== "undefined") {
      CSS.highlights.set(COMMENT_HIGHLIGHT, new Highlight(source.range));
      listen(closed, "abort", () => CSS.highlights.delete(COMMENT_HIGHLIGHT), { once: true });
    }
    if (readSignal) {
      const stop = listen(readSignal, "abort", () => removeChatSelectionPopup(), { once: true });
      listen(closed, "abort", stop, { once: true });
    }
    text.focus({ preventScroll: true });
    text.setSelectionRange(text.value.length, text.value.length);
  }

  protected typed(): void {
    if (this.options().sideChat) {
      this.sending.set(Boolean(this.text().nativeElement.value.trim()));
    }
    this.resize();
  }

  protected cancel(): void {
    removeChatSelectionPopup();
    this.options().onCancel?.();
  }

  protected remove(): void {
    const { onCancel, onDelete, readSignal } = this.options();
    removeChatSelectionPopup();
    if (!readSignal?.aborted) {
      (onDelete ?? onCancel)?.();
    }
  }

  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    const { onSave, readSignal } = this.options();
    if (readSignal?.aborted) {
      removeChatSelectionPopup();
      return;
    }
    let saved = onSave(this.text().nativeElement.value);
    if (saved instanceof Promise) {
      this.saving.set(true);
      try {
        saved = await saved;
      } finally {
        this.saving.set(false);
      }
      if (!saved || this.closed?.aborted) {
        return;
      }
    }
    if (saved !== false) {
      removeChatSelectionPopup();
    }
  }

  protected keydown(event: KeyboardEvent): void {
    const text = this.text().nativeElement;
    const { modifiedEnter, sendMessage } = KEYBOARD_SHORTCUT_COMBOS;
    if (
      event.target === text &&
      !isComposingKeyboardEvent(event) &&
      (matchesShortcutCombo(sendMessage, event) || matchesShortcutCombo(modifiedEnter, event))
    ) {
      event.preventDefault();
      void this.save();
    }
    if (event.key === "Tab") {
      this.keepFocus(event, [text, ...this.controls().map((control) => control.nativeElement)]);
    }
  }

  private keepFocus(event: KeyboardEvent, controls: readonly HTMLElement[]): void {
    const visible = controls.filter((control) => control.getClientRects().length > 0);
    const [from, to] = event.shiftKey ? [visible[0], visible.at(-1)] : [visible.at(-1), visible[0]];
    if (from && document.activeElement === from) {
      event.preventDefault();
      to?.focus();
    }
  }

  private position(): void {
    const { anchorElement, anchorRect } = this.options();
    const anchor = anchorElement?.getClientRects()[0] ?? anchorRect;
    positionChatSelectionPopup(this.popup, anchor, { growDown: true });
  }

  private resize(): void {
    const text = this.text().nativeElement;
    const { scrollTop } = text;
    text.style.height = "auto";
    text.style.height = `${text.scrollHeight}px`;
    text.scrollTop = scrollTop;
    this.position();
  }
}

/** Opens the editor. True as long as nothing else took its place meanwhile. */
export function openChatAnnotationEditor(
  options: ChatAnnotationEditorOptions,
  environmentInjector: EnvironmentInjector,
): boolean | undefined {
  if (options.readSignal?.aborted) {
    return undefined;
  }
  removeChatSelectionPopup();
  const editor = createComponent(ChatAnnotationEditor, {
    environmentInjector,
    bindings: [inputBinding("options", () => options)],
  });
  const popup: HTMLElement = editor.location.nativeElement;
  environmentInjector.get(ApplicationRef).attachView(editor.hostView);
  document.body.append(popup);
  editor.changeDetectorRef.detectChanges();
  editor.instance.open(() => editor.destroy());
  return isChatSelectionPopupElement(popup);
}
