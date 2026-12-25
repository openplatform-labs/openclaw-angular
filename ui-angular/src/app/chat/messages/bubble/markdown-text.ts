import {
  ApplicationRef,
  computed,
  createComponent,
  DestroyRef,
  Directive,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  type OnInit,
  signal,
  type Type,
  untracked,
} from "@angular/core";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import type { MarkdownDomMedia, MarkdownMediaRoot } from "@ui/lib/markdown-dom-reconciler.ts";
import { openInlineChatImage } from "@ui/pages/chat/components/chat-image-lightbox.ts";
import type { PositionedMedia } from "@ui/pages/chat/components/chat-message-media-markdown.ts";
import { registerChatSearchTextBlock } from "@ui/pages/chat/components/chat-search-highlight.ts";
import type { LinkFaviconFetcher } from "@ui/pages/chat/link-favicon-cache.ts";
import { hydrateLinkFavicons, releaseLinkFavicons } from "@ui/pages/chat/link-favicon-loader.ts";
import {
  createMarkdownRef,
  type MarkdownContentValue,
} from "../../../shared/content/markdown-dom-ref";
import { ChatRowDisplayDirective } from "../../media/attachments/row-display";
import { injectPresented } from "../../tools/cards/presented";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";

/** Pictures, files and cards that stand between the paragraphs of a reply. */
export type MarkdownMedia = {
  /** The text holds `<prefix><index>END` where an item stands. */
  prefix: string;
  /** The text without these markers. */
  text: string;
  items: readonly PositionedMedia[];
  /** Has the input `item`, and `context` for everything else that it needs. */
  view: Type<unknown>;
  context: unknown;
};

/**
 * Sanitized Markdown inside an element of the transcript:
 *
 *     <div class="chat-text" [appMarkdownText]="content()" [media]="media()"></div>
 *
 * It owns the children of the element. Nodes that did not change stay while text streams in, and
 * with them the selection. Links get their icon, the search of the chat finds the text, and a
 * click on a picture opens it.
 */
@Directive({
  selector: "[appMarkdownText]",
  host: {
    "(click)": "openImage($event)",
    "(keydown.enter)": "openImage($event)",
    "(keydown.space)": "openImage($event)",
  },
})
export class MarkdownText implements OnInit {
  readonly content = input.required<MarkdownContentValue>({ alias: "appMarkdownText" });
  readonly media = input<MarkdownMedia>();
  readonly incremental = input<boolean>();
  readonly fetchLinkFavicon = input<LinkFaviconFetcher>();
  readonly openImageAt = input<(item: ImageLightboxItem, index: number) => void>();

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly application = inject(ApplicationRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly rowPresented = injectPresented();
  private readonly row = inject(TranscriptRowContext, { optional: true });
  private readonly display = inject(ChatRowDisplayDirective, { optional: true });
  private readonly roots = new Map<
    HTMLElement,
    MarkdownMediaRoot & { update(media: MarkdownMedia, index: number): void }
  >();

  private readonly renderer = computed((): MarkdownDomMedia | undefined => {
    const media = this.media();
    return (
      media && {
        prefix: media.prefix,
        render: (index, container) => this.renderMedia(media, index, container),
      }
    );
  });

  ngOnInit(): void {
    const markdown = createMarkdownRef(
      () => {
        const fetchLinkFavicon = this.fetchLinkFavicon();
        return {
          content: this.content(),
          media: this.renderer(),
          incremental: this.incremental(),
          connected: this.rowPresented(),
          onUpdate: () => hydrateLinkFavicons(this.element, fetchLinkFavicon),
        };
      },
      () => this.display?.appChatRowDisplay(),
      { injector: this.injector },
    );
    markdown(this.element);
    const stopSearch = registerChatSearchTextBlock(this.element);
    this.destroyRef.onDestroy(() => {
      stopSearch();
      releaseLinkFavicons(this.element);
    });
  }

  protected openImage(event: Event): void {
    const open = this.openImageAt();
    if (open) {
      openInlineChatImage(
        event,
        (item, index) => {
          if (index !== undefined) {
            open(item, index);
          }
        },
        this.element,
      );
    }
  }

  private renderMedia(
    media: MarkdownMedia,
    index: number,
    container: HTMLElement,
  ): MarkdownMediaRoot | undefined {
    const item = media.items[index];
    if (!item) {
      return undefined;
    }
    const existing = this.roots.get(container);
    if (existing) {
      existing.update(media, index);
      return existing;
    }
    return untracked(() => {
      const connected = signal(this.rowPresented());
      const presented = computed(() => connected() && this.rowPresented());
      const { row } = this;
      const view = createComponent(media.view, {
        environmentInjector: this.environmentInjector,
        elementInjector: Injector.create({
          parent: this.injector,
          providers: row
            ? [
                {
                  provide: TranscriptRowContext,
                  useValue: {
                    key: row.key,
                    presented,
                    messageElementRef: (key: string) => row.messageElementRef(key),
                    onDisconnect: (release: () => void) => row.onDisconnect(release),
                  } satisfies TranscriptRowContext,
                },
              ]
            : [],
        }),
      });
      const update = (next: MarkdownMedia, position: number) => {
        view.setInput("item", next.items[position]);
        view.setInput("context", next.context);
      };
      update(media, index);
      container.append(view.location.nativeElement);
      this.application.attachView(view.hostView);
      const root = {
        update,
        setConnected: (value: boolean) => connected.set(value),
        dispose: () => {
          this.roots.delete(container);
          view.destroy();
          container.replaceChildren();
        },
      };
      this.roots.set(container, root);
      return root;
    });
  }
}
