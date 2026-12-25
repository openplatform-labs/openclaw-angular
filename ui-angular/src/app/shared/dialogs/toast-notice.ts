import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import success from "@carbon/icons/es/checkmark--outline/20.js";
import progress from "@carbon/icons/es/circle-dash/20.js";
import close from "@carbon/icons/es/close/16.js";
import info from "@carbon/icons/es/information/20.js";
import warning from "@carbon/icons/es/warning--alt/20.js";
import error from "@carbon/icons/es/warning/20.js";
import {
  resolveToastAnchorRect,
  TOAST_VISIBLE_LIMIT,
  type ToastLane,
  type ToastOptions,
  type ToastSeverity,
} from "@ui/lib/toast.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { toastCopy, toastHasAction, toastLiveRegion } from "../../core/toasts/toast-copy";
import { IconDirective, type CarbonIcon } from "../carbon/icon.directive";

const ICONS: Record<ToastSeverity, CarbonIcon> = { success, info, warning, error, progress };
const INTERACTIVE = "a, button, input, select, textarea, summary";
const SWIPE_DISTANCE = 40;

/**
 * One notice. ToastService's toasts use it, and so do errors that stay in a page:
 *
 *     <openclaw-toast-notice [options]="{ message, severity: 'error' }" (dismiss)="clear()">
 *       <button toastAction class="app-toast__action" ...>...</button>
 *       <p>More below the message</p>
 *     </openclaw-toast-notice>
 */
