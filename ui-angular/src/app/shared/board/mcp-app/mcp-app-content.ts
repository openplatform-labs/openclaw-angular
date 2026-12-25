import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import type { BoardWidgetAppViewState } from "@ui/lib/board/view-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { LazyMcpAppView } from "../../mcp-app/view/lazy-mcp-app-view";
import { MCP_APP_VIEW } from "../../mcp-app/view/mcp-app-view.token";
import { Button } from "../../ui/button";

registerEnglishCatalog(registerBoardDocumentEnglish);
registerEnglishCatalog(registerBoardEnglish);

type ReadyAppView = Extract<BoardWidgetAppViewState, { status: "ready" }>;

/**
 * The app of a widget. A running app may still have to save something, so it stays until it says
 * that it is done, and starts again when it is wanted meanwhile. The question about what the widget
 * may do stands between the tags.
 *
 * Port of ui/src/components/board/board-mcp-app-content.tsx.
 */
@Component({
  selector: "app-board-mcp-app-content",
  imports: [Button, LazyMcpAppView, TranslatePipe],
  template: `
    <div #pane class="board-widget__mcp-app" role="group" tabindex="-1" [attr.aria-label]="title()">
      <ng-content />
      @let shown = presented();
      @if (shown === "stale") {
        <div class="board-widget__stale" data-test-id="board-mcp-app-stale">
          <strong>{{ "board.widget.appStaleTitle" | t }}</strong>
          <span>{{ "board.widget.appStaleDetail" | t }}</span>
          <div class="board-widget__grant-actions">
            <button
              #retryButton
              appButton
              type="button"
              kind="primary"
              size="sm"
              [attr.aria-disabled]="loading() ? 'true' : null"
              (click)="loading() || retry.emit()"
            >
              {{ "board.widget.retry" | t }}
            </button>
            <button
              appButton
              type="button"
              kind="tertiary"
              size="sm"
              [disabled]="busy()"
              (click)="remove.emit()"
            >
              {{ "board.widget.remove" | t }}
            </button>
          </div>
        </div>
      } @else if (shown) {
        <app-lazy-mcp-app-view
          viewClass="board-widget__mcp-app-view"
          [active]="active()"
          [subtitle]="'board.widget.kindMcp' | t"
          [view]="{
            sessionKey: sessionKey(),
            viewId: shown.viewId,
            title: title(),
            surface: 'board',
            fillContainer: true,
          }"
          (expired)="expired.emit()"
        >
          <div class="board-widget__app-loading" data-test-id="board-mcp-app-loading">
            {{ "board.widget.appLoading" | t }}
          </div>
        </app-lazy-mcp-app-view>
      } @else {
        <div class="board-widget__app-loading" data-test-id="board-mcp-app-loading">
          {{ "board.widget.appLoading" | t }}
        </div>
      }
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardMcpAppContent {
  readonly widget = input.required<BoardWidget>();
  readonly sessionKey = input.required<string>();
  readonly appView = input<BoardWidgetAppViewState>();
  readonly active = input.required<boolean>();
  readonly loading = input.required<boolean>();
  readonly nearVisible = input.required<boolean>();
  /** The board cannot be changed now. */
  readonly busy = input.required<boolean>();
  readonly expired = output();
  readonly remove = output();
  readonly retry = output();
  /** The app has ended, and nothing took its place. */
  readonly retired = output();

  private readonly pane = viewChild.required<ElementRef<HTMLElement>>("pane");
  private readonly retryButton = viewChild<string, ElementRef<HTMLElement>>("retryButton", {
    read: ElementRef,
  });
  private readonly view = viewChild(LazyMcpAppView);
  /** `<mcp-app-view>`, for its `teardown()` and `restartAfterTeardown()`. */
  readonly element = computed(() => this.view()?.element());

  protected readonly title = computed(() => this.widget().title || this.widget().name);
  protected readonly presented = signal<ReadyAppView | "stale" | undefined>(undefined);
  private readonly wanted = computed((): ReadyAppView | "stale" | undefined => {
    const view = this.appView();
    if (
      view?.status === "ready" &&
      view.expiresAtMs > Date.now() &&
      (!this.active() || this.nearVisible())
    ) {
      return view;
    }
    return this.nearVisible() && view?.status === "stale" ? "stale" : undefined;
  });
  private generation = 0;

  constructor() {
    void inject(MCP_APP_VIEW)
      .preload()
      .catch(() => undefined);
    effect(() => {
      const wanted = this.wanted();
      untracked(() => this.present(wanted));
    });
    inject(DestroyRef).onDestroy(() => {
      this.generation += 1;
    });
  }

  private present(wanted: ReadyAppView | "stale" | undefined): void {
    const current = ++this.generation;
    const element = this.element();
    if (wanted && wanted !== "stale") {
      if (this.active() && this.retryButton()?.nativeElement.matches(":focus")) {
        this.pane().nativeElement.focus({ preventScroll: true });
      }
      this.presented.set(wanted);
      element?.restartAfterTeardown();
      return;
    }
    const finish = () => {
      this.presented.set(wanted);
      this.retired.emit();
    };
    const retirement = element?.teardown();
    if (!retirement) {
      finish();
      return;
    }
    void retirement.then(() => {
      if (current === this.generation) {
        finish();
      } else {
        element?.restartAfterTeardown();
      }
    });
  }
}
