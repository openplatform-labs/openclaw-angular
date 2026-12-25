import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  viewChild,
  ElementRef,
} from "@angular/core";
import renew from "@carbon/icons/es/renew/24.js";
import warning from "@carbon/icons/es/warning--alt/24.js";
import { I18nService } from "../../core/i18n/i18n.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";
import { Button } from "./button";
import { ErrorDetails } from "./error-details";
import { LoadingState } from "./loading-state";
import { Spinner } from "./spinner";

let instances = 0;

/** A whole panel that has nothing to show but an error. The content are its buttons. */
@Component({
  selector: "app-panel-error-state",
  imports: [ErrorDetails, IconDirective],
  template: `
    <svg [appIcon]="stale() ? renew : warning"></svg>
    <div class="heading">{{ heading() }}</div>
    <div class="subtitle" [id]="subtitleId">{{ subtitle() }}</div>
    <app-error-details [error]="detail()" />
    <div class="actions"><ng-content /></div>
  `,
  host: {
    "[attr.role]": "role()",
    "[class.inline]": "inline()",
    "[class.stale]": "stale()",
  },
  styles: `
    :host {
      display: grid;
      gap: 8px;
      align-content: center;
      justify-items: center;
      max-width: 440px;
      margin: auto;
      padding: 48px 24px;
      text-align: center;
    }

    :host(.inline) {
      margin: 16px auto;
      padding: 24px;
    }

    svg {
      margin-block-end: 4px;
      color: var(--cds-support-error);
    }

    :host(.stale) svg {
      color: var(--muted);
    }

    .heading {
      color: var(--text-strong);
      font-size: var(--control-ui-text-lg);
      font-weight: 600;
    }

    .subtitle {
      max-width: 40ch;
      color: var(--muted);
      font-size: var(--control-ui-text-md);
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: center;
      margin-block-start: 8px;

      &:empty {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelErrorState {
  readonly heading = input.required<string>();
  readonly subtitle = input.required<string>();
  /** Any error. Its text appears behind "Show details". */
  readonly detail = input<unknown>();
  readonly inline = input(false, { transform: flag });
  readonly role = input<"alert" | "status">("alert");
  /** Nothing is broken: the page is older than the gateway and has to be loaded again. */
  readonly stale = input(false, { transform: flag });
  /** For `aria-describedby` on a button that only says "Retry". */
  readonly subtitleId = `app-panel-error-${(instances += 1)}`;
  protected readonly renew = renew;
  protected readonly warning = warning;
}

/**
 * A part of the app could not be loaded or drawn. It needs nothing that is not loaded yet.
 *
 *     <app-lazy-view-error [error]="error()" [stale]="stale()" (retry)="reload()" />
 */
@Component({
  selector: "app-lazy-view-error",
  imports: [Button, PanelErrorState, TranslatePipe],
  template: `
    <app-panel-error-state
      #panel
      [heading]="(stale() ? 'lazyView.staleTitle' : 'lazyView.errorTitle') | t"
      [subtitle]="shownSubtitle()"
      [detail]="hideDetail() ? undefined : error()"
      [inline]="inline()"
      [stale]="stale()"
    >
      @if (closable()) {
        <button appButton type="button" kind="secondary" size="md" (click)="dismiss.emit()">
          {{ "common.close" | t }}
        </button>
      }
      <button
        #retryButton
        appButton
        type="button"
        size="md"
        [attr.aria-describedby]="panel.subtitleId"
        [busy]="busy()"
        (click)="retry.emit()"
      >
        {{ actionLabel() ?? ((stale() ? "common.reload" : "lazyView.retry") | t) }}
      </button>
    </app-panel-error-state>
  `,
  styles: `
    :host {
      display: grid;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LazyViewError {
  private readonly i18n = inject(I18nService);

  readonly error = input.required<unknown>();
  readonly stale = input(false, { transform: flag });
  /** What could not be loaded, for example the name of the panel. */
  readonly subtitle = input<string>();
  readonly actionLabel = input<string>();
  readonly inline = input(false, { transform: flag });
  readonly hideDetail = input(false, { transform: flag });
  readonly busy = input(false, { transform: flag });
  /** Shows the close button, which sends `(dismiss)`. */
  readonly closable = input(false, { transform: flag });
  readonly retry = output();
  readonly dismiss = output();

  protected readonly shownSubtitle = computed(
    () =>
      this.subtitle() ??
      this.i18n.t(this.stale() ? "lazyView.staleSubtitle" : "lazyView.genericSubtitle"),
  );
  private readonly retryButton = viewChild.required("retryButton", {
    read: ElementRef<HTMLButtonElement>,
  });

  focusRetry(): void {
    this.retryButton().nativeElement.focus();
  }
}

export type LazyElementState =
  | { status: "loading"; element: { label: string } }
  | { status: "error"; element: { label: string }; error: unknown; stale: boolean };

/** The content of a panel or a dialog while its code loads, and when that failed. */
@Component({
  selector: "app-lazy-element-state",
  imports: [LazyViewError, LoadingState, Spinner, TranslatePipe],
  template: `
    @if (failed(); as failed) {
      <app-lazy-view-error
        closable
        [actionLabel]="'common.retry' | t"
        [error]="failed.error"
        [stale]="failed.stale"
        [subtitle]="failed.element.label"
        (retry)="retry.emit()"
        (dismiss)="dismiss.emit()"
      />
    } @else if (compact()) {
      <div class="loading" role="status">
        <app-spinner [size]="16" />
        {{ "common.loading" | t }}
      </div>
    } @else {
      <app-loading-state />
    }
  `,
  styles: `
    :host {
      display: grid;
      min-width: 0;
    }

    .loading {
      display: flex;
      gap: 10px;
      align-items: center;
      color: var(--muted);
      font-size: var(--control-ui-text-md);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LazyElementStateView {
  readonly state = input.required<LazyElementState>();
  /** One line instead of the outline of a page, for a dialog that shows its title already. */
  readonly compact = input(false, { transform: flag });
  readonly retry = output();
  readonly dismiss = output();
  protected readonly failed = computed(() => {
    const state = this.state();
    return state.status === "error" ? state : undefined;
  });
}

/** The gateway is there, the agent is not yet. */
@Component({
  selector: "app-agent-startup-state",
  imports: [Spinner, TranslatePipe],
  template: `
    <app-spinner [size]="16" />
    <div>{{ "agentStartup.title" | t }}</div>
    <div>{{ "agentStartup.description" | t }}</div>
  `,
  host: { role: "status", "aria-live": "polite" },
  styles: `
    :host {
      display: grid;
      gap: 8px;
      justify-items: center;
      margin: auto;
      padding: 32px 24px;
      color: var(--muted);
      font-size: var(--control-ui-text-md);
      line-height: 1.5;
      text-align: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentStartupState {}
