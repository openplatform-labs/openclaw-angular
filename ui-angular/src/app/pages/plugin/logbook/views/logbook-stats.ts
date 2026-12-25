import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { LogbookTimelinePayload } from "@ui/pages/plugin/logbook-types.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { categoryHue, injectLogbookFormat } from "./logbook-format";

const CATEGORY_LIMIT = 6;
const APP_LIMIT = 5;

/** Where the time of the day went. Only for a day with time in it. */
@Component({
  selector: "app-logbook-stats",
  imports: [TranslatePipe],
  template: `
    <section class="logbook-side__card">
      <h2 class="card-title">{{ "logbook.stats.title" | t }}</h2>
      <div>
        <div class="logbook-stats__focus-bar" aria-hidden="true">
          <div class="logbook-stats__focus-fill" [style.width.%]="focus()"></div>
        </div>
        <div class="logbook-stats__focus-legend">
          <span>{{ "logbook.stats.focus" | t: { pct: "" + focus() } }}</span>
          <span>{{
            "logbook.stats.tracked" | t: { duration: format.duration(stats().trackedMs) }
          }}</span>
        </div>
      </div>
      <div class="logbook-stats__categories">
        @for (entry of categories(); track $index) {
          <div class="logbook-stats__category" [style.--logbook-hue]="entry.hue">
            <span class="logbook-stats__category-name" [attr.title]="entry.category">{{
              entry.category
            }}</span>
            <span class="logbook-stats__category-bar" aria-hidden="true"
              ><span class="logbook-stats__category-fill" [style.width.%]="entry.width"></span
            ></span>
            <span class="logbook-stats__category-time">{{ format.duration(entry.ms) }}</span>
          </div>
        }
      </div>
      @if (apps().length > 0) {
        <div class="logbook-stats__apps">
          @for (app of apps(); track $index) {
            <!-- Cut at its start, because the end of a domain tells more. -->
            <span class="logbook-stats__app" dir="rtl" [attr.title]="app.domain"
              ><bdi>{{ app.domain }}</bdi></span
            >
          }
        </div>
      }
    </section>
  `,
  styleUrls: ["./side-card.css", "./logbook-stats.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogbookStats {
  readonly stats = input.required<LogbookTimelinePayload["stats"]>();

  protected readonly format = injectLogbookFormat();
  protected readonly focus = computed(() => {
    const { trackedMs, distractionMs } = this.stats();
    return Math.round((Math.max(0, trackedMs - distractionMs) / trackedMs) * 100);
  });
  protected readonly categories = computed(() => {
    const { categories } = this.stats();
    const longest = categories[0]?.ms ?? 1;
    return categories.slice(0, CATEGORY_LIMIT).map(({ category, ms }) => ({
      category,
      ms,
      hue: categoryHue(category),
      width: Math.max(6, Math.round((ms / longest) * 100)),
    }));
  });
  protected readonly apps = computed(() => this.stats().apps.slice(0, APP_LIMIT));
}
