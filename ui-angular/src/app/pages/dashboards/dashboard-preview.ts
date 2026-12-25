import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  InjectionToken,
  input,
  signal,
  type Type,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { observeIntersection } from "@ui/lib/reactive/observers.ts";
import { lazyComponent } from "../../shared/content-views/lazy-component";

/** The code of the board, which loads with the first preview near the visible part of the page. */
export const BOARD_DOCUMENT_LOADER = new InjectionToken<() => Promise<Type<unknown>>>(
  "BoardDocumentLoader",
  {
    providedIn: "root",
    factory: () => () =>
      import("../../shared/board/document/board-document").then((module) => module.BoardDocument),
  },
);

/** The board of a session, not usable, while its place is near the visible part of the page. */
@Component({
  selector: "openclaw-dashboard-preview",
  imports: [NgComponentOutlet],
  template: `
    @if (nearVisible()) {
      @if (board.component(); as component) {
        <ng-container [ngComponentOutlet]="component" [ngComponentOutletInputs]="inputs()" />
      } @else if (failure(); as failure) {
        <div class="dashboard-preview__error">{{ failure }}</div>
      }
    }
  `,
  styleUrl: "./styles/preview.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPreview {
  readonly gatewaySnapshot = input<ApplicationGatewaySnapshot>();
  readonly sessionKey = input("");
  readonly agentId = input<string>();

  protected readonly nearVisible = signal(false);
  protected readonly board = lazyComponent(inject(BOARD_DOCUMENT_LOADER));
  protected readonly failure = computed(() => {
    const failure = this.board.failure();
    if (!failure) {
      return undefined;
    }
    return failure.stale
      ? t("lazyView.staleSubtitle")
      : t("dashboardDocument.loadFailed", { error: formatUiError(failure.error) });
  });
  private readonly session = computed(() => ({
    sessionKey: this.sessionKey(),
    agentId: this.agentId(),
  }));
  protected readonly inputs = computed(() => ({
    passive: true,
    gatewaySnapshot: this.gatewaySnapshot(),
    preparedSession: this.session(),
  }));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const stop = observeIntersection(
      [host],
      (entries) => {
        const near = entries.at(-1)?.isIntersecting ?? false;
        this.nearVisible.set(near);
        if (near && !untracked(this.board.component)) {
          this.board.load();
        }
      },
      { rootMargin: "200px 0px" },
    );
    inject(DestroyRef).onDestroy(stop);
  }
}
