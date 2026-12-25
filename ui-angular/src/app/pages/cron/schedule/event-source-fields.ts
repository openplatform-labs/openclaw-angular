import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatMs } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { JsonView } from "../../../shared/content-views/json-view";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { type CronProps, isFormDisabled } from "../cron-props";
import { CronFieldRow, CronSelect } from "../form/cron-fields";
import { errorIdForField } from "../form/form-fields";

/** The event of an MCP server that starts the automation, and how its subscription is doing. */
@Component({
  selector: "app-cron-event-source-fields",
  imports: [
    CdsButton,
    CronFieldRow,
    CronSelect,
    InlineAlert,
    JsonView,
    SettingsDisclosure,
    TranslatePipe,
  ],
  template: `
    @if (props().form.eventSource !== "mcp-events") {
      <p class="cron-event-note">
        {{ "cron.events.readOnlySource" | t: { source: props().form.eventSource } }}
      </p>
    } @else if (available(); as source) {
      <app-cron-select
        field="eventServer"
        errorKey="eventServer"
        [props]="props()"
        [label]="'cron.events.server' | t"
        [help]="'cron.events.serverHelp' | t"
        [options]="serverOptions()"
      />
      @if (source.servers !== null && servers().length === 0) {
        <p class="cron-event-note">{{ "cron.events.noServers" | t }}</p>
      }
      <app-cron-select
        field="eventName"
        errorKey="eventName"
        required
        [props]="props()"
        [label]="'cron.events.name' | t"
        [help]="definition()?.description"
        [disabled]="source.loading || !props().form.eventServer"
        [options]="eventOptions()"
      />
      <div class="cron-event-actions">
        <cds-button
          kind="tertiary"
          size="sm"
          data-test-id="cron-events-refresh"
          [disabled]="source.loading || formDisabled()"
          (click)="source.onRefresh()"
          >{{ "cron.events.refresh" | t }}</cds-button
        >
        @if (source.loading || (source.servers === null && !source.serversError)) {
          <span role="status">{{ "cron.events.loading" | t }}</span>
        } @else if (!source.error && props().form.eventServer && source.events.length === 0) {
          <span>{{ "cron.events.noEvents" | t }}</span>
        }
      </div>
      @if (source.serversError) {
        <app-inline-alert tone="danger" class="cron-event-alert">{{
          source.serversError
        }}</app-inline-alert>
      }
      @if (source.error; as error) {
        <app-inline-alert tone="danger" class="cron-event-alert" role="none">
          <div role="alert">{{ error.message }}</div>
          @if (error.detail) {
            <details>
              <summary>{{ "common.showDetails" | t }}</summary>
              <div class="cron-help">{{ error.detail }}</div>
            </details>
          }
        </app-inline-alert>
      }
      <app-cron-field-row
        controlId="cron-event-arguments"
        stacked
        wide
        [label]="'cron.events.arguments' | t"
        [help]="'cron.events.argumentsHelp' | t"
        [error]="props().fieldErrors.eventArguments"
        [errorId]="argumentsErrorId"
      >
        <textarea
          #eventArguments
          id="cron-event-arguments"
          class="settings-input mono"
          rows="5"
          [value]="props().form.eventArguments"
          [attr.aria-invalid]="!!props().fieldErrors.eventArguments"
          [attr.aria-describedby]="props().fieldErrors.eventArguments ? argumentsErrorId : null"
          (input)="props().onFormChange({ eventArguments: eventArguments.value })"
        ></textarea>
      </app-cron-field-row>
      @if (definition(); as definition) {
        <app-settings-disclosure kind="quiet" [label]="'cron.events.schema' | t">
          <app-json-view [value]="definition.inputSchema" />
        </app-settings-disclosure>
      }
      @if (props().editingJob; as job) {
        <div class="cron-event-status" data-test-id="cron-event-status" role="status">
          <strong>{{ "cron.events.subscription" | t }}</strong>
          @if (!job.enabled) {
            {{ "cron.events.paused" | t }}
          } @else {
            @for (subscription of subscriptions(); track $index) {
              <span>{{ subscription.status }}</span>
              @if (subscription.lastError) {
                <span class="cron-event-problem">{{ subscription.lastError }}</span>
              }
              @if (subscription.truncated) {
                <span class="cron-event-problem">{{ "cron.events.gap" | t }}</span>
              }
              @if (subscription.retryAt) {
                <span>{{ "cron.events.retryAt" | t: { at: subscription.retryAt } }}</span>
              }
            } @empty {
              {{ (source.loading ? "cron.events.loading" : "cron.events.pending") | t }}
            }
          }
        </div>
      }
      @if (source.statusError) {
        <app-inline-alert tone="danger" class="cron-event-alert">{{
          source.statusError
        }}</app-inline-alert>
      }
    } @else {
      <app-inline-alert tone="warning" class="cron-event-alert">{{
        "cron.events.unavailable" | t
      }}</app-inline-alert>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .cron-event-note,
    .cron-event-actions,
    .cron-event-status {
      margin: 0;
      padding: var(--space-2) var(--space-4);
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.45;
    }

    .cron-event-actions,
    .cron-event-status {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
    }

    .cron-event-status {
      padding-block-end: var(--space-3);

      strong {
        color: var(--text-strong);
        font-weight: 600;
      }
    }

    .cron-event-alert {
      display: block;
      margin: var(--space-2) var(--space-4);
    }

    .cron-event-problem {
      color: var(--cds-text-error);
      overflow-wrap: anywhere;
    }

    app-json-view {
      display: block;
      padding: 0 var(--space-4) var(--space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronEventSourceFields {
  readonly props = input.required<CronProps>();

  protected readonly argumentsErrorId = errorIdForField("eventArguments");
  /** A disabled fieldset does not reach the button of Carbon. */
  protected readonly formDisabled = computed(() => isFormDisabled(this.props()));
  protected readonly available = computed(() => {
    const source = this.props().eventSource;
    return source?.available ? source : null;
  });
  protected readonly definition = computed(() => {
    const { eventSource, form } = this.props();
    return eventSource?.events.find((event) => event.name === form.eventName);
  });
  protected readonly servers = computed(() => {
    const { eventSource, form } = this.props();
    return [...new Set([...(eventSource?.servers ?? []), form.eventServer].filter(Boolean))];
  });
  protected readonly serverOptions = computed(() => [
    { value: "", label: t("cron.events.chooseServer") },
    ...this.servers().map((value) => ({ value, label: value })),
  ]);
  protected readonly eventOptions = computed(() => {
    const { eventSource, form } = this.props();
    const names = (eventSource?.events ?? []).map((event) => event.name);
    if (form.eventName && !this.definition()) names.push(form.eventName);
    return [
      { value: "", label: t("cron.events.chooseEvent") },
      ...names.map((value) => ({ value, label: value })),
    ];
  });
  protected readonly subscriptions = computed(() =>
    (this.props().eventSource?.subscriptions ?? []).map((subscription) => ({
      ...subscription,
      lastError: subscription.lastError && formatUiExternalText(subscription.lastError),
      retryAt: subscription.nextAttemptAt && formatMs(subscription.nextAttemptAt),
    })),
  );
}
