import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  InjectionToken,
  input,
  untracked,
  type OnInit,
  type Type,
} from "@angular/core";
import { I18nService } from "../../core/i18n/i18n.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import {
  LazyElementStateView,
  LazyViewError,
  type LazyElementState,
} from "../../shared/ui/lazy-view-error";
import { LazyPart } from "../outlet/lazy-part";
import { ShellHostsService, type ShellModal } from "../root/shell-hosts.service";

export type SurfaceModal = Extract<ShellModal, { kind: "gateway" | "browser-sign-in" }>;

/** Loaded on demand, so that dialogs and Carbon stay out of the initial bundle. */
export const SURFACE_VIEWS = new InjectionToken<
  Record<SurfaceModal["kind"], () => Promise<Type<unknown>>>
>("SurfaceViews", {
  factory: () => ({
    gateway: () =>
      import("./gateway-confirmation-dialog").then((file) => file.GatewayConfirmationDialog),
    "browser-sign-in": () =>
      import("./browser-sign-in-dialog").then((file) => file.BrowserSignInDialogView),
  }),
});

/** One question of the shell. A card stands in for the dialog while its code loads. */
@Component({
  selector: "app-shell-surface",
  imports: [LazyElementStateView, LazyViewError, NgComponentOutlet, TranslatePipe],
  template: `
    @let state = view.state();
    @switch (state.status) {
      @case ("ready") {
        <ng-container
          [ngComponentOutlet]="state.value"
          [ngComponentOutletInputs]="{ modal: modal() }"
        />
      }
      @case ("loading") {
        <div class="card loading"><app-lazy-element-state compact [state]="loading()" /></div>
      }
      @case ("error") {
        <div class="card">
          <app-lazy-view-error
            closable
            [actionLabel]="'common.retry' | t"
            [busy]="state.retrying"
            [error]="state.error"
            [stale]="state.stale"
            [subtitle]="title()"
            (retry)="view.retry()"
            (dismiss)="hosts.dismiss(modal())"
          />
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .card {
      position: fixed;
      inset-block-start: 50%;
      inset-inline-start: 50%;
      z-index: var(--z-toast);
      width: max-content;
      max-width: min(480px, calc(100vw - 24px));
      max-height: calc(100dvh - 24px);
      overflow: auto;
      border: 1px solid var(--border-strong);
      border-radius: var(--overlay-modal-radius);
      background: var(--popover);
      box-shadow: var(--shadow-lg);
      translate: -50% -50%;
    }

    /* Code that is there at once shows no card. */
    .loading {
      padding: var(--space-4);
      animation: app-surface-in 0.2s var(--ease-out) 0.2s backwards;
    }

    @keyframes app-surface-in {
      from {
        opacity: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .loading {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellSurface implements OnInit {
  private readonly views = inject(SURFACE_VIEWS);
  private readonly i18n = inject(I18nService);
  protected readonly hosts = inject(ShellHostsService);

  readonly modal = input.required<SurfaceModal>();

  protected readonly view = new LazyPart({
    load: () => this.views[untracked(this.modal).kind](),
  });
  protected readonly title = computed(() => {
    const modal = this.modal();
    return modal.kind === "gateway"
      ? modal.confirmation.title
      : this.i18n.t("connection.browserSignIn.title");
  });
  protected readonly loading = computed<LazyElementState>(() => ({
    status: "loading",
    element: { label: this.title() },
  }));

  ngOnInit(): void {
    this.view.open();
  }
}