@Component({
  selector: "openclaw-toast-notice",
  imports: [IconDirective, TranslatePipe],
  template: `
    @let toast = options();
    @if (avatarText(); as text) {
      <span class="app-toast__avatar" aria-hidden="true"
        ><span>{{ text }}</span></span
      >
    } @else if (icon(); as icon) {
      <span class="app-toast__icon" aria-hidden="true"><svg [appIcon]="icon"></svg></span>
    }
    <div #content class="app-toast__content">
      <div #body class="app-toast__body">
        <span #message class="app-toast__message"></span>
        @if (copy().description; as description) {
          <span class="app-toast__description">{{ description }}</span>
        }
        <ng-content />
      </div>
      <ng-content select="[toastAction]" />
      @if (hasAction()) {
        @if (toast.actionHref; as href) {
          <a
            #action
            class="app-toast__action"
            [class.app-toast__action--primary]="toast.actionPrimary"
            [href]="href"
            (click)="run.emit($event)"
            (auxclick)="run.emit($event)"
            (contextmenu)="run.emit($event)"
            >{{ toast.actionLabel }}</a
          >
        } @else {
          <button
            #action
            type="button"
            class="app-toast__action"
            [class.app-toast__action--primary]="toast.actionPrimary"
            (click)="run.emit($event)"
          >
            {{ toast.actionLabel }}
          </button>
        }
      }
    </div>
    @if (dismissible()) {
      <button
        type="button"
        class="app-toast__dismiss"
        [attr.aria-label]="dismissLabel() ?? ('common.dismiss' | t)"
        (click)="dismiss.emit()"
      >
        <svg [appIcon]="closeIcon"></svg>
      </button>
    }
  `,
  styleUrls: ["./toast-notice.css", "./toast-notice-icon.css"],
  // The lanes style the card by its place, and pages style the notices they show.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "app-toast",
    tabindex: "-1",
    "aria-atomic": "true",
    "[class]": "severityClass()",
    "[class.app-toast--anchored]": "anchor() !== null",
    "[class.app-toast--avatar]": "avatarText() !== null",
    "[class.app-toast--action]": "hasAction()",
    "[class.app-toast--single-row]": "!copy().description && singleRow()",
    "[style.--app-toast-anchor-center.px]": "anchor()?.center",
    "[style.--app-toast-anchor-top.px]": "anchor()?.top",
    "[style.--app-toast-anchor-width.px]": "anchor()?.width",
    "[attr.data-active]": "active()",
    "[attr.data-depth]": "depth()",
    "[attr.inert]": 'behindOthers() ? "" : null',
    "[attr.role]": "live().role",
    "[attr.aria-live]": "live().live",
    "(keydown.escape)": "escape($event)",
    "(touchstart)": "startSwipe($event)",
    "(touchmove)": "swipe($event)",
    "(touchend)": "endSwipe($event)",
    "(touchcancel)": "touch = undefined",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastNotice {
  readonly options = input.required<ToastOptions>();
  readonly lane = input<ToastLane>();
  /** False while the toast animates out. */
  readonly active = input(true);
  readonly depth = input<number>();
  /** False while the stack is closed, which shows only its first toasts. */
  readonly open = input(true);
  readonly dismissible = input(true, { transform: booleanAttribute });
  readonly dismissLabel = input<string>();
  readonly dismiss = output();
  /** The action of `options`. A link also reports auxclick and contextmenu. */
  readonly run = output<MouseEvent>();

  protected readonly closeIcon = close;
  protected readonly copy = computed(() => toastCopy(this.options()));
  protected readonly live = computed(() => toastLiveRegion(this.options()));
  protected readonly hasAction = computed(() => toastHasAction(this.options()));
  protected readonly icon = computed(() => {
    const { severity } = this.options();
    return severity ? ICONS[severity] : null;
  });
  protected readonly avatarText = computed(() => {
    const { avatar } = this.options();
    return avatar ? avatar.textAvatar || [...(avatar.name ?? avatar.id)][0]?.toUpperCase() : null;
  });
  protected readonly severityClass = computed(() => {
    const { severity } = this.options();
    return severity ? `app-toast--${severity}` : "";
  });
  protected readonly anchor = computed(() => {
    const rect = this.lane() === "anchored" ? resolveToastAnchorRect(this.options().anchor) : null;
    return rect && { center: rect.left + rect.width / 2, top: rect.top, width: rect.width };
  });
  protected readonly behindOthers = computed(
    () => !this.open() && (this.depth() ?? 0) >= TOAST_VISIBLE_LIMIT,
  );
  protected readonly singleRow = signal(false);
  protected touch: Touch | undefined;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");
  private readonly message = viewChild.required<ElementRef<HTMLElement>>("message");
  private readonly action = viewChild<ElementRef<HTMLElement>>("action");

  constructor() {
    // Not in the template: the message can be a DOM node that the caller built.
    afterRenderEffect(() => {
      this.message().nativeElement.replaceChildren(this.copy().title);
    });
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.content().nativeElement);
      observer.observe(this.message().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
      this.measure();
    });
  }

  protected escape(event: Event): void {
    if (this.dismissible()) {
      // Otherwise the dialog that shows the toast would close as well.
      event.preventDefault();
      event.stopPropagation();
      this.dismiss.emit();
    }
  }

  protected startSwipe(event: TouchEvent): void {
    this.touch = undefined;
    const { target } = event;
    if (
      !this.dismissible() ||
      !this.active() ||
      event.touches.length !== 1 ||
      !(target instanceof Element) ||
      target.closest(INTERACTIVE) ||
      this.scrolls(target)
    ) {
      return;
    }
    this.touch = event.touches[0];
  }

  protected swipe(event: TouchEvent): void {
    const { touch } = this;
    const current = event.touches[0];
    if (!touch || !current) {
      return;
    }
    if (event.touches.length !== 1 || !event.cancelable) {
      this.touch = undefined;
    } else if (isUpward(touch, current, 9)) {
      event.preventDefault();
    }
  }

  protected endSwipe(event: TouchEvent): void {
    const { touch } = this;
    const end = event.changedTouches[0];
    this.touch = undefined;
    if (touch && end?.identifier === touch.identifier && this.active()) {
      if (isUpward(touch, end, SWIPE_DISTANCE)) {
        event.preventDefault();
        this.dismiss.emit();
      }
    }
  }

  private scrolls(target: Element): boolean {
    for (
      let element: Element | null = target;
      element && element !== this.host;
      element = element.parentElement
    ) {
      if (
        element.scrollHeight > element.clientHeight &&
        /^(auto|scroll)$/u.test(getComputedStyle(element).overflowY)
      ) {
        return true;
      }
    }
    return false;
  }

  /** Whether message and action share one line, which then needs less space around it. */
  private measure(): void {
    const message = this.message().nativeElement;
    const body = this.body().nativeElement;
    const action = this.action()?.nativeElement;
    const height = message.offsetHeight;
    this.singleRow.set(
      height > 0 &&
        body.childElementCount === 1 &&
        height <= Number.parseFloat(getComputedStyle(message).lineHeight) + 1 &&
        (!action || action.offsetTop < body.offsetTop + body.offsetHeight),
    );
  }
}

function isUpward(start: Touch, end: Touch, distance: number): boolean {
  const up = start.clientY - end.clientY;
  return up >= distance && up > Math.abs(end.clientX - start.clientX);
}
