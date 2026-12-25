import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { terminalFontFamily } from "@ui/app/terminal-font.ts";
import { terminalTheme } from "@ui/components/terminal/terminal-theme.ts";
import {
  TERMINAL_RENDERER,
  type TerminalController,
  type TerminalEmulator,
} from "../../app/docks/terminal/renderer";
import { galleryTheme } from "../gallery-theme";
import { GalleryState } from "../gallery-state";

const COLORS = [30, 31, 32, 33, 34, 35, 36, 37]
  .map(
    (color) =>
      `\x1b[${color}mcolor ${color}\x1b[0m \x1b[${color + 60}mbright\x1b[0m \x1b[7;${color}m inverse \x1b[0m`,
  )
  .join("\r\n");

const TEXT = [
  "\x1b[1mbold\x1b[0m \x1b[3mitalic\x1b[0m \x1b[4munderline\x1b[0m \x1b[9mstrike\x1b[0m \x1b[2mfaint\x1b[0m",
  "\uf007 \uf07b \ue0a0 \uf013 \uf120 \uf17c \uf121 \u{f0344} \ue0b0 \ue0b2",
  "café naïve λ → 日本語 한글 ┌─┬─┐ │ ▒█",
  "https://docs.openclaw.ai",
  "$ ",
].join("\r\n");

const LINES = Array.from({ length: 60 }, (_, index) => `Retained line ${index + 1}`).join("\r\n");

/** The real emulator, with the options that a tab of the panel gives it. */
@Component({
  selector: "gallery-terminal",
  template: `<div #host class="host"></div>`,
  styles: `
    :host {
      position: relative;
      display: block;
      height: 150px;
      background: var(--bg);
      border: 1px solid var(--border);
    }

    .host {
      position: absolute;
      inset: 0;
      padding: 6px 8px;
      caret-color: transparent;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GalleryTerminal {
  readonly output = input.required<string>();
  readonly readOnly = input(false);
  readonly prepare = input<(terminal: TerminalEmulator) => void>();
  private readonly host = viewChild.required<ElementRef<HTMLElement>>("host");

  constructor() {
    const renderer = inject(TERMINAL_RENDERER);
    const closed = new AbortController();
    let controller: TerminalController | undefined;
    inject(DestroyRef).onDestroy(() => {
      closed.abort();
      controller?.dispose();
    });
    const start = effect(() => {
      const [output, prepare] = [this.output(), this.prepare()];
      const parent = this.host().nativeElement;
      const readOnly = this.readOnly();
      start.destroy();
      void renderer
        .createTerminal(
          {
            parent,
            readOnly,
            signal: closed.signal,
            terminalOptions: {
              fontSize: 11,
              fontFamily: terminalFontFamily(),
              cursorBlink: false,
              theme: terminalTheme(galleryTheme.resolvedMode),
              scrollback: 5000,
            },
          },
          () => false,
        )
        .then((created) => {
          controller = created;
          if (closed.signal.aborted) return;
          created.write(new TextEncoder().encode(output));
          prepare?.(created.terminal);
        });
    });
  }
}

@Component({
  selector: "gallery-terminal-real",
  imports: [GalleryState, GalleryTerminal],
  template: `
    <gallery-state label="Colours"><gallery-terminal [output]="colors" /></gallery-state>
    <gallery-state label="Text styles, Nerd Font symbols, wide characters">
      <gallery-terminal [output]="text" />
    </gallery-state>
    <gallery-state label="Selection">
      <gallery-terminal [output]="text" [prepare]="select" />
    </gallery-state>
    <gallery-state label="Ended, scrolled back">
      <gallery-terminal [output]="lines" [readOnly]="true" [prepare]="scroll" />
    </gallery-state>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TerminalRealSection {
  protected readonly colors = COLORS;
  protected readonly text = TEXT;
  protected readonly lines = LINES;
  protected readonly select = (terminal: TerminalEmulator) => terminal.select(0, 2, 16);
  protected readonly scroll = (terminal: TerminalEmulator) => terminal.scrollLines(-20);
}
