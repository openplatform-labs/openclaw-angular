import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
  type OnInit,
} from "@angular/core";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { TOAST_LANES } from "@ui/lib/toast.ts";
import { ToastService, type ToastEntry, type ToastLane } from "../../core/toasts/toast.service";
import { ToastNotice } from "./toast-notice";

function staysInside(event: FocusEvent): boolean {
  const { currentTarget, relatedTarget } = event;
  return (
    currentTarget instanceof Node &&
    relatedTarget instanceof Node &&
    currentTarget.contains(relatedTarget)
  );
}

/** Pauses the timers of a lane while the pointer or focus is on it. */
@Directive({
  selector: "[toastHold]",
  host: {
    "(pointerenter)": "hover($event, true)",
    "(pointerleave)": "hover($event, false)",
    "(pointerdown)": "press($event)",
    "(focusin)": "toasts.setFocused(toastHold(), true)",
    "(focusout)": "toasts.setFocused(toastHold(), staysInside($event))",
  },
})
export class ToastHold {
  readonly toastHold = input.required<ToastLane>();
  protected readonly toasts = inject(ToastService);
  protected readonly staysInside = staysInside;

  /** A finger leaves as soon as it lifts. In a lane it opens the stack instead. */
  protected hover({ pointerType }: PointerEvent, hovered: boolean): void {
    if (pointerType !== "touch" || this.toastHold() === "anchored") {
      this.toasts.setHovered(this.toastHold(), hovered);
    }
  }

  protected press({ pointerType }: PointerEvent): void {
    if (pointerType === "touch" && this.toastHold() !== "anchored") {
      this.toasts.touch(this.toastHold());
    }
  }
}

/** Tells the toast owner in ui/src which element holds a lane. */
@Directive({ selector: "[toastLane]" })
export class ToastLaneElement implements OnInit {
  readonly toastLane = input.required<ToastLane>();
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const lane = this.toastLane();
    this.toasts.setLaneElement(lane, this.element);
    this.destroyRef.onDestroy(() => this.toasts.setLaneElement(lane, undefined));
  }
}

/** The stacks at the top and the toasts that belong to an element. ToastHost loads it. */
@Component({
  selector: "openclaw-toast-view",
  imports: [ToastHold, ToastLaneElement, ToastNotice],
  template: `
    <div class="app-toast-lanes">
      @for (lane of stacks; track lane) {
        @let open = toasts.openLanes().includes(lane);
        <div
          class="app-toast-lane"
          [class]="'app-toast-lane--' + lane"
          [attr.data-open]="open ? '' : null"
          [toastLane]="lane"
          [toastHold]="lane"
        >
          @for (entry of toasts.lanes()[lane]; track entry.id) {
            <openclaw-toast-notice
              [options]="entry.options"
              [lane]="lane"
              [active]="entry.active"
              [depth]="entry.depth"
              [open]="open"
              [dismissible]="entry.options.dismissible !== false"
              (dismiss)="close(entry)"
              (run)="run(entry, $event)"
            />
          }
        </div>
      }
    </div>
    <div class="app-toast-anchored" toastLane="anchored">
      @for (entry of toasts.lanes().anchored; track entry.id) {
        <openclaw-toast-notice
          toastHold="anchored"
          lane="anchored"
          [options]="entry.options"
          [active]="entry.active"
          [depth]="entry.depth"
          [open]="false"
          [dismissible]="entry.options.dismissible !== false"
          (dismiss)="close(entry)"
          (run)="run(entry, $event)"
          (transitionend)="finishExit(entry, $event)"
        />
      }
    </div>
  `,
  styleUrls: ["./toast-view.css", "./toast-stack.css"],
  // The place of the lanes depends on the shell and on the drawer around the host.
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents", "(focusin)": "rememberOrigin($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastView {
  protected readonly toasts = inject(ToastService);
  protected readonly stacks = TOAST_LANES;
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** What had the focus before the toasts. */
  private origin: HTMLElement | null = null;
  /** The toast with the focus that was closed. */
  private leaving: Element | null = null;

  constructor() {
    afterRenderEffect(() => {
      this.toasts.entries();
      this.passFocusOn();
    });
    // The last toast takes the whole view with it.
    inject(DestroyRef).onDestroy(() => queueMicrotask(() => this.passFocusOn()));
  }

  protected rememberOrigin({ relatedTarget }: FocusEvent): void {
    if (relatedTarget instanceof HTMLElement && !this.element.contains(relatedTarget)) {
      this.origin = relatedTarget;
    }
  }

  protected close(entry: ToastEntry): void {
    this.leaving = this.focused();
    this.toasts.dismiss(entry);
  }

  protected run(entry: ToastEntry, event: MouseEvent): void {
    this.leaving = this.focused();
    this.toasts.runAction(entry, event);
  }

  protected finishExit(entry: ToastEntry, event: TransitionEvent): void {
    if (event.target === event.currentTarget && event.propertyName === "opacity") {
      this.toasts.exitFinished(entry);
    }
  }

  private focused(): Element | null {
    const toast = document.activeElement?.closest(".app-toast") ?? null;
    return this.element.contains(toast) ? toast : null;
  }

  /** To the next toast, or back to the page. An action may have moved it already. */
  private passFocusOn(): void {
    const { leaving } = this;
    if (!leaving || (leaving.isConnected && leaving.matches('[data-active="true"]'))) {
      return;
    }
    this.leaving = null;
    const { activeElement, body } = document;
    if (activeElement && activeElement !== body && !leaving.contains(activeElement)) {
      return;
    }
    const next = this.element.querySelector<HTMLElement>(
      '.app-toast[data-active="true"]:not([inert]) > .app-toast__dismiss',
    );
    const target = next?.isConnected ? next : this.origin;
    if (target?.isConnected) {
      focusProgrammatically(target, { preventScroll: true });
    }
  }
}
