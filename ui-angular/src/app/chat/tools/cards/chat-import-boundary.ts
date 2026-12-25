import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  type TemplateRef,
  untracked,
} from "@angular/core";
import { subscribeBrowserAuthRestored } from "@ui/app/browser-http.ts";
import {
  cancelStaleChunkRecovery,
  retryStaleChunkReloadWhenReachable,
} from "@ui/app/stale-chunk-reload.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";

/**
 * Shows a component whose code loads on request, `fallback` until then, and an error with a retry
 * when the code cannot be loaded. After an update of the gateway the retry reloads the page.
 *
 *     const body = lazyComponent(() => import("./tool-card-body").then((m) => m.ToolCardBody));
 *     <app-chat-import-boundary [source]="body" [inputs]="inputs()" [fallback]="placeholder" />
 */
@Component({
  selector: "app-chat-import-boundary",
  imports: [LazyViewError, NgComponentOutlet, NgTemplateOutlet],
  template: `
    @if (source().component(); as component) {
      <ng-container *ngComponentOutlet="component; inputs: inputs()" />
    } @else if (source().failure(); as failure) {
      <app-lazy-view-error
        [error]="failure.error"
        [stale]="failure.stale"
        [inline]="inline()"
        [subtitle]="subtitle()"
        [busy]="recovering()"
        (retry)="retry()"
      />
    } @else if (fallback(); as fallback) {
      <ng-container [ngTemplateOutlet]="fallback" />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatImportBoundary {
  readonly source = input.required<LazyComponent<unknown>>();
  readonly inputs = input<Record<string, unknown>>();
  readonly fallback = input<TemplateRef<unknown>>();
  readonly inline = input(false, { transform: flag });
  readonly subtitle = input<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private destroyed = false;
  protected readonly recovering = linkedSignal({
    source: () => this.source().failure(),
    computation: () => false,
  });

  constructor() {
    effect(() => {
      const source = this.source();
      if (!untracked(source.component) && !untracked(source.failure)) {
        source.load();
      }
    });
    effect((onCleanup) => {
      if (!this.source().failure()?.stale) {
        return;
      }
      const current = this.currentFailure();
      const stop = subscribeBrowserAuthRestored(() => {
        if (current()) {
          this.source().load();
        }
      });
      onCleanup(() => {
        stop();
        cancelStaleChunkRecovery();
      });
    });
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected retry(): void {
    const current = this.currentFailure();
    const source = this.source();
    if (!current() || this.recovering()) {
      return;
    }
    if (!source.failure()?.stale) {
      source.load();
      return;
    }
    this.recovering.set(true);
    void retryStaleChunkReloadWhenReachable({ canReload: current }).then((reloading) => {
      if (!reloading && current()) {
        source.load();
      }
    });
  }

  /** True as long as this boundary is on the page and shows the failure that it shows now. */
  private currentFailure(): () => boolean {
    const source = untracked(this.source);
    const failure = untracked(source.failure);
    return () =>
      !this.destroyed &&
      this.host.isConnected &&
      untracked(this.source) === source &&
      untracked(source.failure) === failure;
  }
}
