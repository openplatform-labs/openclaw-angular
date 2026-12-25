import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

/**
 * Four rows that are still loading. `offset` is how far the reader had scrolled: the place stays
 * that high, so that coming back lands where they were.
 */
@Component({
  selector: "app-activity-loading-rows",
  imports: [TranslatePipe],
  template: `
    <section
      class="activity-feed__loading"
      [attr.aria-busy]="busy() || null"
      [style.min-height]="offset() > 0 ? 'calc(100dvh + ' + offset() + 'px)' : null"
    >
      @if (busy()) {
        <span class="sr-only" role="status">{{ "common.loading" | t }}</span>
      }
      @if (profile()) {
        <div class="activity-profile__loading-heading" aria-hidden="true">
          <span class="skeleton skeleton-line"></span>
        </div>
      }
      <div
        class="activity-feed__sessions"
        aria-hidden="true"
        [class.activity-feed__sessions--pinned]="!profile() && offset() > 0"
      >
        @for (row of rows; track row) {
          <div class="activity-feed__session-row">
            <div class="activity-feed__session">
              <span class="skeleton activity-feed__loading-avatar"></span>
              <div class="activity-feed__session-main">
                <div class="skeleton skeleton-line skeleton-line--medium"></div>
                <div class="skeleton skeleton-line activity-feed__loading-meta"></div>
              </div>
            </div>
            <div class="activity-feed__recap activity-feed__recap-skeleton">
              <div class="skeleton skeleton-line skeleton-line--long"></div>
              <div class="skeleton skeleton-line skeleton-line--medium"></div>
            </div>
          </div>
        }
      </div>
    </section>
  `,
  styleUrls: ["../styles/row.css", "../styles/recap.css", "../styles/loading.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityLoadingRows {
  readonly profile = input(false);
  /** False keeps the place only, while the profile itself is on its way. */
  readonly busy = input(true);
  readonly offset = input(0);
  protected readonly rows = [0, 1, 2, 3];
}
