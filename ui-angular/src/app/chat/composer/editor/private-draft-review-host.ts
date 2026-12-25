import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  type Type,
} from "@angular/core";
import {
  attachPrivateDraftReviewView,
  privateDraftReviews,
} from "../../../pages/chat/platform/private-composer-recovery-dialog";

/**
 * Shows the reviews of private drafts. Place it once, beside the other dialog hosts of the app.
 * The dialog is loaded with the first review.
 */
@Component({
  selector: "openclaw-private-draft-review-host",
  imports: [NgComponentOutlet],
  template: `
    @if (view(); as component) {
      @for (review of reviews(); track review) {
        <ng-container [ngComponentOutlet]="component" [ngComponentOutletInputs]="{ review }" />
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivateDraftReviewHost {
  protected readonly reviews = privateDraftReviews;
  protected readonly view = signal<Type<unknown> | null>(null);

  constructor() {
    const detach = attachPrivateDraftReviewView({
      preload: async () => {
        const { PrivateDraftReviewDialog } = await import("./private-draft-review");
        this.view.set(PrivateDraftReviewDialog);
      },
    });
    inject(DestroyRef).onDestroy(detach);
  }
}
