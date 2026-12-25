import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { McpAppConfirmation } from "../../mcp-app/view/mcp-app-confirmation";
import { PanelLoadingSkeleton } from "../../panel/loading-skeleton";
import { Button } from "../../ui/button";
import type { BoardWidgetFrameOwner } from "./widget-frame-owner";

registerEnglishCatalog(registerBoardEnglish);

export type BoardWidgetFrameView = ReturnType<BoardWidgetFrameOwner["prepareView"]>;

/** Hands the frame to its owner before it loads, and again when it is in the document. */
@Directive({ selector: "iframe[appWidgetFrameElement]" })
class WidgetFrameElement {
  constructor() {
    const frame = inject<ElementRef<HTMLIFrameElement>>(ElementRef).nativeElement;
    const owner = inject(BoardWidgetFrame).owner();
    const destroyRef = inject(DestroyRef);
    owner.bindFrame(frame);
    destroyRef.onDestroy(
      listen(frame, "openclaw:restore-focus", (event) => owner.restoreFocus(event)),
    );
    afterNextRender(() => destroyRef.onDestroy(owner.frameConnected(frame)));
  }
}

/**
 * The page that an agent or a plugin wrote for a widget. It never runs in this document: either on
 * the origin of the sandbox, which then asks for the page, or in a frame without any origin. The
 * `sandbox` attributes are the protection of the application against that page. Do not widen them.
 *
 * Source: BoardWidgetFrame in ui/src/components/board/board-widget-frame.tsx.
 */
@Component({
  selector: "app-board-widget-frame",
  imports: [Button, McpAppConfirmation, PanelLoadingSkeleton, TranslatePipe, WidgetFrameElement],
  template: `
    @let shown = view();
    @if (sandboxSrc(); as src) {
      <div class="board-widget__frame-pane">
        <app-mcp-app-confirmation [confirmation]="owner().confirmation" />
        @if (!shown.visible && !shown.covered) {
          @if (shown.stalled) {
            <div class="board-widget__notice" role="status">
              {{ "board.widget.resourceUnavailable" | t }}
              <button
                appButton
                type="button"
                kind="tertiary"
                size="sm"
                (click)="owner().retryContent()"
              >
                {{ "common.retry" | t }}
              </button>
            </div>
          } @else if (shown.waiting) {
            <div
              class="board-widget__notice"
              role="status"
              [class.board-widget__notice--long]="shown.sandboxUnreachable"
            >
              {{ "board.widget.waitingForConnection" | t }}
              @if (shown.sandboxUnreachable) {
                <details>
                  <summary>{{ "board.widget.moreInfo" | t }}</summary>
                  <p>{{ "board.widget.sandboxUnreachableHint" | t }}</p>
                </details>
              }
            </div>
          } @else {
            <app-panel-loading-skeleton
              variant="discussion"
              overlay
              [label]="'common.loading' | t"
            />
          }
        }
        <iframe
          appWidgetFrameElement
          class="board-widget__frame"
          allow="fullscreen"
          sandbox="allow-scripts allow-same-origin allow-forms"
          referrerpolicy="origin"
          loading="eager"
          [style.opacity]="shown.visible || shown.painting ? null : 0"
          [inert]="!shown.visible"
          [title]="title()"
          [src]="src"
          (error)="owner().handleFrameError(widget())"
          (load)="loaded($event)"
        ></iframe>
      </div>
    } @else {
      <iframe
        appWidgetFrameElement
        class="board-widget__frame"
        allow="fullscreen"
        sandbox="allow-scripts"
        referrerpolicy="no-referrer"
        loading="lazy"
        [title]="title()"
        [src]="src()"
        (error)="owner().refreshFailedFrame(widget())"
        (load)="loaded($event); owner().verifyAuthorization($event, widget())"
      ></iframe>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardWidgetFrame {
  readonly owner = input.required<BoardWidgetFrameOwner>();
  readonly widget = input.required<BoardWidget>();
  readonly view = input.required<BoardWidgetFrameView>();

  private readonly sanitizer = inject(DomSanitizer);
  protected readonly title = computed(() => this.widget().title || this.widget().name);
  // SAFETY: both addresses come from the board provider and the sandbox settings of the gateway,
  // and the frames above are what keeps the page in them apart from this one.
  protected readonly src = this.trusted(() => this.view().src);
  protected readonly sandboxSrc = this.trusted(() => this.view().sandboxSrc);

  protected loaded(event: Event): void {
    if (event.currentTarget instanceof HTMLIFrameElement) {
      this.owner().postBoardHostState(event.currentTarget);
    }
  }

  /** The same address keeps the same value, or the frame would load again. */
  private trusted(read: () => string | undefined) {
    const url = computed(read);
    return computed(() => {
      const current = url();
      return current === undefined
        ? undefined
        : this.sanitizer.bypassSecurityTrustResourceUrl(current);
    });
  }
}
