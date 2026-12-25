import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  type TemplateRef,
  type Type,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { LazyPart } from "../../outlet/lazy-part";

/** Rows in the place of a list that loads. */
@Component({
  selector: "app-sidebar-view-loading",
  imports: [TranslatePipe],
  template: `
    <div
      class="sidebar-view-loading sidebar-view-loading__rows"
      role="status"
      aria-busy="true"
      [attr.aria-label]="'common.loading' | t"
    >
      @for (row of [0, 1, 2, 3]; track row) {
        <span class="sidebar-session-tree__loading nav-item" aria-hidden="true">
          <span
            class="skeleton skeleton-line"
            [class]="row % 2 ? 'skeleton-line--medium' : 'skeleton-line--long'"
          ></span>
        </span>
      }
    </div>
  `,
  styleUrl: "./styles/sidebar-view.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarViewLoading {}

/** A view of the sidebar could not load. */
@Component({
  selector: "app-sidebar-view-error",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    <app-inline-alert compact tone="danger" class="sidebar-view-loading sidebar-session-error">
      {{ "lazyView.errorTitle" | t }}
      <button appButton data-alert-action kind="ghost" [busy]="busy()" (click)="retry()()">
        {{ (stale() ? "common.reload" : "common.retry") | t }}
      </button>
    </app-inline-alert>
  `,
  styleUrl: "./styles/sidebar-view.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarViewError {
  /** The Gateway has a newer build, so only a reload helps. */
  readonly stale = input(false);
  readonly busy = input(false);
  readonly retry = input.required<() => void>();

  constructor() {
    afterRenderEffect(() => finishBootFrame());
  }
}

/**
 * Loads a view of the sidebar, with rows in its place until it is there and a button that tries
 * again when it fails:
 *
 *     <app-sidebar-view-boundary [load]="loadPeople" [inputs]="{ host }" />
 *
 * `load` must stay the same function while the view stays.
 */
@Component({
  selector: "app-sidebar-view-boundary",
  imports: [NgComponentOutlet, NgTemplateOutlet, SidebarViewError, SidebarViewLoading],
  template: `
    @let state = part.state();
    @switch (state.status) {
      @case ("ready") {
        <ng-container [ngComponentOutlet]="state.value" [ngComponentOutletInputs]="inputs()" />
      }
      @case ("error") {
        <app-sidebar-view-error [stale]="state.stale" [busy]="state.retrying" [retry]="retry" />
      }
      @default {
        @if (fallback(); as fallback) {
          <ng-container [ngTemplateOutlet]="fallback" />
        } @else {
          <app-sidebar-view-loading />
        }
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarViewBoundary {
  readonly load = input.required<() => Promise<Type<unknown>>>();
  readonly inputs = input<Record<string, unknown>>();
  /** Instead of the rows. */
  readonly fallback = input<TemplateRef<unknown>>();

  protected readonly part = new LazyPart<Type<unknown>>({ load: () => untracked(this.load)() });
  protected readonly retry = () => void this.part.retry();

  constructor() {
    effect(() => {
      this.load();
      untracked(() => {
        if (this.part.state().status !== "idle") {
          this.part.close();
        }
        this.part.open();
      });
    });
    afterRenderEffect(() => {
      if (this.part.state().status === "ready") {
        finishBootFrame("sidebar");
      }
    });
  }
}
