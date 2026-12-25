import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { Spinner } from "../ui/spinner";

let instances = 0;

/**
 * What a list says instead of options, or below them: that they are loading, why they are missing, or
 * that none matches. Each has the height of one row, so the list keeps its size from one to the next.
 */
@Component({
  selector: "app-picker-state",
  imports: [IconDirective, Spinner, TranslatePipe],
  template: `
    <span role="status" [id]="id">
      @switch (state()) {
        @case ("loading") {
          <app-spinner [size]="14" />
          {{ "common.loading" | t }}
        }
        @case ("error") {
          <svg [appIcon]="warning"></svg>
          {{ error() }}
        }
        @case ("empty") {
          {{ emptyText() ?? ("common.pickerNoMatches" | t) }}
        }
      }
    </span>
    @if (state() === "error") {
      <button
        type="button"
        [attr.aria-describedby]="id"
        (mousedown)="$event.preventDefault()"
        (click)="retry.emit()"
      >
        {{ retryLabel() ?? ("common.retry" | t) }}
      </button>
    }
  `,
  host: { "[attr.data-state]": "state()" },
  styles: `
    :host {
      flex: none;
    }

    :host([data-state]) {
      display: flex;
      gap: 8px;
      align-items: center;
      min-height: var(--menu-item-height);
      padding-inline: 8px;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.4;
    }

    :host([data-state="error"]) {
      color: var(--danger);
    }

    span {
      display: flex;
      flex: 1;
      gap: 8px;
      align-items: center;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    svg {
      flex: none;
      width: 14px;
      height: 14px;
    }

    button {
      flex: none;
      min-height: 24px;
      margin-inline-end: -4px;
      padding: 0 8px;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--link);
      font: inherit;
      font-weight: var(--control-ui-font-weight-semibold);
    }

    button:hover {
      background: var(--cds-background-hover);
    }

    button:focus-visible {
      outline-offset: -2px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickerState {
  readonly state = input.required<"loading" | "error" | "empty" | undefined>();
  readonly error = input<string>();
  readonly emptyText = input<string>();
  /** By default "Retry". */
  readonly retryLabel = input<string>();
  readonly retry = output();

  protected readonly id = `app-picker-state-${(instances += 1)}`;
  protected readonly warning = iconData.alertTriangle;
}

/** Stands in for a list whose code did not arrive. Only a reload of the page can fetch it again. */
@Component({
  selector: "app-picker-load-error",
  imports: [PickerState, TranslatePipe],
  template: `
    <app-picker-state
      state="error"
      [error]="'lazyView.staleSubtitle' | t"
      [retryLabel]="'common.reload' | t"
      (retry)="reload()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PickerLoadError {
  private readonly destroyRef = inject(DestroyRef);

  protected reload(): void {
    void retryStaleChunkReloadWhenReachable({ canReload: () => !this.destroyRef.destroyed });
  }
}
