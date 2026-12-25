import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { clearCompositionEnd, recordCompositionEnd } from "@ui/lib/ime.ts";
import {
  adjustTextareaHeight,
  disconnectTextareaOverflowObserver,
  handleTextareaOverflowInteraction,
  handleTextareaOverflowScroll,
  observeTextareaOverflow,
} from "@ui/pages/chat/components/chat-composer-dom.ts";
import { SendButton } from "../../../chat/composer/shell/actions/send-button";
import { ComposerField } from "../../../chat/composer/shell/frame/composer-field";
import { ComposerBox, ComposerFrame } from "../../../chat/composer/shell/frame/composer-frame";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { CustodianComposer, CustodianConversation } from "../surface/custodian-surface";

type TextareaEvent = Event & { currentTarget: HTMLTextAreaElement };

/** Where the operator writes. A secret goes into a password field and never into the textarea. */
@Component({
  selector: "app-custodian-composer",
  imports: [ComposerBox, ComposerField, ComposerFrame, SendButton, TranslatePipe],
  template: `
    @let shown = composer();
    <app-composer-frame>
      <app-composer-box inline [textarea]="textarea()" [canCompose]="!shown.disabled">
        <app-composer-field composerEditor [placeholder]="shown.placeholder">
          @if (shown.sensitive) {
            <input
              type="password"
              autocomplete="off"
              [value]="shown.value"
              [placeholder]="shown.placeholder"
              [attr.aria-label]="shown.placeholder"
              [disabled]="shown.disabled"
              (input)="write($event)"
              (keydown)="surface().keydown($event)"
              (compositionend)="compositionEnd($event)"
              (keyup)="compositionOver($event)"
              (blur)="compositionOver($event)"
            />
          } @else {
            <textarea
              #field
              rows="1"
              autocomplete="on"
              [value]="shown.value"
              [placeholder]="shown.placeholder"
              [attr.aria-label]="shown.placeholder"
              [disabled]="shown.disabled"
              (input)="interact($event); write($event)"
              (keydown)="interact($event); surface().keydown($event)"
              (beforeinput)="interact($event)"
              (compositionstart)="interact($event)"
              (compositionend)="compositionEnd($event)"
              (keyup)="compositionOver($event)"
              (blur)="interact($event); compositionOver($event)"
              (wheel)="interact($event)"
              (pointerdown)="interact($event)"
              (scroll)="scroll($event)"
            ></textarea>
          }
        </app-composer-field>
        <button
          appSendButton
          composerInlineActions
          [label]="'custodian.send' | t"
          [disabled]="shown.sendDisabled"
          (click)="surface().send()"
        ></button>
      </app-composer-box>
    </app-composer-frame>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianComposerView {
  readonly surface = input.required<CustodianConversation>();
  readonly composer = input.required<CustodianComposer>();

  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>("field");
  protected readonly textarea = computed(() => this.field()?.nativeElement ?? null);
  protected readonly compositionEnd = recordCompositionEnd;
  protected readonly compositionOver = clearCompositionEnd;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const textarea = this.textarea();
      if (textarea) {
        observeTextareaOverflow(textarea);
        onCleanup(() => disconnectTextareaOverflowObserver(textarea));
      }
    });
    afterRenderEffect(() => {
      const textarea = this.textarea();
      this.composer();
      if (textarea) {
        adjustTextareaHeight(textarea);
      }
    });
  }

  /** Does nothing while a secret is asked for. */
  focus(options?: FocusOptions): void {
    untracked(this.textarea)?.focus(options);
  }

  protected write(event: Event): void {
    const { target } = event;
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
      this.surface().setInput(target.value);
    }
  }

  protected interact(event: Event): void {
    handleTextareaOverflowInteraction(event as TextareaEvent);
  }

  protected scroll(event: Event): void {
    handleTextareaOverflowScroll(event as TextareaEvent);
  }
}
