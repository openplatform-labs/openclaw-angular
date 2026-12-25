import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { normalizeChatSendShortcut } from "@ui/app/settings.ts";
import { isMobileBrowserPlatform } from "@ui/lib/browser-platform.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { detectTextDirection } from "@ui/lib/text-direction.ts";
import {
  disconnectTextareaOverflowObserver,
  handleTextareaOverflowInteraction,
  handleTextareaOverflowScroll,
  observeTextareaOverflow,
  paneDomId,
  scheduleTextareaHeightAdjustment,
} from "@ui/pages/chat/components/chat-composer-dom.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { injectComposerChips } from "./composer-chips";
import type { ComposerEditor } from "./composer-editor-state";
import type { TextInputEvent } from "./composer-text-input";

type TextareaEvent<T extends Event = Event> = T & { currentTarget: HTMLTextAreaElement };

const NOTHING: TextInputEvent = { inputType: "", data: null, isComposing: false };

/** The pictures that the menus know, also when these are registered after the text field. */
class MenuAvatarUrls extends Map<string, string> {
  constructor(private readonly editor: ComposerEditor) {
    super();
  }

  override get(profileId: string): string | undefined {
    return untracked(this.editor.menus)?.avatarUrls?.get(profileId);
  }
}

/**
 * The text field of the chat composer:
 *
 *     <openclaw-composer-editor [editor]="editor" [disabledReasonId]="reasonId" />
 *
 * It stands in an `agent-chat__input` box, which the frame of the composer supplies. Content with
 * the attribute composerPrompt goes behind the text, other content to the end.
 *
 * As in the original it is a native textarea, with the undo, the spell check, the input methods and
 * the selection of the system. As soon as the text has a person, a skill or a link to a session, an
 * editor that shows these as chips lies over the textarea, which goes on to own the text.
 */
