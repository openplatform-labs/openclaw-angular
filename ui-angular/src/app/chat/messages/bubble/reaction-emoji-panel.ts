import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  input,
  type OnInit,
  type Signal,
  signal,
  viewChild,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { isReactionEmoji } from "@openclaw/gateway-protocol/reaction-emoji";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { EmojiSearchPanel } from "../../../shared/select/emoji-search-panel";
import { ReactionBackButton } from "./reaction-back-button";
import { REACTION_SEARCH_DEFAULTS } from "./reaction-emoji";

registerEnglishCatalog(registerChatSessionEnglish);

/** All emoji with a search field. It holds their names, so load it on request. */
@Component({
  selector: "app-reaction-emoji-panel",
  imports: [EmojiSearchPanel, ReactionBackButton, TranslatePipe],
  template: `
    <app-emoji-search-panel
      [query]="query()"
      [defaults]="defaults"
      [selected]="selected()"
      [searchLabel]="'chat.reactions.search' | t"
      [gridLabel]="'chat.reactions.emoji' | t"
      [emptyLabel]="'chat.reactions.noMatches' | t"
      (queryChange)="search($event)"
      (picked)="pick()($event)"
      (fieldKeydown)="useFieldKey($event)"
    >
      <button emojiLeading appReactionBackButton (click)="back()()"></button>
    </app-emoji-search-panel>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReactionEmojiPanel implements OnInit {
  readonly selected = input.required<readonly string[]>();
  readonly pick = input.required<(emoji: string) => void>();
  readonly back = input.required<() => void>();
  /** Receives a function that moves the focus into the search field. */
  readonly focusRef = input<(focus: () => void) => void>();

  protected readonly defaults = REACTION_SEARCH_DEFAULTS;
  readonly #query = signal("");
  protected readonly query: Signal<string> = this.#query.asReadonly();
  private readonly panel = viewChild.required(EmojiSearchPanel);

  constructor() {
    afterNextRender(() => this.panel().focus());
  }

  ngOnInit(): void {
    this.focusRef()?.(() => this.panel().focus());
  }

  /** An emoji that was typed or pasted is a choice, not a search. */
  protected search(text: string): void {
    this.#query.set(text);
    const candidate = text.trim();
    if (isReactionEmoji(candidate)) {
      this.pick()(candidate);
    }
  }

  protected useFieldKey(event: KeyboardEvent): void {
    if (
      event.key === "Backspace" &&
      event.target instanceof HTMLInputElement &&
      !event.target.value
    ) {
      event.preventDefault();
      this.back()();
    }
  }
}
