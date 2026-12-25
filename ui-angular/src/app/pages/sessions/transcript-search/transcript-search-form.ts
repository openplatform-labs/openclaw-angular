import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from "@angular/core";
import { TRANSCRIPT_SEARCH_QUERY_MAX_LENGTH } from "@ui/pages/sessions/transcript-search.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { SearchField } from "../../../shared/ui/search-field";
import { SessionsPageStore } from "../state";

const composing = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;

/**
 * Searches what was said in the sessions of the list. The button opens the field below the toolbar,
 * and then starts the search.
 */
@Component({
  selector: "app-transcript-search-form",
  imports: [IconButton, SearchField, TranslatePipe],
  template: `
    <form
      role="search"
      [attr.aria-label]="'sessionsView.transcriptSearchTitle' | t"
      (submit)="$event.preventDefault()"
    >
      @if (expanded()) {
        <app-search-field
          id="sessions-transcript-search-input"
          size="sm"
          [label]="'sessionsView.transcriptSearchInputLabel' | t"
          [placeholder]="'sessionsView.transcriptSearchPlaceholder' | t"
          [query]="store.transcriptSearchQuery()"
          (queryChange)="store.setTranscriptSearchQuery($event)"
        />
        @if (tooLong()) {
          <span class="length" role="status">{{ length() }} / {{ maxLength }}</span>
        }
      }
      <button
        #trigger
        appIconButton
        class="sessions-transcript-search__trigger"
        aria-controls="sessions-transcript-search-input"
        [icon]="icon"
        [label]="
          store.connected()
            ? ('sessionsView.transcriptSearchTitle' | t)
            : ('sessionsView.transcriptSearchUnavailable' | t)
        "
        [disabled]="!store.connected()"
        [busy]="expanded() && pending()"
        [attr.aria-expanded]="expanded()"
        (click)="expanded() ? submit() : expand()"
      ></button>
    </form>
  `,
  styles: `
    :host,
    form {
      display: contents;
    }

    /* The last line of the toolbar, whatever it holds. */
    app-search-field {
      order: 10;
      flex: 1 0 100%;
    }

    .length {
      order: 11;
      color: var(--danger);
      font-size: var(--control-ui-text-sm);
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 640px) {
      button {
        --icon-button-size: 36px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptSearchForm {
  protected readonly store = inject(SessionsPageStore);
  private readonly injector = inject(Injector);
  private readonly field = viewChild(SearchField);
  private readonly trigger = viewChild.required<string, ElementRef<HTMLButtonElement>>("trigger", {
    read: ElementRef,
  });

  protected readonly icon = iconFor("textSearch");
  protected readonly maxLength = TRANSCRIPT_SEARCH_QUERY_MAX_LENGTH;
  protected readonly expanded = signal(false);
  protected readonly length = computed(() => this.store.transcriptSearchQuery().trim().length);
  protected readonly tooLong = computed(() => this.length() > TRANSCRIPT_SEARCH_QUERY_MAX_LENGTH);
  protected readonly pending = computed(() => this.store.transcriptSearch().status === "pending");

  constructor() {
    // Before the field, which would take Escape to clear the text.
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.addEventListener(
      "keydown",
      (event) => this.keydown(event),
      { capture: true },
    );
  }

  protected expand(): void {
    this.expanded.set(true);
    afterNextRender(() => this.field()?.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  protected submit(): void {
    if (this.store.connected() && this.length() > 0 && !this.tooLong() && !this.pending()) {
      void this.store.runTranscriptSearch();
    } else {
      this.field()?.focus({ preventScroll: true });
    }
  }

  private keydown(event: KeyboardEvent): void {
    const inField =
      event.target instanceof Element &&
      event.target.closest("#sessions-transcript-search-input") !== null;
    if (
      !inField ||
      event.defaultPrevented ||
      composing(event) ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.expanded.set(false);
      this.trigger().nativeElement.focus({ preventScroll: true });
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      this.submit();
    }
  }
}
