import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { writeSidebarSectionDragData } from "@ui/lib/sessions/drag.ts";
import type { SessionListOwner } from "./session-list-host";

const DRAG_EXEMPT_CONTROL = ".sidebar-session-group-actions";
const DRAG_BLOCKED = "data-section-drag-blocked";

export type SessionSectionStatus = { label: string; expanded: boolean; title?: string };

/**
 * The heading of a section, which moves the section when it is dragged. Its buttons are the
 * content. With `status` the `[sectionStatus]` content shows at the end, as a button that also
 * opens and closes the section:
 *
 *     <app-session-section-header [sectionId]="id" [organizer]="host().owner.sessionOrganizer"
 *         [draggable]="movable()" [status]="status()" (statusToggle)="toggle()">
 *       <button class="sidebar-session-group-toggle">...</button>
 *       <span sectionStatus class="session-run-spinner"></span>
 *     </app-session-section-header>
 */
@Component({
  selector: "app-session-section-header",
  template: `
    <ng-content />
    @if (status(); as status) {
      <button
        type="button"
        class="sidebar-session-group-status"
        tabindex="-1"
        [attr.aria-label]="status.label"
        [attr.aria-expanded]="status.expanded"
        [attr.title]="status.title"
        (click)="statusToggle.emit()"
      >
        <ng-content select="[sectionStatus]" />
      </button>
    }
  `,
  styleUrl: "./styles/section-header.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-recent-sessions__head",
    "[class.sidebar-recent-sessions__head--draggable]": "draggable()",
    "[attr.draggable]": "draggable()",
    "(mousedown)": "press($event)",
    "(mouseup)": "release()",
    "(dragstart)": "startDrag($event)",
    "(dragend)": "endDrag()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSectionHeader {
  readonly sectionId = input.required<string>();
  readonly organizer =
    input.required<
      Pick<
        SessionListOwner["sessionOrganizer"],
        "finishSidebarSectionDrag" | "sectionHeaders" | "startSidebarSectionDrag"
      >
    >();
  readonly status = input<SessionSectionStatus | null>();
  readonly draggable = input(false, { transform: booleanAttribute });
  readonly statusToggle = output();

  private readonly header = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    effect((onCleanup) => {
      const sectionId = this.sectionId();
      const { sectionHeaders } = this.organizer();
      untracked(() => sectionHeaders.set(sectionId, this.header));
      onCleanup(() => {
        if (sectionHeaders.get(sectionId) === this.header) {
          sectionHeaders.delete(sectionId);
        }
      });
    });
  }

  // A drag that starts on an action reports the header as its target, so the press decides.
  protected press(event: Event): void {
    this.header.toggleAttribute(DRAG_BLOCKED, startsOnAction(event));
  }

  protected release(): void {
    this.header.removeAttribute(DRAG_BLOCKED);
  }

  protected startDrag(event: DragEvent): void {
    const blocked = startsOnAction(event) || this.header.hasAttribute(DRAG_BLOCKED);
    if (!this.draggable()) {
      event.preventDefault();
      return;
    }
    this.release();
    if (blocked) {
      event.preventDefault();
    } else if (event.dataTransfer) {
      writeSidebarSectionDragData(event.dataTransfer, this.sectionId());
      this.organizer().startSidebarSectionDrag(this.sectionId());
    }
  }

  protected endDrag(): void {
    this.release();
    this.organizer().finishSidebarSectionDrag();
  }
}

function startsOnAction({ target }: Event): boolean {
  return target instanceof Element && target.closest(DRAG_EXEMPT_CONTROL) !== null;
}
