import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { CommandPaletteLoadingState } from "../frame/substitutes/command-palette-loading";
import { CommandPaletteDock } from "./command-palette-dock";
import { CommandPaletteFrame } from "./command-palette-frame";
import { CommandPaletteInput, type CommandPaletteInputRef } from "./command-palette-input";

/** Takes what is typed until the palette has loaded. ui/src/app/app-shell-command-palette-loading-view.tsx. */
@Component({
  selector: "app-command-palette-loading",
  imports: [CommandPaletteDock, CommandPaletteFrame, CommandPaletteInput, TranslatePipe],
  template: `
    @let palette = state();
    @let mode = palette.mode();
    <app-command-palette-frame (modalCancel)="dismiss.emit()">
      <div
        id="cmd-palette-panel"
        class="cmd-palette"
        role="tabpanel"
        aria-busy="true"
        [class.cmd-palette--prompt]="mode === 'compose'"
        [attr.aria-labelledby]="'cmd-palette-tab-' + mode"
        (compositionstart)="palette.handleCompositionStart()"
        (compositionend)="palette.handleCompositionEnd()"
        (keydown)="palette.handleKeydown($event)"
        (dragover)="palette.handleDragOver($event)"
        (drop)="palette.handleDrop($event)"
      >
        <app-command-palette-input
          [mode]="mode"
          [value]="palette.value()"
          [placeholder]="placeholder() | t"
          [onInputRef]="inputRef"
          [readOnly]="palette.submitRequested()"
          (valueChange)="palette.captureInput($event.value, $event.event)"
          (pasted)="palette.handlePaste($event)"
        />
      </div>
      <app-command-palette-dock
        [mode]="mode"
        [disabled]="palette.submitRequested()"
        (modeChange)="palette.setMode($event)"
      />
    </app-command-palette-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteLoading {
  readonly state = input.required<CommandPaletteLoadingState>();
  /** The person closed it, and no longer waits for the palette. */
  readonly dismiss = output();

  protected readonly placeholder = computed(() => {
    const state = this.state();
    return state.mode() === "search"
      ? "palette.searchPlaceholder"
      : state.hasAttachments()
        ? "palette.attachmentPrompt"
        : "palette.composePlaceholder";
  });
  protected readonly inputRef: CommandPaletteInputRef = (element, previous) =>
    this.state().inputRef(element, previous);
}
