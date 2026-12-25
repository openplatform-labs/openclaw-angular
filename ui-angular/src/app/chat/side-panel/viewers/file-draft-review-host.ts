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
  attachFileDraftReviewView,
  fileDraftReviews,
} from "../../../pages/chat/live-events/substitutes/file-draft-recovery-dialog";

/**
 * Shows the reviews of edited files. Place it once, beside the other dialog hosts of the app. The
 * dialog is loaded with the first review.
 */
@Component({
  selector: "openclaw-file-draft-review-host",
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
export class FileDraftReviewHost {
  protected readonly reviews = fileDraftReviews;
  protected readonly view = signal<Type<unknown> | null>(null);

  constructor() {
    const detach = attachFileDraftReviewView({
      preload: async () => {
        const { FileDraftReviewDialog } = await import("./file-draft-review");
        this.view.set(FileDraftReviewDialog);
      },
    });
    inject(DestroyRef).onDestroy(detach);
  }
}
