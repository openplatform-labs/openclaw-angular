import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from "@angular/core";
import {
  normalizeSessionColorValue,
  normalizeSessionIconValue,
  SESSION_COLOR_IDS,
  SESSION_ICON_GLYPH_IDS,
  SESSION_ICON_SVG_DATA_URL_PREFIX,
} from "@openclaw/gateway-protocol/session-agent-status";
import { iconData } from "@ui/components/icon-data.ts";
import {
  SESSION_ICON_EMOJI_CHOICES,
  sessionEmojiPickerShortcut,
} from "@ui/components/session-icon-choices.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsButton } from "../carbon/elements/button";
import { CdsTextarea } from "../carbon/elements/textarea";
import { IconDirective } from "../carbon/icon.directive";
import { IconButton } from "../ui/icon-button";
import { ShortcutText } from "../ui/kbd";
import { AppearanceGlyph } from "./appearance-glyph";

registerEnglishCatalog(registerSessionMenuEnglish);

export interface AppearanceChange {
  readonly icon: string | null;
  readonly color: string | null;
  /** What was chosen. "reset" is the button that clears both. */
  readonly changed: "icon" | "color" | "reset";
}

interface Choice {
  /** Unique in both grids; "no icon" is in each of them. */
  readonly slot: string;
  readonly icon: string | null;
}

const CUSTOM = "custom";
const toChoice = (icon: string): Choice => ({ slot: icon, icon });

/**
 * Chooses the color and the icon of a session, board or card. It keeps no value of its own: the
 * parent stores what `appearanceChange` says and hands it back. In a form it submits nothing.
 */
