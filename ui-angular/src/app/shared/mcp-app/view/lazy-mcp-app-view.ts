import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import {
  cancelStaleChunkRecovery,
  retryStaleChunkReloadWhenReachable,
} from "@ui/app/stale-chunk-reload.ts";
import { MCP_APP_VIEW_EXPIRED_EVENT } from "@ui/components/mcp-app-security.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { LazyViewError } from "../../ui/lazy-view-error";
import type { McpAppView } from "./mcp-app-view";
import { MCP_APP_VIEW } from "./mcp-app-view.token";
import type { McpAppViewProps } from "./view-element";

/**
 * Shows an MCP app. Its code loads on first use, and what stands between the tags is shown until
 * then. When the code cannot be loaded, the error takes the place of the app.
 *
 *     <app-lazy-mcp-app-view
 *       #app
 *       viewClass="board-widget__mcp-app-view"
 *       [view]="{ sessionKey: sessionKey(), viewId: viewId(), title: title(), surface: 'board' }"
 *       (expired)="reload()"
 *     >
 *       {{ "board.widget.appLoading" | t }}
 *     </app-lazy-mcp-app-view>
 *
 * `app.element()` is the `<mcp-app-view>` element, with `teardown()` and `restartAfterTeardown()`.
 */
@Component({
  selector: "app-lazy-mcp-app-view",
  imports: [LazyViewError, NgComponentOutlet],
  template: `
    @if (source.component(); as component) {
      <ng-container *ngComponentOutlet="component; inputs: view()" />
    } @else if (source.failure(); as failure) {
      <app-lazy-view-error
        inline
        [error]="failure.error"
        [stale]="failure.stale"
        [subtitle]="subtitle()"
        [busy]="recovering()"
        (retry)="retry()"
      />
    } @else {
      <ng-content />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LazyMcpAppView {
  /** The properties of McpAppView. */
  readonly view = input.required<Partial<McpAppViewProps>>();
  /** A class of `<mcp-app-view>`. */
  readonly viewClass = input<string>();
  /** What could not be loaded, for the error. */
  readonly subtitle = input<string>();
  /** False while the view is kept but not shown. The page is then not reloaded for it. */
  readonly active = input(true);
  /** The gateway has ended the session of the app. */
  readonly expired = output();

  protected readonly source = inject(MCP_APP_VIEW);
  protected readonly recovering = linkedSignal({
    source: this.source.failure,
    computation: () => false,
  });
  private readonly outlet = viewChild<NgComponentOutlet<McpAppView>>(NgComponentOutlet);
  readonly element = computed(() => this.outlet()?.componentInstance?.element);

  private destroyed = false;

  constructor() {
    if (!untracked(this.source.component) && !untracked(this.source.failure)) {
      this.source.load();
    }
    effect((onCleanup) => {
      const element = this.element();
      if (element) {
        onCleanup(listen(element, MCP_APP_VIEW_EXPIRED_EVENT, () => this.expired.emit()));
      }
    });
    effect((onCleanup) => {
      const name = this.viewClass();
      const element = this.element();
      if (name && element) {
        element.classList.add(name);
        onCleanup(() => element.classList.remove(name));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      if (untracked(this.source.failure)?.stale) {
        cancelStaleChunkRecovery();
      }
    });
  }

  /** After an update of the gateway the code is gone, and only a reload of the page helps. */
  protected retry(): void {
    const failure = this.source.failure();
    if (!failure || this.recovering()) {
      return;
    }
    if (!failure.stale) {
      this.source.load();
      return;
    }
    const canReload = () =>
      !this.destroyed && untracked(this.active) && untracked(this.source.failure) === failure;
    this.recovering.set(true);
    void retryStaleChunkReloadWhenReachable({ canReload }).then((reloading) => {
      if (!reloading && canReload()) {
        this.source.load();
      }
    });
  }
}
