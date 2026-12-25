import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import type { Menu } from "../../../shared/floating/menu";
import { createLayoutMeasurement } from "../../../shell/sidebar/sessions/layout-measurement";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { DETAILS_DESKTOP } from "./chat-details-loader";
import { ChatDetailsDesktopLoading } from "./chat-details-loading";
import type { DesktopDetailsObservers } from "./chat-details-observers";
import { ReportDesktopDetailsContent } from "./chat-details-content-presence";
import { useDetailsStyles } from "./details-styles";

/** The scroll area of the desktop details, with a fade where something is hidden. */
@Component({
  selector: "app-chat-details-desktop-content",
  imports: [ChatDetailsDesktopLoading, ChatImportBoundary, ReportDesktopDetailsContent],
  template: `
    <div #content class="chat-details-desktop-body__content">
      @if (source.failure()) {
        <span hidden appReportDesktopDetailsContent></span>
      }
      <app-chat-import-boundary
        [source]="source"
        [inputs]="inputs()"
        [fallback]="cachedReady() ? undefined : loading"
      />
      <ng-template #loading><app-chat-details-desktop-loading /></ng-template>
    </div>
  `,
  host: { class: "chat-details-desktop-body", "(scroll)": "update()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsDesktopContent {
  readonly chat = input<ChatDetailsProps>();
  readonly observers = input<() => DesktopDetailsObservers | undefined>();
  readonly presented = input.required<boolean>();
  readonly observing = input<boolean>();
  readonly dismissed = input.required<boolean>();
  /** What the last visit showed is there, so no placeholder is needed. */
  readonly cachedReady = input.required<boolean>();
  readonly progressMenuRef = input<(menu: Menu | undefined) => void>();
  readonly onHideProgress = input<() => void>();

  protected readonly source = DETAILS_DESKTOP;
  private readonly scroll = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  protected readonly inputs = computed(() => ({
    props: this.chat(),
    observers: this.observers(),
    presented: this.presented(),
    observing: this.observing(),
    dismissed: this.dismissed(),
    scrollport: this.scroll,
    progressMenuRef: this.progressMenuRef(),
    onHideProgress: this.onHideProgress(),
  }));
  protected readonly update = createLayoutMeasurement(
    this.presented,
    () => {
      const { scrollTop, scrollHeight, clientHeight } = this.scroll;
      return () => {
        this.scroll.toggleAttribute("data-fade-top", scrollTop > 1);
        this.scroll.toggleAttribute(
          "data-fade-bottom",
          scrollHeight - clientHeight - scrollTop > 1,
        );
      };
    },
    { targets: () => [this.scroll, this.content().nativeElement] },
  );

  constructor() {
    useDetailsStyles();
  }
}
