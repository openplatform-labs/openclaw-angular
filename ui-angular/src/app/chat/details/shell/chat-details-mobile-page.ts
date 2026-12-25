import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import type { ChatMobilePeopleMentions } from "@ui/pages/chat/chat-mobile-people-mentions.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import type { PaneMobileHost } from "../../contracts/pane-panels";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";
import {
  ChatDetailsMobileContent,
  ChatDetailsMobileControls,
  type ChatDetailsMobilePage,
} from "./chat-details-mobile-content";
import { ChatMobilePeopleNotices } from "./chat-mobile-people";
import { retainWhile } from "./details-snapshot";
import { useDetailsMobileStyles } from "./mobile-styles";
import { createRetainedScroll } from "./retained-scroll";

/** A page in the sheet of a phone. The others stay, so that nothing in them is lost. */
@Component({
  selector: "div[appChatDetailsMobilePage]",
  imports: [ChatDetailsMobileContent, ChatDetailsMobileControls, ChatMobilePeopleNotices],
  template: `
    <div #body class="chat-mobile-details-page__body">
      @if (page().kind === "people") {
        <app-chat-mobile-people-notices [mentions]="peopleMentions()" />
      }
      <app-chat-details-mobile-content
        [details]="details()"
        [presented]="visible()"
        [page]="page()"
      />
    </div>
    <app-chat-details-mobile-controls
      [details]="details()"
      [presented]="visible()"
      [page]="page()"
    />
  `,
  host: {
    class: "chat-mobile-details-page",
    "[hidden]": "!visible()",
    "[attr.inert]": "visible() ? null : ''",
    "[attr.data-details-page]": "page().kind",
  },
  providers: [
    {
      provide: TranscriptRowContext,
      useFactory: (): TranscriptRowContext => inject(ChatDetailsMobilePageView).content,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsMobilePageView {
  readonly page = input.required<ChatDetailsMobilePage>({ alias: "appChatDetailsMobilePage" });
  readonly details = input.required<ChatDetailsProps>();
  readonly host = input.required<PaneMobileHost>();
  readonly presented = input.required<boolean>();
  readonly peopleMentions = input<ChatMobilePeopleMentions>();
  /** The first page is as high as it was, so its scroll position can be restored. */
  readonly ready = input.required<boolean>();

  private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");
  protected readonly visible = computed(
    () =>
      this.presented() &&
      (this.host().destination.page?.details?.kind ?? "root") === this.page().kind,
  );
  /** Stops polling and playing in a page that is only kept. */
  readonly content: TranscriptRowContext = {
    key: computed(() => `details:${this.page().kind}`),
    presented: this.visible,
    messageElementRef: () => () => undefined,
    onDisconnect: () => () => undefined,
  };

  constructor() {
    useDetailsMobileStyles();
    retainWhile(() => {
      const register = this.details().onScrollPortRef;
      const element = this.body().nativeElement;
      return register && (() => register(element));
    });
    createRetainedScroll(() =>
      this.page().kind === "root"
        ? {
            identity: [this.host().scopeKey],
            target: this.body().nativeElement,
            presented: this.visible(),
            ready: this.ready(),
          }
        : undefined,
    );
  }
}
