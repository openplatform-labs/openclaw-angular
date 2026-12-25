import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import { promiseState } from "./promise-state";

/** The error of something that the person started, once it has failed. */
@Component({
  selector: "app-mcp-app-operation-error",
  template: `
    @if (message(); as message) {
      <p role="alert">{{ message }}</p>
    }
  `,
  styles: `
    p {
      margin: 0;
      padding-block: 4px;
      color: var(--danger);
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppOperationError {
  readonly result = input.required<Promise<unknown>>();
  private readonly outcome = promiseState(this.result);
  protected readonly message = computed(() => {
    const outcome = this.outcome();
    return outcome?.status === "error" ? formatUiError(outcome.error) : undefined;
  });
}
