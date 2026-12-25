import { NgComponentOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
  type Type,
} from "@angular/core";
import { bootComposerElement, finishBootFrame } from "@ui/app/boot-composer.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { LazyViewError } from "../../shared/ui/lazy-view-error";
import { ConnectingSplash } from "../../shared/ui/loading-state";
import type { LazyPart } from "../outlet/lazy-part";
import { SplashSidebar } from "../sidebar/frame/splash-sidebar";
import { ShellRootService } from "./shell-root.service";
import { opensChat } from "./splash";

/**
 * A component that fills the window and whose code loads with it, such as the shell:
 *
 *     protected readonly shell = new LazyPart({ load: async () => (await import(…)).AppShell });
 *     <app-root-part [part]="shell" />
 */
@Component({
  selector: "app-root-part",
  imports: [ConnectingSplash, LazyViewError, NgComponentOutlet, SplashSidebar],
  template: `
    @let state = part().state();
    @if (state.status === "ready") {
      <ng-container [ngComponentOutlet]="state.value" />
    } @else if (state.status !== "error") {
      <app-connecting-splash [composer]="composer" [status]="root.startupStatus() ?? undefined">
        <app-splash-sidebar splashSidebar />
      </app-connecting-splash>
    } @else if (draft()) {
      <!-- The person began to write while the app started, and has to get at the text. -->
      <app-connecting-splash composer hasContent [status]="failureTitle()">
        <app-splash-sidebar splashSidebar />
        <app-lazy-view-error
          [busy]="state.retrying"
          [error]="state.error"
          [stale]="state.stale"
          [subtitle]="draftHint()"
          (retry)="part().retry()"
        />
      </app-connecting-splash>
    } @else {
      <div class="page" tabindex="-1" [attr.role]="nested() ? null : 'main'">
        <app-lazy-view-error
          [busy]="state.retrying"
          [error]="state.error"
          [stale]="state.stale"
          (retry)="part().retry()"
        />
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .page {
      display: grid;
      height: 100%;
      overflow: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RootPart {
  private readonly i18n = inject(I18nService);
  protected readonly root = inject(ShellRootService);
  protected readonly composer = opensChat();

  readonly part = input.required<LazyPart<Type<unknown>>>();
  /** It is part of a main region already. */
  readonly nested = input(false, { transform: booleanAttribute });

  private readonly failure = computed(() => {
    const state = this.part().state();
    return state.status === "error" ? state : null;
  });
  protected readonly draft = computed(() => this.failure() !== null && !!bootComposerElement());
  protected readonly failureTitle = computed(() =>
    this.i18n.t(this.failure()?.stale ? "lazyView.staleTitle" : "lazyView.errorTitle"),
  );
  /** Only a reload would lose the draft. */
  protected readonly draftHint = computed(() =>
    this.failure()?.stale ? this.i18n.t("lazyView.bootDraftRecovery") : undefined,
  );

  constructor() {
    effect(() => {
      const part = this.part();
      untracked(() => part.open());
    });
    effect(() => {
      if (this.failure()) {
        finishBootFrame();
      }
    });
  }
}
