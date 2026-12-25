import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  type TemplateRef,
  untracked,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { retryLazy } from "../sharing/retry-lazy";

/** A page of the phone sheet whose code arrives when the page opens. Source: retainPage. */
@Component({
  selector: "app-lazy-header-page",
  imports: [LazyViewError, NgComponentOutlet, PanelLoadingSkeleton, TranslatePipe],
  template: `
    @if (source().component(); as component) {
      <ng-container *ngComponentOutlet="component; inputs: inputs()" />
    } @else if (source().failure(); as failure) {
      <app-lazy-view-error
        inline
        [error]="failure.error"
        [stale]="failure.stale"
        (retry)="retry()"
      />
    } @else {
      <app-panel-loading-skeleton compact variant="file-list" [label]="'common.loading' | t" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LazyHeaderPage {
  readonly source = input.required<LazyComponent<unknown>>();
  readonly inputs = input.required<Record<string, unknown>>();
  /** Whether the page is still the one that is open. */
  readonly isWanted = input.required<() => boolean>();

  constructor() {
    effect(() => {
      const source = this.source();
      untracked(() => source.load());
    });
  }

  protected retry(): void {
    retryLazy(this.source(), this.isWanted());
  }
}

/** A page that another part of the pane draws with what the header knows. */
@Component({
  selector: "app-header-slot-page",
  imports: [NgTemplateOutlet],
  template: `
    <ng-container
      [ngTemplateOutlet]="template()"
      [ngTemplateOutletContext]="{ $implicit: context() }"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeaderSlotPage {
  readonly template = input.required<TemplateRef<unknown>>();
  readonly context = input.required<unknown>();
}
