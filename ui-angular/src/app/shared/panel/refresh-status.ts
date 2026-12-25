import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { PanelRefreshStatus as RefreshStatus } from "@ui/components/panel-refresh-status-state.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { InlineAlert } from "../ui/inline-alert";

/**
 * Says that a panel could not be loaded, or shows old data. While the gateway is away it says
 * nothing, because the page does already:
 *
 *     <app-panel-refresh-status [status]="status()" />
 */
@Component({
  selector: "app-panel-refresh-status",
  imports: [InlineAlert, TranslatePipe],
  template: `
    @if (!status().awaitingGateway && (error() || status().stale)) {
      <app-inline-alert [tone]="error() ? 'danger' : 'warning'">
        @if (error()) {
          <span>{{ error() }}</span>
        }
        @if (status().stale) {
          <strong>{{ "common.staleData" | t }}</strong>
        }
      </app-inline-alert>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    :host(:empty) {
      display: none;
    }

    strong {
      display: block;
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelRefreshStatus {
  readonly status = input.required<RefreshStatus>();
  /** Another text than the error of the status. */
  readonly errorMessage = input<string>();

  protected readonly error = computed(() => {
    const error = this.errorMessage() ?? this.status().error;
    return error ? formatUiError(error) : "";
  });
}
