import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  viewChild,
} from "@angular/core";
import { observeIntersection } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SessionsPageStore } from "../state";

/** Loads the next page as soon as it scrolls into view, and on a click. */
@Component({
  selector: "app-session-load-more",
  imports: [CdsButton, TranslatePipe],
  template: `
    <cds-button
      #button
      kind="ghost"
      size="sm"
      [disabled]="store.loading()"
      (click)="store.showMore()"
      >{{ "sessionsView.loadMore" | t }}</cds-button
    >
  `,
  host: { class: "sessions-load-more" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionLoadMore {
  protected readonly store = inject(SessionsPageStore);
  private readonly button = viewChild.required<ElementRef<HTMLElement>>("button");

  constructor() {
    afterRenderEffect({
      read: (onCleanup) => {
        // Observed anew for each page, because a short page leaves the button in view.
        this.store.visibleRows();
        this.store.result();
        this.store.refreshing();
        if (this.store.loading()) {
          return;
        }
        onCleanup(
          observeIntersection([this.button().nativeElement], (entries) => {
            if (entries.at(-1)?.isIntersecting) {
              this.store.showMoreOnScroll();
            }
          }),
        );
      },
    });
  }
}