@Component({
  // The class names and the direct child are what chat-composer-dom.ts looks for.
  selector: "openclaw-composer-editor",
  imports: [TranslatePipe],
  template: `
    <label class="sr-only" [attr.for]="inputId()" aria-hidden="true">{{
      "chat.composer.composerInput" | t
    }}</label>
    @for (scope of [editor().options.scopeKey()]; track scope) {
      <textarea
        #field
        rows="1"
        enterkeyhint="enter"
        aria-autocomplete="list"
        [id]="inputId()"
        [attr.data-composer-mentions]="mentions()"
        [attr.aria-label]="'chat.composer.composerInput' | t"
        [attr.aria-controls]="listbox()?.id"
        [attr.aria-haspopup]="listbox() ? 'listbox' : null"
        [attr.aria-activedescendant]="listbox()?.activeOptionId"
        [attr.aria-describedby]="describedBy()"
        [attr.aria-keyshortcuts]="shortcuts()"
        [attr.dir]="direction()"
        [disabled]="!editor().canCompose()"
        [readOnly]="editor().locked()"
        [placeholder]="dictating() ? '' : editor().placeholder()"
        (keydown)="keydown($event)"
        (keyup)="editor().text.keyup(field, $event)"
        (input)="textInput($event)"
        (wheel)="interact($event)"
        (pointerdown)="interact($event)"
        (pointerup)="editor().text.select(field, 'selection')"
        (scroll)="scroll($event)"
        (select)="editor().text.select(field, 'selection')"
        (focus)="editor().text.select(field, 'selection')"
      ></textarea>
    }
    <ng-content select="[composerPrompt]" />
    <span
      class="agent-chat__composer-placeholder"
      [class.agent-chat__composer-placeholder--continues]="editor().placeholderPrefix()"
      aria-hidden="true"
    >
      @if (!dictating() && !prediction()) {
        @if (editor().placeholderPrefix(); as prefix) {
          <span class="agent-chat__composer-placeholder-prefix" [textContent]="prefix"></span>
        }
        <span [textContent]="editor().placeholder()"></span>
      }
    </span>
    @if (prediction(); as text) {
      <span class="agent-chat__composer-prediction" aria-hidden="true"
        >{{ text }}
        <span class="agent-chat__composer-prediction-hint">{{
          "chat.composer.predictionHint" | t
        }}</span></span
      >
    }
    <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{
      prediction() ? ("chat.composer.predictionAvailable" | t: { text: prediction()! }) : ""
    }}</span>
    <span
      class="sr-only"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      [id]="announcementId()"
      >{{ listbox()?.activeOptionLabel }}</span
    >
    <ng-content />
  `,
  styleUrl: "./composer-editor.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "agent-chat__composer-combobox",
    "[attr.data-prediction]": "prediction() ? 'true' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerEditorView {
  readonly editor = input.required<ComposerEditor>();
  /** The element that says why nothing can be sent, while it is shown. */
  readonly disabledReasonId = input<string>();

  private readonly showChips = injectComposerChips();
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>("field");

  private readonly paneId = computed(() => this.editor().options.paneId());
  protected readonly inputId = computed(() => paneDomId(this.paneId(), "input"));
  protected readonly announcementId = computed(() =>
    paneDomId(this.paneId(), "slash-active-announcement"),
  );
  protected readonly describedBy = computed(() =>
    [this.announcementId(), this.disabledReasonId()].filter(Boolean).join(" "),
  );
  /** Tells the editor of the chips that the people in the draft are others. */
  protected readonly mentions = computed(() =>
    JSON.stringify(this.editor().options.composer.mentions()),
  );
  protected readonly listbox = computed(() => this.editor().menus()?.listbox() ?? null);
  protected readonly dictating = computed(
    () => this.editor().options.dictation?.snapshot().active === true,
  );
  protected readonly prediction = computed(() => this.editor().prediction.text());
  protected readonly direction = computed(() => detectTextDirection(this.editor().text.shown()));
  protected readonly shortcuts = computed(() => {
    if (isMobileBrowserPlatform()) {
      return null;
    }
    const { sendShortcut } = this.editor().options.props();
    return normalizeChatSendShortcut(sendShortcut) === "enter"
      ? "Enter"
      : "Control+Enter Meta+Enter";
  });

  constructor() {
    const attached = computed(() => this.field()?.nativeElement);
    afterRenderEffect((onCleanup) => {
      const textarea = attached();
      const editor = this.editor();
      if (textarea) {
        untracked(() => onCleanup(this.attach(editor, textarea)));
      }
    });
    // Restores, sends and dictations write into the textarea without an input event.
    afterRenderEffect(() => {
      const textarea = attached();
      const { text, options } = this.editor();
      options.composer.draft();
      options.composer.element.composing();
      options.dictation?.snapshot();
      if (textarea) {
        text.refresh(textarea);
      }
    });
  }

  private attach(editor: ComposerEditor, textarea: HTMLTextAreaElement): () => void {
    const { props, composer, scopeKey } = editor.options;
    const { element } = composer;
    // Its listeners come first, because it may take an event for itself.
    const releaseChips = this.showChips(textarea, composer.mentions, new MenuAvatarUrls(editor));
    const detach = element.attach(textarea);
    // Chrome also sends blur when it removes the focused field for another conversation. That text
    // must not go into the new draft.
    const scope = scopeKey();
    const isCurrent = () => untracked(scopeKey) === scope;
    // Not in the template: these come after the chips, and after the listeners of `element`, which
    // end the composition. The menus do not open during one.
    const stops = [
      listen(textarea, "beforeinput", (event) => {
        this.interact(event);
        editor.text.beforeInput(textarea, event);
      }),
      listen(textarea, "paste", (event) => editor.text.paste(event)),
      listen(textarea, "compositionstart", (event) => {
        this.interact(event);
        if (isCurrent()) {
          editor.text.compositionStart(textarea);
        }
      }),
      listen(textarea, "compositionend", () => {
        if (isCurrent()) {
          editor.text.compositionEnd(textarea);
        }
      }),
      listen(textarea, "blur", (event) => {
        this.interact(event);
        if (isCurrent()) {
          editor.text.blur(textarea);
        }
      }),
    ];
    observeTextareaOverflow(
      textarea,
      () => untracked(props).getTranscriptElement?.() ?? null,
      () => untracked(editor.contextElement),
    );
    element.write(composer.draft());
    scheduleTextareaHeightAdjustment(textarea);
    if (editor.takeFocus()) {
      element.focus();
    }
    return () => {
      disconnectTextareaOverflowObserver(textarea);
      stops.forEach((stop) => stop());
      detach();
      releaseChips();
    };
  }

  protected interact(event: Event): void {
    handleTextareaOverflowInteraction(event as TextareaEvent);
  }

  protected keydown(event: KeyboardEvent): void {
    this.interact(event);
    this.editor().keys.handle(event);
  }

  protected textInput(event: Event): void {
    this.interact(event);
    const { currentTarget } = event as TextareaEvent;
    this.editor().text.input(currentTarget, event instanceof InputEvent ? event : NOTHING);
  }

  protected scroll(event: Event): void {
    handleTextareaOverflowScroll(event as TextareaEvent);
  }
}