@Component({
  selector: "openclaw-appearance-picker",
  imports: [
    AppearanceGlyph,
    CdsButton,
    CdsTextarea,
    IconButton,
    IconDirective,
    ShortcutText,
    TranslatePipe,
  ],
  templateUrl: "./appearance-picker.html",
  styleUrl: "./appearance-picker.css",
  host: { class: "session-menu__appearance", "[attr.data-layout]": "layout()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppearancePicker {
  readonly icon = input<string | null>(null);
  readonly color = input<string | null>(null);
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Disables only the icons. A text is the reason and becomes the tooltip. */
  readonly iconDisabled = input<boolean | string>(false);
  /** Disables only the colors. A text is the reason and becomes the tooltip. */
  readonly colorDisabled = input<boolean | string>(false);
  /** Offers "no color", "no icon" and the reset. */
  readonly clearable = input(true, { transform: booleanAttribute });
  /** Accepts the source of an SVG as a custom icon as well. */
  readonly allowSvg = input(false, { transform: booleanAttribute });
  /** "menu" fits a menu; "page" fills a phone screen and shows the custom icon below the grids. */
  readonly layout = input<"menu" | "page">("menu");
  readonly appearanceChange = output<AppearanceChange>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly customCell = viewChild.required<ElementRef<HTMLElement>>("customCell");
  private readonly customInput = viewChild.required(CdsTextarea);

  protected readonly icons = iconData;
  protected readonly customSlot = CUSTOM;
  protected readonly custom = signal(false);
  protected readonly customValue = signal("");
  protected readonly shortcut = sessionEmojiPickerShortcut();

  protected readonly iconsOff = computed(() => this.disabled() || this.iconDisabled() !== false);
  protected readonly colorsOff = computed(() => this.disabled() || this.colorDisabled() !== false);
  protected readonly iconReason = computed(() => reason(this.iconDisabled()));
  protected readonly colorReason = computed(() => reason(this.colorDisabled()));

  protected readonly colors = computed(() => {
    const current = this.color();
    const known = normalizeSessionColorValue(current ?? "");
    return (this.clearable() ? [null, ...SESSION_COLOR_IDS] : SESSION_COLOR_IDS).map((id) => ({
      id,
      label: id ? `sessionsView.colors.${id}` : "sessionsView.noColor",
      // Another color than these is selected nowhere.
      selected: id === null ? !current : id === known,
    }));
  });
  protected readonly sections = computed(() => {
    const none = (slot: string): Choice[] => (this.clearable() ? [{ slot, icon: null }] : []);
    return [
      {
        heading: "sessionsView.iconEmojiSection",
        drawn: false,
        choices: [...none("none"), ...SESSION_ICON_EMOJI_CHOICES.map(toChoice)],
      },
      {
        heading: "sessionsView.iconGlyphSection",
        drawn: true,
        choices: [...none("glyph:none"), ...SESSION_ICON_GLYPH_IDS.map(toChoice)],
      },
    ];
  });
  /** The one choice of both grids that Tab reaches; the arrow keys go on from there. */
  protected readonly tabStop = linkedSignal(() => {
    const choices = this.sections().flatMap((section) => section.choices);
    const selected = choices.find(({ icon }) => icon === this.icon());
    return selected?.slot ?? (this.icon() ? CUSTOM : SESSION_ICON_EMOJI_CHOICES[0]);
  });

  protected readonly texts = computed(() => {
    const kind = this.allowSvg() ? "customIcon" : "customEmoji";
    return {
      cell: `sessionsView.${kind}Cell`,
      title: `sessionsView.${kind}Title`,
      hint: `sessionsView.${kind}Hint`,
      plainHint: `sessionsView.${kind}HintNoShortcut`,
    };
  });
  protected readonly accepted = computed(() => {
    const icon = normalizeSessionIconValue(this.customValue());
    return icon && (this.allowSvg() || !icon.startsWith(SESSION_ICON_SVG_DATA_URL_PREFIX))
      ? icon
      : undefined;
  });

  /** Moves the focus to the first choice, for a menu page that just opened. */
  focusFirst(): void {
    this.afterRender(() =>
      this.host.querySelector<HTMLElement>("[data-choice]:not(:disabled)")?.focus(),
    );
  }

  protected select(changed: "icon" | "color", value: string | null): void {
    this.appearanceChange.emit({
      icon: this.icon(),
      color: this.color(),
      [changed]: value,
      changed,
    });
  }

  protected reset(): void {
    this.appearanceChange.emit({ icon: null, color: null, changed: "reset" });
  }

  protected showCustom(): void {
    this.customValue.set("");
    this.custom.set(true);
    this.afterRender(() => this.customInput().element.focus());
  }

  protected showGrid(): void {
    this.customValue.set("");
    this.custom.set(false);
    this.tabStop.set(CUSTOM);
    this.afterRender(() => this.customCell().nativeElement.focus());
  }

  protected apply(): void {
    const icon = this.accepted();
    if (!icon || this.iconsOff()) {
      return;
    }
    this.select("icon", icon);
    if (this.layout() === "menu") {
      this.showGrid();
    }
  }

  protected applyWithEnter(event: KeyboardEvent): void {
    // Enter also ends the input of a character that is being composed.
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.apply();
  }

  protected moveInGrid(event: KeyboardEvent): void {
    const target = event.target;
    const offset = ["ArrowLeft", "ArrowUp"].includes(event.key)
      ? -1
      : ["ArrowRight", "ArrowDown"].includes(event.key)
        ? 1
        : undefined;
    if (offset === undefined || !(target instanceof HTMLButtonElement)) {
      return;
    }
    const buttons = [
      ...this.host.querySelectorAll<HTMLButtonElement>("[data-slot]:not(:disabled)"),
    ].filter((button) => button.checkVisibility());
    const index = buttons.indexOf(target);
    if (index < 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const next =
      event.key === "ArrowUp" || event.key === "ArrowDown"
        ? nearestInRow(buttons, target, offset)
        : buttons.at((index + offset) % buttons.length);
    if (next) {
      this.tabStop.set(next.dataset["slot"] ?? "");
      next.focus();
    }
  }

  private afterRender(callback: () => void): void {
    afterNextRender({ write: callback }, { injector: this.injector });
  }
}

function reason(disabled: boolean | string): string | undefined {
  return typeof disabled === "string" ? disabled : undefined;
}

/** The button closest to `from` in the next or previous row. Rows go on across both grids. */
function nearestInRow(
  buttons: readonly HTMLButtonElement[],
  from: HTMLButtonElement,
  offset: 1 | -1,
): HTMLButtonElement | undefined {
  const center = (button: HTMLButtonElement) => {
    const { left, width } = button.getBoundingClientRect();
    return left + width / 2;
  };
  const rows: { top: number; buttons: HTMLButtonElement[] }[] = [];
  for (const button of buttons) {
    const { top } = button.getBoundingClientRect();
    const row = rows.find((candidate) => Math.abs(candidate.top - top) < 1);
    if (row) {
      row.buttons.push(button);
    } else {
      rows.push({ top, buttons: [button] });
    }
  }
  rows.sort((a, b) => a.top - b.top);
  const current = rows.findIndex((row) => row.buttons.includes(from));
  const next = rows.at((current + offset) % rows.length)?.buttons;
  const x = center(from);
  return next?.reduce((nearest, button) =>
    Math.abs(center(button) - x) < Math.abs(center(nearest) - x) ? button : nearest,
  );
}
