import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import type { ChannelPickerOption } from "../../../shared/select/channel-picker";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { type CronProps, isFormDisabled, payloadFacts } from "../cron-props";
import { CronFieldRow, CronInput, CronSelect, CronToggleRow } from "../form/cron-fields";
import { errorIdForField } from "../form/form-fields";

/** The channels a result can go to. "last" is the one that was used last. */
export function cronChannelOptions(
  props: Pick<CronProps, "channels" | "channelMeta" | "channelLabels">,
): ChannelPickerOption[] {
  return [
    { value: "last", label: "last", kind: "neutral" },
    ...[...new Set(props.channels.filter(Boolean))].map((value) => ({
      value,
      label:
        props.channelMeta?.find((entry) => entry.id === value)?.label ||
        props.channelLabels?.[value] ||
        value,
    })),
  ];
}

/** Where the result of a run goes, in detail. */
@Component({
  selector: "app-cron-delivery-rows",
  imports: [CronInput, CronSelect, CronToggleRow, TranslatePipe],
  template: `
    @if (facts().deliveryMode === "announce") {
      <app-cron-select
        field="deliveryChannel"
        channel
        [props]="props()"
        [label]="'cron.form.channel' | t"
        [help]="'cron.form.channelHelp' | t"
        [options]="channelOptions()"
      />
      <app-cron-select
        field="deliveryTarget"
        [props]="props()"
        [label]="'cron.form.deliveryTarget' | t"
        [help]="props().form.deliveryTarget === 'owner' ? ('cron.form.ownerTargetHelp' | t) : null"
        [options]="targetOptions()"
      />
      <app-cron-select
        field="deliveryDirectPolicy"
        errorKey="deliveryDirectPolicy"
        [props]="props()"
        [label]="'cron.form.directPolicy' | t"
        [help]="'cron.form.directPolicyHelp' | t"
        [options]="policyOptions()"
      />
      @if (facts().isAgentTurn) {
        <app-cron-input
          field="deliveryAccountId"
          list="cron-delivery-account-suggestions"
          placeholder="default"
          [props]="props()"
          [label]="'cron.form.accountId' | t"
          [help]="'cron.form.accountIdHelp' | t"
        />
      }
    }
    @if (facts().isAgentTurn) {
      <app-cron-toggle-row
        field="payloadIncludeReasoning"
        [props]="props()"
        [label]="'cron.form.includeReasoning' | t"
      />
    }
    @if (facts().deliveryMode !== "none") {
      <app-cron-toggle-row
        field="deliveryBestEffort"
        [props]="props()"
        [label]="'cron.form.bestEffortDelivery' | t"
        [help]="'cron.form.bestEffortHelp' | t"
      />
    }
    <app-cron-input
      field="sessionKey"
      [props]="props()"
      [label]="'cron.form.sessionKey' | t"
      [help]="'cron.form.sessionKeyHelp' | t"
      [placeholder]="'cron.form.sessionKeyPlaceholder' | t"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronDeliveryRows {
  readonly props = input.required<CronProps>();
  readonly channelOptions = input.required<readonly ChannelPickerOption[]>();

  protected readonly facts = computed(() => payloadFacts(this.props()));
  protected readonly targetOptions = computed(() => [
    { value: "", label: t("cron.form.channelTarget") },
    { value: "owner", label: t("cron.form.ownerTarget") },
  ]);
  protected readonly policyOptions = computed(() => [
    { value: "", label: t("cron.form.defaultPolicy") },
    { value: "allow", label: t("cron.form.allowDirect") },
    { value: "block", label: t("cron.form.blockDirect") },
  ]);
}

/** A script that decides before each run whether it is needed. */
@Component({
  selector: "app-cron-trigger-rows",
  imports: [CdsButton, CronFieldRow, CronToggleRow, SettingsRow, TranslatePipe],
  template: `
    @if (unavailable(); as reason) {
      <app-settings-row [label]="'cron.form.conditionTrigger' | t" [description]="reason | t">
        @if (props().form.triggerEnabled) {
          <cds-button
            kind="tertiary"
            size="sm"
            data-test-id="cron-clear-trigger"
            [disabled]="formDisabled()"
            (click)="props().onFormChange({ triggerEnabled: false })"
            >{{ "cron.form.clearTrigger" | t }}</cds-button
          >
        }
      </app-settings-row>
    } @else {
      <app-cron-toggle-row
        field="triggerEnabled"
        [props]="props()"
        [label]="'cron.form.conditionTrigger' | t"
        [help]="'cron.form.conditionTriggerHelp' | t"
      />
      @if (props().form.triggerEnabled) {
        <app-cron-field-row
          controlId="cron-trigger-script"
          required
          stacked
          wide
          [label]="'cron.form.triggerScript' | t"
          [help]="'cron.form.triggerScriptHelp' | t"
          [error]="props().fieldErrors.triggerScript"
          [errorId]="errorId"
        >
          <textarea
            #script
            id="cron-trigger-script"
            class="settings-input cron-trigger-script"
            rows="8"
            spellcheck="false"
            [value]="props().form.triggerScript"
            [attr.aria-invalid]="!!props().fieldErrors.triggerScript"
            [attr.aria-describedby]="props().fieldErrors.triggerScript ? errorId : null"
            (input)="props().onFormChange({ triggerScript: script.value })"
          ></textarea>
        </app-cron-field-row>
        <app-cron-toggle-row
          field="triggerOnce"
          [props]="props()"
          [label]="'cron.form.triggerOnce' | t"
          [help]="'cron.form.triggerOnceHelp' | t"
        />
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .cron-trigger-script {
      min-height: 160px;
      white-space: pre;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronTriggerRows {
  readonly props = input.required<CronProps>();

  protected readonly errorId = errorIdForField("triggerScript");
  protected readonly formDisabled = computed(() => isFormDisabled(this.props()));
  /** Why there can be no check here, as a translation key. */
  protected readonly unavailable = computed(() => {
    const { form, status } = this.props();
    if (form.payloadKind === "script") return "cron.errors.triggerScriptPayloadUnsupported";
    if (status?.triggersEnabled === true) return null;
    return form.triggerEnabled
      ? "cron.form.triggerDisabledConfigured"
      : "cron.form.triggerDisabled";
  });
}

/** Who hears about runs that keep failing. */
@Component({
  selector: "app-cron-failure-alert-rows",
  imports: [CronInput, CronSelect, TranslatePipe],
  template: `
    <app-cron-select
      field="failureAlertMode"
      [props]="props()"
      [label]="'cron.form.failureAlertSend' | t"
      [options]="modeOptions()"
    />
    @if (props().form.failureAlertMode === "custom") {
      <app-cron-input
        field="failureAlertAfter"
        errorKey="failureAlertAfter"
        [props]="props()"
        [label]="'cron.form.failureAlertAfter' | t"
        [help]="'cron.form.failureAlertAfterHelp' | t"
        [placeholder]="'cron.form.failureAlertInherit' | t"
      />
      <app-cron-input
        field="failureAlertCooldownSeconds"
        errorKey="failureAlertCooldownSeconds"
        [props]="props()"
        [label]="'cron.form.failureAlertCooldown' | t"
        [help]="'cron.form.failureAlertCooldownHelp' | t"
        [placeholder]="'cron.form.failureAlertInherit' | t"
      />
      <app-cron-select
        field="failureAlertDeliveryMode"
        [props]="props()"
        [label]="'cron.form.failureAlertMode' | t"
        [options]="deliveryOptions()"
      />
      <app-cron-select
        field="failureAlertChannel"
        channel
        [props]="props()"
        [label]="'cron.form.failureAlertChannel' | t"
        [options]="channelOptions()"
      />
      <app-cron-input
        field="failureAlertTo"
        list="cron-failure-alert-to-suggestions"
        [props]="props()"
        [label]="'cron.form.failureAlertTo' | t"
        [help]="'cron.form.failureAlertToHelp' | t"
        [placeholder]="'cron.form.failureAlertToPlaceholder' | t"
      />
      <app-cron-input
        field="failureAlertAccountId"
        [props]="props()"
        [label]="'cron.form.failureAlertAccountId' | t"
        [placeholder]="'cron.form.failureAlertAccountPlaceholder' | t"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronFailureAlertRows {
  readonly props = input.required<CronProps>();
  readonly channelOptions = input.required<readonly ChannelPickerOption[]>();

  protected readonly modeOptions = computed(() => [
    { value: "inherit", label: t("cron.form.failureAlertInherit") },
    { value: "disabled", label: t("cron.form.failureAlertDisabled") },
    { value: "custom", label: t("cron.form.failureAlertCustom") },
  ]);
  protected readonly deliveryOptions = computed(() => [
    { value: "", label: t("cron.form.failureAlertInherit") },
    { value: "announce", label: t("cron.form.failureAlertAnnounce") },
    { value: "webhook", label: t("cron.form.failureAlertWebhook") },
  ]);
}
