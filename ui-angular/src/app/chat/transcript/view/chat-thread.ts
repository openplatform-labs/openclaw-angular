import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  input,
  type OnInit,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { resolveAssistantDisplayAvatar } from "@ui/pages/chat/components/chat-welcome.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { TemplateCreatorReviewPlacement } from "../../../pages/templates/creator/views/creator-placements";
import { flag } from "../../../shared/carbon/carbon-element";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { LoadingState } from "../../../shared/ui/loading-state";
import { ChatCommentPins } from "../../messages/comments/chat-comment-pins";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import type { Transcript } from "../engine/transcript";
import type { TranscriptHeaderSupplement, TranscriptProps } from "../engine/transcript-props";
import { TranscriptRowsDirective } from "../engine/transcript-rows.directive";
import { ChatConversationLoading } from "./chat-conversation-loading";
import { ChatPositionRail } from "./chat-position-rail";
import { TranscriptHeader } from "./transcript-header";
import { TranscriptOverlays } from "./transcript-overlays";
import { createTranscriptSurface, type TemplateReferenceIntent } from "./transcript-surface";
import { createTranscriptView, type TranscriptView } from "./transcript-view";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatSessionEnglish);

/** Registers an element with its owner. The result releases it. */
export type ThreadElementRef<T extends HTMLElement = HTMLElement> = (
  element: T,
) => void | (() => void);

const templateReference = lazyComponent(() =>
  import("./transcript-template-reference").then((m) => m.TranscriptTemplateReference),
);

/**
 * The messages of one session, in a scrolling area that fills its flex column:
 *
 *     <app-chat-thread [props]="frame.transcriptProps()" [transcript]="pane.transcript"
 *       [bindViewport]="elements.transcript.bind" [mobile]="mobile()">content below them</app-chat-thread>
 *
 * The component in which `createTranscript()` runs has `provideChatTranscript()` in its providers.
 * `transcript` stays the same for as long as this component lives. An ancestor has the container
 * `chat-conversation`, as `.chat-main__conversation` does.
 *
 * Port of ui/src/pages/chat/components/chat-thread-view.tsx.
 */
@Component({
  selector: "app-chat-thread",
  imports: [
    ChatCommentPins,
    ChatConversationLoading,
    ChatImportBoundary,
    ChatPositionRail,
    LoadingState,
    PanelLoadingSkeleton,
    TemplateCreatorReviewPlacement,
    TranscriptHeader,
    TranscriptRowsDirective,
    TranslatePipe,
  ],
  templateUrl: "./chat-thread.html",
  styleUrls: ["./styles/thread.css", "./styles/rows.css"],
  // The rows, their messages and the comments are other components that share these class names.
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatThread implements OnInit, AfterViewInit {
  /**
   * What the pane shows. A plain object: give what changes while a reply is written, above all
   * `stream`, as getters over signals, so that only the row of that reply renders again.
   */
  readonly props = input.required<TranscriptProps>();
  readonly transcript = input.required<Transcript>();
  readonly bindViewport = input<ThreadElementRef<HTMLDivElement>>();
  /** Shown above the first message when there are no older messages to load. */
  readonly historySupplement = input<TranscriptHeaderSupplement>();
  /** The pane has its phone layout. */
  readonly mobile = input(false, { transform: flag });
  readonly onScrollPortRef = input<ThreadElementRef>();
  readonly onTranscriptAnnouncementRef = input<ThreadElementRef>();

  protected view!: TranscriptView;
  protected readonly templateReference = templateReference;
  protected readonly templateIntent = signal<TemplateReferenceIntent | null>(null);
  protected readonly dismissTemplate = () => this.templateIntent.set(null);

  protected readonly live = computed(() =>
    this.props().announceTranscript === false ? "off" : "polite",
  );
  /** A list of one, so that each announcement gets an element of its own. */
  protected readonly announcements = computed(() => {
    const current = this.view.announcement();
    return current ? [current] : [];
  });
  protected readonly assistant = computed(() => {
    const props = this.props();
    return { ...resolveAssistantDisplayAvatar(props), name: props.assistantName };
  });
  protected readonly comments = computed(() => {
    const { commentAttachments, paneId } = this.props();
    return commentAttachments?.some((attachment) => attachment.selectionAnnotation)
      ? { attachments: commentAttachments, state: getTranscriptState(paneId) }
      : undefined;
  });

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>("viewport");
  private readonly thread = viewChild.required<ElementRef<HTMLDivElement>>("thread");
  private readonly announcement = viewChild.required<ElementRef<HTMLElement>>("announcement");
  private connect!: (element: HTMLElement) => () => void;

  constructor() {
    inject(TranscriptOverlays);
  }

  ngOnInit(): void {
    const { injector } = this;
    const transcript = this.transcript();
    this.view = createTranscriptView({
      transcript,
      props: this.props,
      headerSupplement: this.historySupplement,
      injector,
    });
    const surface = createTranscriptSurface({
      transcript,
      view: this.view,
      props: this.props,
      onTemplateReference: (intent) => this.templateIntent.set(intent),
      injector,
    });
    this.connect = (element) => surface.connect(element);
  }

  ngAfterViewInit(): void {
    const thread = this.thread().nativeElement;
    this.register(this.onScrollPortRef(), this.viewport().nativeElement);
    this.register(this.bindViewport(), thread);
    this.register(this.connect, thread);
    this.register(this.onScrollPortRef(), thread);
    this.register(this.onTranscriptAnnouncementRef(), this.announcement().nativeElement);
  }

  private register<T extends HTMLElement>(ref: ThreadElementRef<T> | undefined, element: T): void {
    const release = ref?.(element);
    if (release) {
      this.destroyRef.onDestroy(release);
    }
  }
}
