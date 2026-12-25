import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  type OnInit,
  runInInjectionContext,
  signal,
  type Signal,
  untracked,
  viewChild,
} from "@angular/core";
import type { SessionChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import {
  attachChatPaneElement,
  type ChatPane,
  createChatPane,
  type PaneStateOptions,
  prepareChatPane,
} from "../../../../../pages/chat/pane";
import { ChatSnapshotCache } from "../../../../../pages/chat/platform";
import {
  type ChatPagePane,
  createChatPageState,
  createChatPaneSession,
  createChatRouteResolver,
  createChatRouteView,
} from "../../../../../pages/chat/route-page";
import {
  chatOutboxRecoveryIdentity,
  PaneOutboxRecovery,
} from "../../../../../pages/chat/send-engine";
import { type ChatView, createChatView } from "../../../../../pages/chat/view";
import { testAsyncQuestions } from "../../../../../pages/chat/view/testing/async-questions";
import { APPLICATION_CONTEXT } from "../../../../../core/runtime/application-context.token";
import { ROUTE_PAGE } from "../../../../../shell/outlet/route-page";
import {
  CHAT_PANE_TAG,
  type ChatPaneInputs,
  type ChatPaneInputSignals,
} from "../../../../contracts/chat-pane";
import { ChatConversationHistoryError } from "../../chat-conversation-history-error";
import { ChatScrollToLatest } from "../../chat-scroll-to-latest";
import { ChatThread } from "../../chat-thread";
import { TranscriptSearch } from "../../chat-transcript-search";
import { provideChatTranscript } from "../../provide-chat-transcript";

/*
 * Test support only: the chat page with the real pane and its transcript, and a plain text field in
 * the place of the composer. See transcript.mjs.
 */

function inputSignals(inputs: Signal<ChatPaneInputs>): ChatPaneInputSignals {
  const signals = new Map<PropertyKey, Signal<unknown>>();
  // SAFETY: each member is the signal of the input with that name.
  return new Proxy({} as ChatPaneInputSignals, {
    get(_target, name) {
      let value = signals.get(name);
      if (!value) {
        value = computed(() => inputs()[name as keyof ChatPaneInputs]);
        signals.set(name, value);
      }
      return value;
    },
  });
}

@Component({
  selector: CHAT_PANE_TAG,
  imports: [
    ChatConversationHistoryError,
    ChatScrollToLatest,
    ChatThread,
    PaneOutboxRecovery,
    TranscriptSearch,
  ],
  template: `
    @if (shown(); as shown) {
      @let view = shown.view;
      @let pane = shown.pane;
      @let notice = view.history.notice();
      <section
        class="chat"
        [class.chat--bubbles]="view.bubbles()"
        (keydown)="view.interactions.onKeydown($event)"
      >
        <app-transcript-search
          [transcript]="pane.transcript"
          [props]="view.frame.transcriptProps()"
        />
        <div
          #frame
          class="chat-main__conversation"
          [style]="view.widths()"
          (focusout)="view.history.releaseFrame($event)"
        >
          @if (notice?.placement === "page") {
            <div class="chat-history-error" role="alert">
              <app-chat-conversation-history-error
                [message]="notice!.message"
                [bindRetry]="view.elements.retry.bind"
                (retry)="view.history.retry($event)"
              />
            </div>
          } @else {
            <app-chat-thread
              [props]="view.frame.transcriptProps()"
              [transcript]="pane.transcript"
              [bindViewport]="view.elements.transcript.bind"
              [mobile]="mobile()"
              (click)="view.interactions.onClick($event)"
            />
          }
        </div>
        <app-chat-scroll-to-latest
          [visible]="view.interactions.scrollToLatest().visible"
          [bindButton]="view.elements.scrollToLatest.bind"
          (wheel)="view.interactions.onWheel($event)"
          (pressed)="view.interactions.onScrollToLatest($event)"
        />
        <footer class="composer" (wheel)="view.interactions.onWheel($event)">
          <openclaw-chat-outbox-recovery [state]="pane.core.host" [identity]="identity(pane)" />
          <textarea #composer aria-label="Message" rows="2"></textarea>
        </footer>
      </section>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }

    .chat {
      position: relative;
      display: flex;
      flex: 1 1 0;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
    }

    .chat-main__conversation {
      container: chat-conversation / size;
      display: flex;
      flex: 1 1 0;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
    }

    .composer {
      padding: 8px 18px;
      border-block-start: 1px solid var(--border);
    }

    textarea {
      box-sizing: border-box;
      width: 100%;
      resize: none;
    }
  `,
  providers: [provideChatTranscript()],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptBrowserPane implements OnInit {
  readonly inputs = input.required<ChatPaneInputs>();
  protected readonly shown = signal<{ pane: ChatPane; view: ChatView } | undefined>(undefined);
  protected readonly mobile = computed(() => this.inputs().viewport?.mergedChrome ?? false);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>("composer");
  private readonly frame = viewChild<ElementRef<HTMLElement>>("frame");

  protected identity({ core }: ChatPane): string {
    return chatOutboxRecoveryIdentity(core.host);
  }

  ngOnInit(): void {
    const ready = prepareChatPane(this.context, untracked(this.inputs).sessionKey);
    const create = (inlineCommands?: PaneStateOptions["inlineCommands"]) => {
      if (!this.destroyRef.destroyed) {
        runInInjectionContext(this.injector, () => this.create(inlineCommands));
      }
    };
    if (ready) {
      void ready.then(create);
    } else {
      create();
    }
  }

  private create(inlineCommands: PaneStateOptions["inlineCommands"]): void {
    const inputs = inputSignals(this.inputs);
    const { active, presented, visuallyPresented } = untracked(this.inputs);
    const pane = untracked(() =>
      createChatPane({
        element: this.element,
        inputs,
        active,
        presented,
        visuallyPresented,
        inlineCommands,
      }),
    );
    attachChatPaneElement(this.element, pane, inputs);
    const follow = (
      key: "active" | "presented" | "visuallyPresented",
      set: (on: boolean) => void,
    ) => {
      const value = linkedSignal(() => this.inputs()[key]);
      effect(() => {
        const next = value();
        untracked(() => set(next));
      });
    };
    follow("active", pane.setActive);
    follow("presented", pane.setPresented);
    follow("visuallyPresented", pane.setVisuallyPresented);
    effect((onCleanup) => {
      const composer = this.composer()?.nativeElement;
      if (composer) {
        onCleanup(untracked(() => pane.core.composer.element.attach(composer)));
      }
    });
    const view = createChatView({
      props: pane.chatProps,
      asyncQuestions: testAsyncQuestions(pane.chatProps),
      composer: pane.core.composer.element,
    });
    effect((onCleanup) => {
      const frame = this.frame()?.nativeElement;
      if (frame) {
        onCleanup(untracked(() => view.elements.frame.bind(frame)));
      }
    });
    this.shown.set({ pane, view });
  }
}

@Component({
  selector: "app-transcript-browser-session",
  imports: [TranscriptBrowserPane],
  template: `
    @if (!session.pending()) {
      <openclaw-chat-pane
        [inputs]="session.inputs()"
        [attr.aria-hidden]="!session.presented()"
        [attr.inert]="session.presented() ? null : ''"
        [class]="session.classes()"
      />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptBrowserSession implements OnInit {
  readonly options = input.required<ChatPagePane>();
  readonly sessionKey = input.required<string>();
  private readonly injector = inject(Injector);
  protected session!: ReturnType<typeof createChatPaneSession>;

  ngOnInit(): void {
    this.session = runInInjectionContext(this.injector, () =>
      createChatPaneSession(this.options, this.sessionKey),
    );
  }
}

@Component({
  selector: "app-transcript-browser-sessions",
  imports: [TranscriptBrowserSession],
  template: `
    @for (column of state.snapshot().columns; track column.id) {
      @for (cell of column.cells; track cell.options.pane.id) {
        @for (key of keys(cell.options); track key) {
          <app-transcript-browser-session [options]="cell.options" [sessionKey]="key" />
        }
      }
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptBrowserSessions implements OnInit {
  readonly data = input.required<SessionChatRouteData>();
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly page = inject(ROUTE_PAGE);
  protected state!: ReturnType<typeof createChatPageState>;

  ngOnInit(): void {
    this.state = runInInjectionContext(this.injector, () =>
      createChatPageState(
        this.element,
        {
          data: this.data,
          presented: this.page.presented,
          navDrawerOpen: signal(false),
          gatewayStatus: signal(null),
        },
        this.context,
      ),
    );
  }

  protected keys({ sessionSlots }: ChatPagePane): string[] {
    return sessionSlots.filter((key) => key !== undefined);
  }
}

@Component({
  selector: "app-transcript-browser-page",
  imports: [TranscriptBrowserSessions],
  template: `
    @let shown = view.view();
    @if (shown.kind === "session") {
      <app-transcript-browser-sessions [data]="shown.data" />
    } @else {
      <p>{{ shown.kind }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      width: 100%;
      min-height: 0;
    }
  `,
  providers: [ChatSnapshotCache],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TranscriptBrowserPage {
  readonly routeId = input.required<string>();
  private readonly resolver = createChatRouteResolver();
  protected readonly view = createChatRouteView(this.resolver);
}
