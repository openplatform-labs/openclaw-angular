import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  viewChildren,
} from "@angular/core";
import type { CommandPaletteMode } from "@ui/components/command-palette-contract.ts";
import { registerCommandPaletteEnglish } from "@ui/i18n/locales/en-command-palette.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { iconFor } from "../../shared/ui/icons";
import { CommandPaletteHint } from "./command-palette-hint";

registerCommandPaletteEnglish();

const TABS = [
  { mode: "search", icon: iconFor("search") },
  { mode: "compose", icon: iconFor("pencil") },
] as const;

/**
 * The bar below the palette: search or compose, and what the keys do. More hints go inside.
 * The panel of the palette is `cmd-palette-panel`, and named by the tab `cmd-palette-tab-<mode>`.
 */
@Component({
  selector: "app-command-palette-dock",
  imports: [CommandPaletteHint, IconDirective, TranslatePipe],
  template: `
    <div
      class="cmd-palette__mode-tabs"
      role="tablist"
      aria-orientation="horizontal"
      [attr.aria-label]="'palette.modeLabel' | t"
    >
      @for (tab of tabs; track tab.mode) {
        <button
          #tabButton
          type="button"
          role="tab"
          class="cmd-palette__mode"
          aria-controls="cmd-palette-panel"
          [id]="'cmd-palette-tab-' + tab.mode"
          [attr.aria-selected]="tab.mode === mode()"
          [attr.tabindex]="tab.mode === reachable() ? 0 : -1"
          [disabled]="disabled()"
          (click)="choose(tab.mode)"
          (keydown)="move($event)"
        >
          <svg [appIcon]="tab.icon"></svg>
          <span>{{ "palette.modes." + tab.mode | t }}</span>
        </button>
      }
    </div>
    <div id="cmd-palette-keys" class="cmd-palette__keys">
      <ng-content />
      <app-command-palette-hint keys="Tab" [label]="'palette.modeSwitch.' + other() | t" />
    </div>
  `,
  styleUrl: "./styles/command-palette-dock.css",
  host: { class: "cmd-palette__dock" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteDock {
  readonly mode = input.required<CommandPaletteMode>();
  readonly disabled = input(false);
  readonly modeChange = output<CommandPaletteMode>();

  protected readonly tabs = TABS;
  protected readonly other = computed(() => (this.mode() === "search" ? "compose" : "search"));
  /** The tab that the Tab key reaches. */
  protected readonly reachable = linkedSignal(this.mode);
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>("tabButton");

  protected choose(mode: CommandPaletteMode): void {
    this.reachable.set(mode);
    if (mode !== this.mode()) {
      this.modeChange.emit(mode);
    }
  }

  protected move(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    // With two tabs, both arrows lead to the other one.
    const next =
      event.key === "Home"
        ? "search"
        : event.key === "End"
          ? "compose"
          : event.key === "ArrowLeft" || event.key === "ArrowRight"
            ? this.reachable() === "search"
              ? "compose"
              : "search"
            : undefined;
    if (!next) {
      return;
    }
    event.preventDefault();
    this.choose(next);
    this.buttons()[TABS.findIndex(({ mode }) => mode === next)]?.nativeElement.focus({
      preventScroll: true,
    });
  }
}
