import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { SIDEBAR_SESSION_PAGE_SIZE } from "@ui/components/app-sidebar-session-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { RenderableSessionSection, SessionListHost } from "./session-list-host";

/** Shows more or fewer rows of a section. A long list also continues when it is scrolled. */
@Component({
  selector: "app-session-pagination",
  imports: [TranslatePipe],
  template: `
    @if (more() || less()) {
      <button
        #primary
        type="button"
        class="sidebar-session-pagination__button"
        (click)="more() ? showMore() : collapse()"
      >
        {{ (more() ? "chat.selectors.loadMoreSessions" : "usage.details.collapse") | t }}
      </button>
    }
    @if (more() && less()) {
      <button
        type="button"
        class="sidebar-session-pagination__button"
        (click)="collapseFrom($event)"
      >
        {{ "usage.details.collapse" | t }}
      </button>
    }
  `,
  styleUrl: "./styles/pagination.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "sidebar-session-pagination" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionPagination {
  readonly host = input.required<SessionListHost>();
  readonly section = input.required<RenderableSessionSection>();

  private readonly end = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly primary = viewChild<ElementRef<HTMLButtonElement>>("primary");
  protected readonly more = computed(
    () => this.section().visibleRowCount < this.section().totalRowCount,
  );
  protected readonly less = computed(
    () => this.section().visibleRowCount > this.section().collapsedVisibleRowCount,
  );

  constructor() {
    effect((onCleanup) => {
      const { scroll } = this.host();
      onCleanup(scroll.subscribeScroll((delta) => untracked(() => this.scrolled(delta))));
    });
  }

  protected showMore(): void {
    const { id, visibleRowCount } = this.section();
    this.host().owner.setVisibleSessionLimit(id, visibleRowCount + SIDEBAR_SESSION_PAGE_SIZE);
  }

  protected collapse(): void {
    const { owner } = this.host();
    owner.clearSessionSelection();
    owner.resetVisibleSessionLimit(this.section().id);
  }

  /** The pressed button goes away. */
  protected collapseFrom({ currentTarget }: Event): void {
    if (currentTarget === this.end.ownerDocument.activeElement) {
      this.primary()?.nativeElement.focus({ preventScroll: true });
    }
    this.collapse();
  }

  /** Continues when the end of the section comes into view from below. */
  private scrolled(delta: number): void {
    const scroller = this.host().scroll.element();
    if (delta <= 0 || !this.section().continuesOnScroll || !this.more() || !scroller) {
      return;
    }
    const top = scroller.getBoundingClientRect().top;
    const bottom = top + scroller.clientHeight;
    const bounds = this.end.getBoundingClientRect();
    if (bounds.bottom > top && bounds.top < bottom && bounds.top + delta >= bottom) {
      this.showMore();
    }
  }
}
