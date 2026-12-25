import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  model,
  output,
  viewChild,
} from "@angular/core";
import emojiDefinitions from "markdown-it-emoji/lib/data/full.mjs";

type EmojiChoice = { readonly name: string; readonly emoji: string };

const CHOICES: readonly EmojiChoice[] = Object.entries(emojiDefinitions).map(([name, emoji]) => ({
  name,
  emoji,
}));
const MAX_RESULTS = 96;
const COLUMNS = 6;

function searchEmoji(query: string): EmojiChoice[] {
  const search = query.trim().toLowerCase().replace(/^:|:$/gu, "").replaceAll(" ", "_");
  const starting: EmojiChoice[] = [];
  const containing: EmojiChoice[] = [];
  const seen = new Set<string>();
  for (const choice of CHOICES) {
    if (seen.has(choice.emoji)) {
      continue;
    }
    if (choice.name.startsWith(search) || choice.emoji === search) {
      starting.push(choice);
    } else if (choice.name.includes(search)) {
      containing.push(choice);
    } else {
      continue;
    }
    seen.add(choice.emoji);
  }
  return [...starting, ...containing].slice(0, MAX_RESULTS);
}

/**
 * A search field over a grid of emoji, for a popover. Enter in the field takes the first emoji, and
 * the arrow keys lead from the field into the grid and back. The texts come from the caller, because
 * each place has its own:
 *
 *     <app-emoji-search-panel [(query)]="query" [defaults]="favorites" [selected]="[emoji()]"
 *       [searchLabel]="…" [gridLabel]="…" [emptyLabel]="…" (picked)="save($event)" />
 *
 * It holds the names of all emoji, so load it with `@defer` or a lazy import. Something projected
 * with `emojiLeading` stands in front of the field.
 */
@Component({
  selector: "app-emoji-search-panel",
  template: `
    <div class="row">
      <ng-content select="[emojiLeading]" />
      <input
        #field
        type="search"
        autocomplete="off"
        spellcheck="false"
        [attr.aria-label]="searchLabel()"
        [attr.placeholder]="searchLabel()"
        [value]="query()"
        (input)="typed($event, field.value)"
        (compositionend)="query.set(field.value)"
        (keydown)="useFieldKey($event)"
      />
    </div>
    <div class="grid" role="group" [attr.aria-label]="gridLabel()" (keydown)="moveInGrid($event)">
      @for (choice of results(); track choice.emoji) {
        <button
          type="button"
          [attr.aria-label]="choice.label"
          [attr.title]="choice.label"
          [attr.aria-pressed]="selected().includes(choice.emoji)"
          [attr.tabindex]="choice.emoji === tabStop() ? 0 : -1"
          (focus)="tabStop.set(choice.emoji)"
          (click)="picked.emit(choice.emoji)"
        >
          {{ choice.emoji }}
        </button>
      } @empty {
        <span class="empty" role="status">{{ emptyLabel() }}</span>
      }
    </div>
  `,
  styleUrl: "./emoji-search-panel.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmojiSearchPanel {
  readonly query = model("");
  /** Shown while nothing is searched. */
  readonly defaults = input.required<readonly string[]>();
  readonly selected = input<readonly string[]>([]);
  readonly searchLabel = input.required<string>();
  readonly gridLabel = input.required<string>();
  readonly emptyLabel = input.required<string>();
  readonly picked = output<string>();
  /** Before the panel uses the key itself. `preventDefault()` keeps it from doing that. */
  readonly fieldKeydown = output<KeyboardEvent>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>("field");

  private readonly favorites = computed(() =>
    this.defaults().map(
      (emoji) => CHOICES.find((choice) => choice.emoji === emoji) ?? { name: emoji, emoji },
    ),
  );
  protected readonly results = computed(() =>
    (this.query().trim() ? searchEmoji(this.query()) : this.favorites()).map(({ name, emoji }) => ({
      emoji,
      label: name.replaceAll("_", " "),
    })),
  );
  /** The one emoji that Tab reaches; the arrow keys go on from there. */
  protected readonly tabStop = linkedSignal(() => {
    const results = this.results();
    const selected = this.selected();
    return (results.find(({ emoji }) => selected.includes(emoji)) ?? results[0])?.emoji;
  });

  focus(): void {
    this.field().nativeElement.focus({ preventScroll: true });
  }

  protected typed(event: Event, text: string): void {
    // Text that is still being composed matches nothing.
    if (!(event instanceof InputEvent && event.isComposing)) {
      this.query.set(text);
    }
  }

  protected useFieldKey(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) {
      return;
    }
    this.fieldKeydown.emit(event);
    if (event.defaultPrevented) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      this.buttons()[0]?.focus();
      return;
    }
    const [first] = this.results();
    if (event.key === "Enter" && first) {
      event.preventDefault();
      event.stopPropagation();
      this.picked.emit(first.emoji);
    }
  }

  protected moveInGrid(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const buttons = this.buttons();
    const from = buttons.findIndex((button) => button === event.target);
    const rtl = getComputedStyle(this.host).direction === "rtl";
    const steps: Readonly<Record<string, number>> = {
      ArrowRight: rtl ? -1 : 1,
      ArrowLeft: rtl ? 1 : -1,
      ArrowDown: COLUMNS,
      ArrowUp: -COLUMNS,
      Home: -from,
      End: buttons.length - 1 - from,
    };
    const step = steps[event.key];
    if (from < 0 || step === undefined) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "ArrowUp" && from < COLUMNS) {
      this.focus();
    } else {
      buttons[from + step]?.focus();
    }
  }

  private buttons(): HTMLButtonElement[] {
    return [...this.host.querySelectorAll<HTMLButtonElement>(".grid > button")];
  }
}
