import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  contentChild,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from "@angular/core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { createMediaQuerySource } from "../../../shared/content/platform";

type DisclosureState = {
  readonly open: boolean;
  readonly active: boolean;
  readonly instant: boolean;
};

/**
 * Opens and closes its content with a change of height, and draws it only once it was open:
 *
 *     <app-file-disclosure variant="folder" [open]="expanded()" [active]="shown()" [instant]="byKey()">
 *       <ng-template>…</ng-template>
 *     </app-file-disclosure>
 *
 * Closed content goes away after the movement. Source: file-disclosure.tsx.
 */
@Component({
  selector: "app-file-disclosure",
  imports: [NgTemplateOutlet],
  template: `
    <div #content>
      @if (open() || present()) {
        <ng-container [ngTemplateOutlet]="body()" />
      }
    </div>
  `,
  host: {
    "[class.workspace-desktop__disclosure]": 'variant() === "folder"',
    "[class.session-diff__disclosure]": 'variant() === "review"',
    "[inert]": "!open() || !active()",
    "[attr.aria-hidden]": "!open()",
  },
  styles: `
    :host {
      display: block;
    }

    :host([hidden]) {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileDisclosure {
  /** A folder also fades. A review also follows a change of its open content. */
  readonly variant = input.required<"folder" | "review">();
  readonly open = input.required<boolean>();
  /** False while the list around it is hidden. Then nothing moves, and nothing gets the focus. */
  readonly active = input(true);
  /** Without movement, for the keyboard and for a change from outside. */
  readonly instant = input(true);

  protected readonly body = contentChild.required(TemplateRef);
  /** The content is in the document, also while it closes. */
  protected readonly present = signal(false);

  private readonly shell = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly reducedMotion = createMediaQuerySource("(prefers-reduced-motion: reduce)");
  private animation: Animation | undefined;
  private current: DisclosureState = { open: false, active: false, instant: true };
  private isRendered = false;
  /** Where the running or the last movement ends. */
  private height = 0;

  constructor() {
    afterRenderEffect({
      read: () => {
        const next = { open: this.open(), active: this.active(), instant: this.instant() };
        untracked(() => this.apply(next));
      },
    });
    createResizeObserver(
      () => [this.content().nativeElement],
      () => scheduleLayout(this, () => this.follow()),
    );
    this.reducedMotion.subscribe((isReduced) => {
      if (isReduced) {
        this.finish();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      cancelLayout(this);
      this.animation?.cancel();
    });
  }

  private apply(next: DisclosureState): void {
    const isClosed = this.shell.hidden || (!this.current.open && !this.animation);
    const from = isClosed ? 0 : this.shell.getBoundingClientRect().height;
    const opacity = isClosed ? 0 : Number(getComputedStyle(this.shell).opacity);
    this.current = next;
    this.shell.hidden = false;
    this.move(from, next.open ? this.contentHeight() : 0, opacity);
    this.isRendered = true;
  }

  /** The content has another size. */
  private follow(): (() => void) | undefined {
    const { open, active } = this.current;
    const isMoving = this.animation !== undefined;
    const to = this.contentHeight();
    if (!open || to === this.height || (this.variant() === "folder" ? !isMoving : !active)) {
      return undefined;
    }
    const from = isMoving ? this.shell.getBoundingClientRect().height : this.height;
    const opacity = isMoving ? Number(getComputedStyle(this.shell).opacity) : 1;
    return () => this.move(from, to, opacity);
  }

  private move(from: number, to: number, opacity: number): void {
    this.animation?.cancel();
    this.animation = undefined;
    this.height = to;
    const { open, active, instant } = this.current;
    if (!this.isRendered || !active || instant || this.reducedMotion.read() || from === to) {
      this.finish();
      return;
    }
    this.present.set(true);
    this.shell.style.height = `${to}px`;
    this.shell.style.overflow = "clip";
    const start = { height: `${from}px` };
    const end = { height: `${to}px` };
    const animation =
      this.variant() === "folder"
        ? this.shell.animate(
            [
              { ...start, opacity },
              { ...end, opacity: open ? 1 : 0 },
            ],
            {
              duration: 200,
              easing:
                getComputedStyle(this.shell).getPropertyValue("--ease-out").trim() || "ease-out",
            },
          )
        : this.shell.animate([start, end], {
            duration: 240,
            easing: "cubic-bezier(0.4, 0, 0.2, 1)",
          });
    this.animation = animation;
    animation.onfinish = () => this.finish();
  }

  private finish(): void {
    this.animation?.cancel();
    this.animation = undefined;
    this.shell.hidden = !this.current.open;
    this.shell.style.height = "";
    this.shell.style.overflow = "";
    this.present.set(this.current.open);
  }

  private contentHeight(): number {
    return this.content().nativeElement.getBoundingClientRect().height;
  }
}
