import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { UsagePageStore } from "../state/usage-page.store";
import { SessionDetail } from "./session-detail";
import { SessionReveal } from "./session-reveal";
import { SessionsCard } from "./sessions-card";

/** The sessions of the report and, for a single selected one, its details. */
@Component({
  selector: "app-usage-sessions-grid",
  imports: [SessionDetail, SessionsCard, TranslatePipe],
  providers: [SessionReveal],
  template: `
    <app-usage-sessions-card />
    @if (session(); as session) {
      <aside
        #detail
        class="usage-session-detail-column"
        [attr.aria-label]="'usage.sessions.details' | t"
      >
        <app-usage-session-detail [session]="session" (close)="closeDetail()" />
      </aside>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
      align-items: start;
    }

    .usage-session-detail-column {
      min-width: 0;
      scroll-margin-top: var(--space-3);
    }
  `,
  host: { class: "usage-grid" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionsGrid {
  private readonly store = inject(UsagePageStore);
  private readonly reveal = inject(SessionReveal);
  private readonly detail = viewChild<ElementRef<HTMLElement>>("detail");
  protected readonly session = this.store.report.detailSession;
  private readonly sessionKey = computed(() => this.session()?.key);

  constructor() {
    afterRenderEffect(() => {
      const detail = this.detail()?.nativeElement;
      if (detail) {
        this.reveal.bindDetail(detail);
      }
    });
    afterRenderEffect(() => {
      const key = this.sessionKey();
      untracked(() => this.reveal.settle(key));
    });
  }

  protected closeDetail(): void {
    this.reveal.closing();
    this.store.clearSessions();
  }
}
