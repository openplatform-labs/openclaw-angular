import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  type OnInit,
  viewChild,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { SessionProgressHovercardElement } from "../../../shared/session-view/hovercard/session-progress-hovercard-provider";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import type { Transcript } from "../engine/transcript";
import type { TranscriptProps } from "../engine/transcript-props";
import { presentationSignal } from "./presentation-signal";
import { createTranscriptSearch, type TranscriptSearch } from "./transcript-search";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * The open search. TranscriptSearch loads it, because it brings the markdown parser.
 *
 * Port of ui/src/pages/chat/components/chat-transcript-search-content.tsx.
 */
@Component({
  selector: "app-transcript-search-content",
  imports: [IconButton, IconDirective, TranslatePipe],
  template: `
    <div class="agent-chat__search-bar" (keydown)="search.keyDown($event)">
      <svg [appIcon]="searchIcon"></svg>
      <input
        #field
        type="text"
        [placeholder]="'chat.thread.searchPlaceholder' | t"
        [attr.aria-label]="'chat.thread.search' | t"
        [value]="search.query()"
        (input)="search.setQuery(field.value)"
      />
      <button
        appIconButton
        [size]="28"
        [icon]="closeIcon"
        [label]="'chat.thread.closeSearch' | t"
        (click)="search.close()"
      ></button>
    </div>
  `,
  styleUrl: "./styles/search-bar.css",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptSearchContent implements OnInit, AfterViewInit {
  readonly transcript = input.required<Transcript>();
  readonly props =
    input.required<Pick<TranscriptProps, "paneId" | "historyPagination" | "transcriptVisible">>();

  protected search!: TranscriptSearch;
  protected readonly searchIcon = iconFor("search");
  protected readonly closeIcon = iconFor("x");
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>("field");

  ngOnInit(): void {
    const { injector } = this;
    this.search = createTranscriptSearch({
      transcript: this.transcript(),
      props: this.props,
      presented: presentationSignal(() => this.props().transcriptVisible ?? true, { injector }),
      readSessionTitle: (sessionKey, href) =>
        this.host
          .closest<SessionProgressHovercardElement>("openclaw-session-progress-hovercard-provider")
          ?.readSessionLinkTitle?.(sessionKey, href),
      injector,
    });
  }

  ngAfterViewInit(): void {
    this.search.bindInput(this.field().nativeElement);
  }
}
