import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import branch from "@carbon/icons/es/branch/16.js";
import { GATEWAY_OWNER_PROFILE_ID } from "@openclaw/gateway-protocol/schema/user-profile-constants";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { type CronProps, payloadFacts } from "../cron-props";
import { CronInput, CronSelect, CronToggleRow } from "../form/cron-fields";
import { CronStaggerRow } from "../schedule/schedule-details";
import {
  cronChannelOptions,
  CronDeliveryRows,
  CronFailureAlertRows,
  CronTriggerRows,
} from "./delivery-rows";

const ADVANCED_FIELDS = [
  "timeoutSeconds",
  "triggerScript",
  "deliveryDirectPolicy",
  "failureAlertAfter",
  "failureAlertCooldownSeconds",
  "staggerAmount",
  "cronTz",
] as const;

/** Everything of the form that most automations leave as it is. An error inside opens it. */
@Component({
  selector: "app-cron-advanced",
  imports: [
    CronDeliveryRows,
    CronFailureAlertRows,
    CronInput,
    CronSelect,
    CronStaggerRow,
    CronToggleRow,
    CronTriggerRows,
    IconDirective,
    SettingsDisclosure,
    SettingsRow,
    SettingsSection,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    <app-settings-disclosure
      class="cron-advanced"
      data-test-id="cron-advanced"
      kind="sections"
      [label]="'cron.form.advanced' | t"
      [(open)]="open"
    >
      @if (props().form.triggerEnabled) {
        <span data-row-control class="cron-trigger-summary"
          ><svg [appIcon]="branch"></svg>{{ "cron.form.triggerConfigured" | t }}</span
        >
      }

      <app-settings-section [heading]="'cron.detail.generalSection' | t">
        <app-cron-input
          field="description"
          [props]="props()"
          [label]="'cron.form.description' | t"
          [placeholder]="'cron.form.descriptionPlaceholder' | t"
        />
        @if (props().editingJob) {
          <app-cron-select
            field="ownerProfileId"
            [props]="props()"
            [label]="'cron.form.humanOwner' | t"
            [help]="ownerHelp()"
            [disabled]="!props().canManage"
            [options]="ownerOptions()"
          />
        }
        @if (props().mode === "create" && props().form.payloadKind !== "script") {
          <app-cron-toggle-row
            field="enabled"
            [props]="props()"
            [label]="'cron.form.startEnabled' | t"
          />
        }
        @if (props().form.scheduleKind === "at" || props().form.scheduleKind === "on-exit") {
          <app-cron-toggle-row
            field="deleteAfterRun"
            [props]="props()"
            [label]="'cron.form.deleteAfterRun' | t"
            [help]="'cron.form.deleteAfterRunHelp' | t"
          />
        }
      </app-settings-section>

      <app-settings-section [heading]="'cron.form.advancedTask' | t">
        @if (facts().payloadLocked) {
          <app-settings-row [label]="'cron.form.action' | t">
            <app-settings-value>{{
              (props().form.payloadKind === "script" ? "cron.form.script" : "cron.form.command") | t
            }}</app-settings-value>
          </app-settings-row>
        } @else {
          <app-cron-select
            field="payloadKind"
            [props]="props()"
            [label]="'cron.form.action' | t"
            [options]="payloadOptions()"
          />
        }
        @if (facts().isAgentTurn) {
          <app-cron-input
            field="timeoutSeconds"
            errorKey="timeoutSeconds"
            [props]="props()"
            [label]="'cron.form.timeoutSeconds' | t"
            [help]="'cron.form.timeoutHelp' | t"
            [placeholder]="'cron.form.timeoutPlaceholder' | t"
          />
          <app-cron-toggle-row
            field="payloadLightContext"
            [props]="props()"
            [label]="'cron.form.lightContext' | t"
            [help]="'cron.form.lightContextHelp' | t"
          />
        }
      </app-settings-section>

      <app-settings-section [heading]="'cron.form.advancedTiming' | t">
        <app-cron-toggle-row
          field="idleOnly"
          [props]="props()"
          [label]="'cron.form.idleOnly' | t"
          [help]="'cron.form.idleOnlyHelp' | t"
        />
        @if (props().form.scheduleKind === "cron") {
          <app-cron-input
            field="cronTz"
            errorKey="cronTz"
            list="cron-tz-suggestions"
            [props]="props()"
            [label]="'cron.form.timezoneOptional' | t"
            [help]="'cron.form.timezoneHelp' | t"
            [placeholder]="'cron.form.timezonePlaceholder' | t"
          />
          <app-cron-toggle-row
            field="scheduleExact"
            [props]="props()"
            [label]="'cron.form.exactTiming' | t"
            [help]="'cron.form.exactTimingHelp' | t"
          />
          <app-cron-stagger-row [props]="props()" />
        }
      </app-settings-section>

      @if (facts().isAgentTurn || showsTrigger()) {
        <app-settings-section [heading]="'cron.form.advancedConditions' | t">
          @if (facts().isAgentTurn) {
            <app-cron-toggle-row
              field="payloadSkipIfScratchEmpty"
              [props]="props()"
              [label]="'cron.form.skipIfScratchEmpty' | t"
              [help]="'cron.form.skipIfScratchEmptyHelp' | t"
            />
          }
          @if (showsTrigger()) {
            <app-cron-trigger-rows [props]="props()" />
          }
        </app-settings-section>
      }

      <app-settings-section [heading]="'cron.form.advancedResults' | t">
        <app-cron-delivery-rows [props]="props()" [channelOptions]="channelOptions()" />
      </app-settings-section>

      @if (facts().isAgentTurn) {
        <app-settings-section [heading]="'cron.form.failureAlerts' | t">
          <app-cron-failure-alert-rows [props]="props()" [channelOptions]="channelOptions()" />
        </app-settings-section>
      }
    </app-settings-disclosure>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .cron-trigger-summary {
      display: inline-flex;
      gap: var(--space-1);
      align-items: center;
      color: var(--muted-strong);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronAdvanced {
  readonly props = input.required<CronProps>();

  protected readonly branch = branch;
  protected readonly facts = computed(() => payloadFacts(this.props()));
  protected readonly channelOptions = computed(() => cronChannelOptions(this.props()));
  private readonly hasError = computed(() =>
    ADVANCED_FIELDS.some((field) => Boolean(this.props().fieldErrors[field])),
  );
  protected readonly open = linkedSignal<boolean, boolean>({
    source: this.hasError,
    computation: (hasError, previous) => hasError || (previous?.value ?? false),
  });
  protected readonly showsTrigger = computed(() => {
    const { form, status } = this.props();
    return form.payloadKind === "script" ? form.triggerEnabled : status !== null;
  });
  protected readonly ownerHelp = computed(() => {
    const { editingJob, form } = this.props();
    return t(
      editingJob?.enabled &&
        form.ownerProfileId === GATEWAY_OWNER_PROFILE_ID &&
        editingJob.ownerProfileId !== GATEWAY_OWNER_PROFILE_ID
        ? "cron.form.sharedTransferHelp"
        : "cron.form.humanOwnerHelp",
    );
  });
  protected readonly ownerOptions = computed(() => {
    const { form, ownerOptions } = this.props();
    return (
      ownerOptions ?? [
        {
          value: form.ownerProfileId,
          label: form.ownerProfileId || t("cron.form.ownerUnassigned"),
        },
      ]
    );
  });
  protected readonly payloadOptions = computed(() => [
    { value: "systemEvent", label: t("cron.form.systemEvent") },
    { value: "agentTurn", label: t("cron.form.agentTurn") },
  ]);
}
