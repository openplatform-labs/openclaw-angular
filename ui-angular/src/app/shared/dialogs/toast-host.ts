import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  signal,
  type Type,
} from "@angular/core";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { ToastService } from "../../core/toasts/toast.service";

/** Loaded with the first toast. */
export const TOAST_VIEW = new InjectionToken<() => Promise<Type<unknown>>>("ToastView", {
  factory: () => () => import("./toast-view").then((file) => file.ToastView),
});

/**
 * Renders ToastService. Place it once, in the shell. The toast owner in ui/src moves the element
 * into the navigation drawer or an open dialog, because those make the shell inert.
 */
@Component({
  selector: "openclaw-toast-host",
  imports: [NgComponentOutlet, TranslatePipe],
  template: `
    @if (toasts.entries().length > 0) {
      @if (view(); as view) {
        <ng-container [ngComponentOutlet]="view" />
      } @else if (failed()) {
        <div
          class="fallback"
          role="alert"
          (pointerenter)="toasts.setHovered('top-center', true)"
          (pointerleave)="toasts.setHovered('top-center', false)"
        >
          <p>{{ message() }}</p>
          <button type="button" (click)="load()">{{ "common.retry" | t }}</button>
          <button type="button" (click)="toasts.dismissAll()">{{ "common.dismiss" | t }}</button>
        </div>
      }
    }
  `,
  styles: `
    :host([popover]) {
      position: fixed;
      inset: 0;
      margin: 0;
      padding: 0;
      overflow: visible;
      border: 0;
      background: transparent;
      color: inherit;
      pointer-events: none;
    }

    /* Only for a toast whose own code and styles did not load. */
    .fallback {
      pointer-events: auto;
      position: fixed;
      top: calc(20px + var(--safe-area-top));
      left: 50%;
      z-index: var(--z-toast);
      display: flex;
      align-items: center;
      gap: var(--space-2);
      width: max-content;
      max-width: min(360px, calc(100vw - 24px));
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-xl);
      background: var(--popover);
      color: var(--text-strong);
      translate: -50% 0;
    }

    p {
      flex: 1;
      min-width: 0;
      margin: 0;
      overflow-wrap: anywhere;
      white-space: pre-line;
    }

    button {
      flex: none;
      min-height: 28px;
      padding: 0 var(--space-3);
      border: 0;
      border-radius: var(--radius-md);
      background: var(--secondary);
      color: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastHost {
  private readonly loadView = inject(TOAST_VIEW);
  private readonly i18n = inject(I18nService);
  protected readonly toasts = inject(ToastService);
  protected readonly view = signal<Type<unknown> | null>(null);
  protected readonly failed = signal(false);
  /** What the toasts would have said, so that no message is lost with the code. */
  protected readonly message = computed(() => {
    const lines = this.toasts
      .entries()
      .filter(({ active }) => active)
      .flatMap(({ options: { message, description } }) => [
        typeof message === "string" ? message : message.textContent,
        description,
      ]);
    const text = lines.filter(Boolean).join("\n");
    return formatUiExternalText(text, this.i18n.t("lazyView.errorTitle"));
  });
  private loading = false;

  constructor() {
    this.toasts.connectHost(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    effect(() => {
      if (this.toasts.entries().length > 0 && !this.view() && !this.failed()) {
        void this.load();
      }
    });
  }

  protected async load(): Promise<void> {
    if (this.loading) {
      return;
    }
    this.loading = true;
    try {
      this.view.set(await this.loadView());
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading = false;
    }
  }
}
