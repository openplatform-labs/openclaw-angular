import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../carbon/carbon-element";
import { PanelLoadingSkeleton } from "../../panel/loading-skeleton";
import { Button } from "../../ui/button";
import { iconFor } from "../../ui/icons";
import { injectBoardApplication } from "../application";
import { BoardView } from "../view/board-view";
import {
  type BoardDocumentInputs,
  type BoardDocumentSessions,
  type BoardDocumentState,
  createBoardDocument,
} from "./board-document-owner";

registerEnglishCatalog(registerBoardDocumentEnglish);

/**
 * The board of one session as a page of its own, or as a preview with `passive`:
 *
 *     <openclaw-board-document [gatewaySnapshot]="gateway.snapshot()" [sessions]="context.sessions"
 *       [sessionKey]="key" />
 *
 * It fills the window unless its place says something else (`position` of the element). Load it on
 * demand: it has the code of the whole board.
 *
 * Port of ui/src/components/board/board-document.tsx.
 */
@Component({
  selector: "openclaw-board-document",
  imports: [BoardView, Button, PanelLoadingSkeleton, TranslatePipe],
  template: `
    @let shown = state();
    <main
      #dashboard
      class="board-document"
      tabindex="-1"
      [attr.aria-label]="'board.label' | t"
    >
      @if (onDocumentClose(); as close) {
        <button
          appButton
          class="board-document__close board-document__action"
          type="button"
          kind="ghost"
          [icon]="closeIcon"
          (click)="close()"
        >
          {{ "dashboardDocument.close" | t }}
        </button>
      }
      <div class="board-document__content">
        @switch (shown.kind) {
          @case ("loading") {
            <app-panel-loading-skeleton variant="board" [label]="'common.loading' | t" />
          }
          @case ("error") {
            <div class="board-document__state board-document__state--error">
              <div class="board-document__failure">
                <span role="alert">{{
                  passive()
                    ? shown.error
                    : ("dashboardDocument.loadFailed" | t: { error: shown.error })
                }}</span>
                @if (shown.canRetry) {
                  <button
                    appButton
                    class="board-document__action board-document__retry"
                    type="button"
                    kind="tertiary"
                    (click)="retry($event)"
                  >
                    {{ "common.retry" | t }}
                  </button>
                }
              </div>
            </div>
          }
          @case ("missing-session") {
            <div class="board-document__state" role="status">
              {{ "dashboardDocument.missingSession" | t }}
            </div>
          }
          @case ("not-found") {
            <div class="board-document__state" role="status">
              {{ "dashboardDocument.notFound" | t }}
            </div>
          }
          @case ("unavailable") {
            <div class="board-document__state" role="status">
              {{ "dashboardDocument.unavailable" | t }}
            </div>
          }
          @case ("ready") {
            @if (shown.board; as board) {
              <openclaw-board-view
                fitAutoContent
                [bridgeEnabled]="!passive()"
                [session]="board.session"
                [snapshot]="board.snapshot"
                [activeTabId]="board.activeTabId"
                [widgetFrameUrl]="board.widgetFrameUrl"
                [callbacks]="board.callbacks"
                [canMutate]="board.canMutate"
                [canGrant]="board.canGrant"
              />
            }
          }
        }
      </div>
    </main>
  `,
  styleUrl: "../styles/board-document.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardDocument {
  readonly gatewaySnapshot = input<ApplicationGatewaySnapshot>();
  readonly sessions = input<BoardDocumentSessions>();
  readonly sessionKey = input<string | null>(null);
  readonly preparedSession = input<BoardGetParams | null>(null);
  /** Shows a button that calls it. */
  readonly onDocumentClose = input<(() => void) | null>(null);
  readonly passive = input(false, { transform: flag });

  protected readonly closeIcon = iconFor("x");
  private readonly application = injectBoardApplication();
  private readonly dashboard = viewChild.required<ElementRef<HTMLElement>>("dashboard");
  private readonly revision = signal(0);
  private readonly inputs = computed((): BoardDocumentInputs => ({
    gatewaySnapshot: this.gatewaySnapshot(),
    sessions: this.sessions(),
    sessionKey: this.sessionKey(),
    preparedSession: this.preparedSession(),
    passive: this.passive(),
  }));
  private readonly owner = createBoardDocument({
    inputs: () => untracked(this.inputs),
    presentationScope: () => {
      const { context } = this.application;
      return context ? gatewayPresentationScope(context.gateway) : undefined;
    },
    changed: () => this.revision.update((value) => value + 1),
  });
  protected readonly state = computed((): BoardDocumentState => {
    this.revision();
    this.inputs();
    return this.owner.read();
  });

  constructor() {
    effect(() => {
      this.inputs();
      this.application.gateway();
      untracked(() => this.owner.update());
    });
    inject(DestroyRef).onDestroy(() => this.owner.dispose());
  }

  /** The button goes when the board is there, so the board takes the focus. */
  protected retry(event: Event): void {
    const button = event.currentTarget;
    const focused = button instanceof HTMLElement && button.matches(":focus");
    void this.owner.retry()?.then(() => {
      const dashboard = this.dashboard().nativeElement;
      if (
        dashboard.isConnected &&
        !this.passive() &&
        focused &&
        this.owner.read().kind === "ready" &&
        (document.activeElement === button || document.activeElement === document.body)
      ) {
        dashboard.focus();
      }
    });
  }
}
