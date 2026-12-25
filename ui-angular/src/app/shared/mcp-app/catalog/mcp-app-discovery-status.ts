import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../carbon/carbon-element";
import { Button } from "../../ui/button";
import { promiseState } from "../promise-state";

registerEnglishCatalog(registerMcpAppEnglish);

/** A line about the search for apps: that it runs, why it failed, or that there are none. */
@Component({
  selector: "app-mcp-app-discovery-status",
  imports: [Button, TranslatePipe],
  template: `
    @let state = outcome();
    @if (!state || state.status === "pending") {
      <p role="status">{{ "mcpApp.loading" | t }}</p>
    } @else if (state.status === "error") {
      <p role="alert">{{ message() }}</p>
      @if (retryable()) {
        <button
          appButton
          type="button"
          kind="tertiary"
          [disabled]="retryDisabled()"
          (click)="retry.emit()"
        >
          {{ "mcpApp.retry" | t }}
        </button>
      }
    } @else if (emptyMessage(); as empty) {
      <p [attr.role]="emptyRole()">{{ empty }}</p>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    p {
      margin: 0;
      color: var(--muted);
      overflow-wrap: anywhere;

      &[role="alert"] {
        color: var(--danger);
      }
    }

    button {
      align-self: flex-start;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppDiscoveryStatus {
  readonly request = input.required<{ readonly promise: Promise<void> } | undefined>();
  /** Shown when the search has ended. Leave it out when apps were found. */
  readonly emptyMessage = input<string>();
  readonly emptyRole = input<"alert">();
  /** Offers to search again, which sends `(retry)`. */
  readonly retryable = input(false, { transform: flag });
  readonly retryDisabled = input(false, { transform: flag });
  readonly retry = output();

  protected readonly outcome = promiseState(() => this.request()?.promise);
  protected readonly message = computed(() => {
    const outcome = this.outcome();
    return outcome?.status === "error" ? formatUiError(outcome.error) : "";
  });
}
