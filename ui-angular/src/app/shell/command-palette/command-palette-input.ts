import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import type { CommandPaletteMode } from "@ui/components/command-palette-contract.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import { observeResize } from "../../core/adapters/observers";

export const COMMAND_PALETTE_INPUT_ID = "cmd-palette-input";

/** The palette, or what stands in for it, learns which field is on screen. */
export type CommandPaletteInputRef = (
  element: HTMLTextAreaElement | undefined,
  previous?: HTMLTextAreaElement,
) => void;

/** The text of the palette. It grows with the text, up to 3 lines for a search and 8 for a task. */
@Component({
  selector: "app-command-palette-input",
  template: `
    <div #width aria-hidden="true"></div>
    <div class="cmd-palette__input-scroll">
      <textarea
        #field
        rows="1"
        autofocus
        autocorrect="off"
        autocapitalize="off"
        writingsuggestions="false"
        class="cmd-palette__input"
        [id]="id"
        [class.cmd-palette__input--compose]="mode() === 'compose'"
        [attr.enterkeyhint]="mode() === 'search' ? 'go' : 'enter'"
        [attr.spellcheck]="mode() === 'compose'"
        [attr.placeholder]="placeholder()"
        [attr.aria-label]="placeholder()"
        [attr.aria-autocomplete]="controls() ? 'list' : null"
        [attr.aria-haspopup]="controls() ? 'listbox' : null"
        [attr.aria-controls]="controls()"
        [attr.aria-activedescendant]="activeDescendant()"
        [attr.aria-describedby]="describedBy()"
        [attr.aria-busy]="busy() || null"
        [readOnly]="readOnly()"
        (scroll)="showOverflow()"
        (paste)="pasted.emit($event)"
        (beforeinput)="beforeInput.emit($event)"
        (select)="selectionChange.emit($event)"
        (pointerup)="selectionChange.emit($event)"
        (keyup)="followCaret($event)"
        (compositionstart)="compositionStart.emit()"
        (compositionend)="compositionEnd.emit()"
        (input)="type($event)"
      ></textarea>
      @if (mode() === "compose") {
        <span class="cmd-palette__placeholder" aria-hidden="true">{{ placeholder() }}</span>
      }
    </div>
  `,
  styleUrl: "./styles/command-palette-input.css",
  host: {
    class: "cmd-palette__entry",
    "[class.cmd-palette__entry--compose]": 'mode() === "compose"',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteInput {
  readonly mode = input.required<CommandPaletteMode>();
  readonly value = input.required<string>();
  readonly placeholder = input.required<string>();
  /** Called with the field once it is there, and with the old one when it leaves. */
  readonly onInputRef = input.required<CommandPaletteInputRef>();
  readonly busy = input(false);
  readonly readOnly = input(false);
  /** The id of the list that the arrow keys move in, while the focus stays here. */
  readonly controls = input<string | null>(null);
  readonly activeDescendant = input<string | null>(null);
  readonly describedBy = input<string | null>(null);

  readonly valueChange = output<{ value: string; event: InputEvent }>();
  readonly beforeInput = output<InputEvent>();
  readonly selectionChange = output<Event>();
  readonly compositionStart = output();
  readonly compositionEnd = output();
  readonly pasted = output<ClipboardEvent>();

  protected readonly id = COMMAND_PALETTE_INPUT_ID;
  private readonly entry = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>("field");
  private readonly width = viewChild.required<ElementRef<HTMLElement>>("width");
  private readonly maxLines = computed(() => (this.mode() === "compose" ? 8 : 3));
  private measured: { value: string; placeholder: string; maxLines: number } | undefined;

  constructor() {
    afterRenderEffect({
      write: () => {
        const value = this.value();
        const field = this.field().nativeElement;
        // Writing the same text again would move the caret.
        if (field.value !== value) {
          field.value = value;
        }
      },
      mixedReadWrite: () => {
        const shown = {
          value: this.value(),
          placeholder: this.placeholder(),
          maxLines: this.maxLines(),
        };
        const { measured } = this;
        if (
          measured?.value !== shown.value ||
          measured.placeholder !== shown.placeholder ||
          measured.maxLines !== shown.maxLines
        ) {
          untracked(() => this.fit());
        }
      },
    });
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const field = this.field().nativeElement;
      const schedule = () => scheduleLayout(this, () => this.fit());
      const stopResize = observeResize([this.width().nativeElement], schedule);
      const stopFonts = observeFontLoading(document.fonts, schedule);
      const inputRef = this.onInputRef();
      inputRef(field);
      destroyRef.onDestroy(() => {
        stopResize();
        stopFonts();
        cancelLayout(this);
        inputRef(undefined, field);
      });
    });
  }

  protected type(event: Event): void {
    const field = this.field().nativeElement;
    // SAFETY: a text field reports its changes with an InputEvent.
    this.valueChange.emit({ value: field.value, event: event as InputEvent });
    this.fit(true);
  }

  protected followCaret(event: KeyboardEvent): void {
    if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") {
      this.selectionChange.emit(event);
    }
  }

  protected showOverflow(): void {
    const { scrollHeight, clientHeight, scrollTop } = this.field().nativeElement;
    const overflow = scrollHeight - clientHeight;
    this.entry.toggleAttribute("data-scroll-fade-top", overflow > 1 && scrollTop > 1);
    this.entry.toggleAttribute("data-scroll-fade-bottom", overflow > 1 && scrollTop < overflow - 1);
  }

  private fit(editing = false): void {
    const field = this.field().nativeElement;
    this.measured = {
      value: field.value,
      placeholder: this.placeholder(),
      maxLines: this.maxLines(),
    };
    const lineHeight = Number.parseFloat(getComputedStyle(field).lineHeight);
    if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
      return;
    }
    const { scrollTop, style } = field;
    const atEnd =
      editing &&
      document.activeElement === field &&
      field.selectionStart === field.selectionEnd &&
      field.selectionEnd === field.value.length;
    style.overflowY = "hidden";
    style.height = "0px";
    const height = Math.min(lineHeight * this.maxLines(), field.scrollHeight);
    style.height = `${Math.max(lineHeight, height)}px`;
    const overflowing = field.scrollHeight > field.clientHeight + 1;
    style.overflowY = overflowing ? "auto" : "hidden";
    field.scrollTop = overflowing ? (atEnd ? field.scrollHeight : scrollTop) : 0;
    this.showOverflow();
  }
}
