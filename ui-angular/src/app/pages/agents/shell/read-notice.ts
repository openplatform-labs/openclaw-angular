import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import type { AgentReadOutcome } from "@ui/lib/agents/index.ts";
import { resolveAgentSettingsReadFailure } from "@ui/lib/agents/settings-access.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { createSettledRead } from "../state/settled-read";

registerEnglishCatalog(registerSettingsEnglish);

export type AgentRead = Promise<AgentReadOutcome<unknown> | null> | null;

/**
 * Says why the newest read of an owner failed, and nothing while it runs or after a success:
 *
 *     <app-agent-read-notice [read]="page().listRead" />
 */
@Component({
  selector: "app-agent-read-notice",
  imports: [InlineAlert],
  template: `
    @if (error(); as error) {
      <app-inline-alert tone="danger">{{ error }}</app-inline-alert>
    }
  `,
  host: { "[hidden]": "error() === null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentReadNotice {
  readonly read = input.required<AgentRead>();

  private readonly outcome = createSettledRead(() => this.read());
  protected readonly error = computed(() => {
    const { value, error } = this.outcome();
    return value?.error ?? (error === undefined ? null : formatUiError(error));
  });
}

/** In place of a panel whose read failed: a missing right, or the error with a retry where it helps. */
@Component({
  selector: "app-agent-panel-failure",
  imports: [InlineAlert, RetryAction, SettingsEmpty, TranslatePipe],
  template: `
    @if (failure().state === "denied") {
      <app-settings-empty live [message]="'agents.accessRestricted' | t" />
    } @else {
      <app-inline-alert tone="danger">
        {{ message() }}
        @if (failure().retryable) {
          <app-retry-action data-alert-action (retry)="retry.emit()" />
        }
      </app-inline-alert>
    }
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentPanelFailure {
  readonly error = input.required<unknown>();
  readonly retry = output();

  protected readonly failure = computed(() => resolveAgentSettingsReadFailure(this.error()));
  protected readonly message = computed(() => formatUiError(this.error()));
}
