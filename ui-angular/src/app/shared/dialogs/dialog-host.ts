import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  InjectionToken,
  signal,
  untracked,
  type Type,
} from "@angular/core";
import type { AnyDialogRef } from "../../core/dialogs/dialog-ref";
import { DialogService } from "../../core/dialogs/dialog.service";
import { SecretRevealService } from "../../core/dialogs/secret-reveal.service";
import { I18nService } from "../../core/i18n/i18n.service";
import { ToastService } from "../../core/toasts/toast.service";

type DialogKind = AnyDialogRef["kind"] | "secret";

/** Loaded on demand, so that dialogs and Carbon stay out of the initial bundle. */
export const DIALOG_VIEWS = new InjectionToken<Record<DialogKind, () => Promise<Type<unknown>>>>(
  "DialogViews",
  {
    factory: () => ({
      confirm: () => import("./confirm-dialog").then((file) => file.ConfirmDialog),
      input: () => import("./input-dialog").then((file) => file.InputDialog),
      custom: () => import("./custom-dialog").then((file) => file.CustomDialog),
      secret: () => import("./secret-reveal-dialog").then((file) => file.SecretRevealDialog),
    }),
  },
);

/** Renders DialogService. Place it once, in the root of the app. */
@Component({
  selector: "openclaw-dialog-host",
  imports: [NgComponentOutlet],
  template: `
    @for (dialog of dialogs(); track dialog.id) {
      @if (views()[dialog.kind]; as view) {
        <ng-container [ngComponentOutlet]="view" [ngComponentOutletInputs]="{ dialog }" />
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogHost {
  private readonly load = inject(DIALOG_VIEWS);
  protected readonly dialogs = inject(DialogService).dialogs;
  protected readonly views = signal<Partial<Record<DialogKind, Type<unknown>>>>({});

  constructor() {
    effect(() => {
      for (const dialog of this.dialogs()) {
        if (!untracked(this.views)[dialog.kind]) {
          void this.prepare(dialog);
        }
      }
    });
  }

  private async prepare(dialog: AnyDialogRef): Promise<void> {
    try {
      const view = await this.load[dialog.kind]();
      this.views.update((views) => ({ ...views, [dialog.kind]: view }));
    } catch (error) {
      dialog.fail(error);
    }
  }
}

/** Renders SecretRevealService. Place it once, in the root of the app. */
@Component({
  selector: "openclaw-secret-reveal-host",
  imports: [NgComponentOutlet],
  template: `
    @if (view(); as view) {
      @for (reveal of [secrets.current()]; track reveal) {
        @if (reveal) {
          <ng-container [ngComponentOutlet]="view" [ngComponentOutletInputs]="{ reveal }" />
        }
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretRevealHost {
  private readonly load = inject(DIALOG_VIEWS).secret;
  private readonly toasts = inject(ToastService);
  private readonly i18n = inject(I18nService);
  protected readonly secrets = inject(SecretRevealService);
  protected readonly view = signal<Type<unknown> | null>(null);
  private loading = false;

  constructor() {
    effect(() => {
      if (this.secrets.current()) {
        void untracked(() => this.prepare());
      }
    });
  }

  /** The gateway sends a secret one time, so a failure keeps it and offers to try again. */
  private async prepare(): Promise<void> {
    if (this.view() || this.loading) {
      return;
    }
    this.loading = true;
    try {
      this.view.set(await this.load());
    } catch {
      const shown = new AbortController();
      this.toasts.show({
        severity: "error",
        message: this.i18n.t("lazyView.errorTitle"),
        durationMs: null,
        dismissible: false,
        signal: shown.signal,
        actionLabel: this.i18n.t("common.retry"),
        onAction: () => {
          shown.abort();
          void this.prepare();
        },
      });
    } finally {
      this.loading = false;
    }
  }
}
