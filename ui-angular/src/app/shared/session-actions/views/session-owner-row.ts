import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { sessionOwnerInitials, type SessionOwnerOption } from "@ui/lib/session-owner.ts";
import { SessionOwnerAvatar } from "../../identity/session-owner-chip";

/** A person or an agent in a list. The picture loads once the row is about to be seen. */
@Component({
  selector: "app-session-owner-row",
  imports: [SessionOwnerAvatar],
  template: `
    <span class="session-menu__avatar" aria-hidden="true">
      @if (nearby()) {
        <openclaw-session-owner-avatar [owner]="owner()" />
      } @else {
        <span class="session-menu__initials">{{ initials() }}</span>
      }
    </span>
    <span class="session-menu__text">{{ label() }}</span>
  `,
  styles: `
    app-session-owner-row {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;

      > .session-menu__text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    .session-menu__avatar {
      display: inline-flex;
      flex: none;
    }

    .session-menu__avatar,
    .session-menu__avatar .viewer-avatar {
      width: 24px;
      height: 24px;
      font-size: 10px;
    }

    .session-menu__initials {
      display: grid;
      place-items: center;
      width: 100%;
      height: 100%;
      border-radius: var(--radius-full);
      background: var(--secondary);
      color: var(--secondary-foreground);
      font-weight: 700;
      letter-spacing: -0.02em;
    }
  `,
  // The avatar is another component's, and a menu needs it larger.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionOwnerRow {
  readonly owner = input.required<SessionOwnerOption>();
  readonly label = input.required<string>();

  protected readonly nearby = signal(typeof IntersectionObserver === "undefined");
  protected readonly initials = computed(() => sessionOwnerInitials(this.owner()));

  constructor() {
    if (this.nearby()) {
      return;
    }
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // `scrollMargin` counts from the edge of the list; it is newer than the DOM types.
    const options: IntersectionObserverInit & { scrollMargin: string } = {
      scrollMargin: "64px 0px",
    };
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        this.nearby.set(true);
      }
    }, options);
    afterNextRender(() => observer.observe(host));
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
}
