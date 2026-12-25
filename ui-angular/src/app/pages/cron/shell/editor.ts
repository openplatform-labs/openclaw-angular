import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { CronJob } from "@ui/api/types.ts";
import type { AgentSelectOption } from "@ui/components/agent-select-types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { listSelectableAgents, normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { AgentSelect } from "../../../shared/identity/agent-select";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { Button } from "../../../shared/ui/button";
import { type CronProps, isFormDisabled, payloadFacts } from "../cron-props";
import { CronAdvanced } from "../delivery/advanced";
import { CronConversationFields } from "../delivery/conversation-fields";
import { CronFieldRow, CronInput, CronSelect } from "../form/cron-fields";
import { type BlockingField, collectBlockingFields, focusFormField } from "../form/form-fields";
import { CronScheduleDetails, CronSuggestionLists } from "../schedule/schedule-details";
import { CronScratch } from "../scratch/scratch-view";
import { CronEnabledSwitch } from "./controls";
import { CronPromptEditor } from "./prompt";

registerEnglishCatalog(registerCronEnglish);

function blockingFields({ canManage, busy, fieldErrors, form }: CronProps): BlockingField[] {
  return canManage && !busy
    ? collectBlockingFields(fieldErrors, form, payloadFacts({ form }).deliveryMode)
    : [];
}

/** Cancel and save, and why it cannot be saved yet. */
@Component({
  selector: "app-cron-editor-actions",
  imports: [Button, CdsButton, TranslatePipe],
  template: `
    @if (reason(); as reason) {
      <div class="cron-submit-reason" aria-live="polite">{{ reason }}</div>
    }
    <cds-button
      kind="ghost"
      size="sm"
      data-test-id="cron-cancel"
      [disabled]="props().busy"
      (click)="props().busy || cancelEdit.emit()"
      >{{ "cron.form.cancel" | t }}</cds-button
    >
    @if (props().canManage) {
      <button
        appButton
        type="button"
        data-test-id="cron-submit"
        [disabled]="!props().canSubmit"
        [busy]="props().busy"
        [attr.aria-disabled]="props().busy ? 'true' : null"
        [attr.aria-label]="props().busy ? ('cron.form.saving' | t) : null"
        (click)="submit()"
      >
        {{ (props().mode === "job" ? "cron.form.saveChanges" : "cron.form.createTask") | t }}
      </button>
    }
  `,
  host: { "[class]": "'cron-editor-actions cron-editor-actions--' + props().mode" },
  styleUrl: "./editor.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronEditorActions {
  readonly props = input.required<CronProps>();
  readonly cancelEdit = output();

  protected readonly reason = computed(() => {
    const count = blockingFields(this.props()).length;
    return count > 0 && !this.props().canSubmit
      ? t(count === 1 ? "cron.form.fixFields" : "cron.form.fixFieldsPlural", {
          count: String(count),
        })
      : "";
  });

  protected submit(): void {
    const { busy, canSubmit, onSubmit } = this.props();
    if (!busy && canSubmit) onSubmit();
  }
}

/** The form of an automation, new or saved. */
@Component({
  selector: "app-cron-editor",
  imports: [
    AgentSelect,
    CronAdvanced,
    CronConversationFields,
    CronEditorActions,
    CronEnabledSwitch,
    CronFieldRow,
    CronInput,
    CronPromptEditor,
    CronScheduleDetails,
    CronScratch,
    CronSelect,
    CronSuggestionLists,
    SettingsRow,
    TranslatePipe,
  ],
  template: `
    <div class="cron-editor-layout">
      <fieldset class="cron-editor" [disabled]="formDisabled()" [attr.aria-busy]="props().busy">
        <app-cron-prompt-editor [props]="props()" [phoneLayout]="phoneLayout()" />
        <app-cron-schedule-details [props]="props()" />
      </fieldset>
      <div class="settings-group cron-editor-placement">
        @if (phoneJob(); as job) {
          <app-settings-row class="cron-editor-active" [label]="'cron.detail.active' | t">
            <app-cron-enabled-switch compact [props]="props()" [job]="job" />
          </app-settings-row>
        }
        <fieldset class="cron-editor-section" [disabled]="formDisabled()">
          @if (agent(); as agent) {
            <app-cron-field-row controlId="cron-agent" [label]="'cron.form.agentId' | t">
              <openclaw-agent-select
                triggerId="cron-agent"
                [label]="'cron.form.agentId' | t"
                [options]="agent.options"
                [value]="agent.value"
                [disabled]="formDisabled()"
                (valueChange)="chooseAgent($event)"
              />
            </app-cron-field-row>
          }
          <app-cron-select
            field="deliveryMode"
            errorKey="deliveryMode"
            [props]="props()"
            [label]="'cron.form.deliveryModeLabel' | t"
            [value]="facts().deliveryMode"
            [options]="deliveryModes()"
          />
          @if (facts().deliveryMode === "announce" && props().form.deliveryTarget !== "owner") {
            <app-cron-input
              field="deliveryTo"
              list="cron-delivery-to-suggestions"
              [props]="props()"
              [label]="'cron.form.to' | t"
              [help]="'cron.form.toHelp' | t"
              [placeholder]="'cron.form.toPlaceholder' | t"
            />
          }
          @if (facts().deliveryMode === "webhook") {
            <app-cron-input
              field="deliveryTo"
              errorKey="deliveryTo"
              list="cron-delivery-to-suggestions"
              required
              [props]="props()"
              [label]="'cron.form.webhookUrl' | t"
              [help]="'cron.form.webhookHelp' | t"
              [placeholder]="'cron.form.webhookPlaceholder' | t"
            />
          }
          <app-cron-conversation-fields [props]="props()" />
        </fieldset>
      </div>
      <fieldset class="cron-editor-section cron-editor-extra" [disabled]="formDisabled()">
        <app-cron-advanced [props]="props()" />
        @if (blocking().length > 0) {
          <div class="cron-form-status" role="status" aria-live="polite">
            <strong>{{ "cron.form.cantAddYet" | t }}</strong>
            <div class="cron-help">{{ "cron.form.fillRequired" | t }}</div>
            <ul>
              @for (field of blocking(); track field.inputId) {
                <li>
                  <button
                    type="button"
                    class="cron-form-status__link"
                    (click)="focusFormField(field.inputId)"
                  >
                    {{ field.label }}: {{ field.message | t }}
                  </button>
                </li>
              }
            </ul>
          </div>
        }
      </fieldset>
      @if (props().canManage && props().editingJob; as job) {
        <app-cron-scratch [jobId]="job.id" [gateway]="props().gateway" />
      }
    </div>
    <app-cron-suggestion-lists [props]="props()" />
    @if (props().mode === "create" && props().canManage) {
      <app-cron-editor-actions [props]="props()" (cancelEdit)="props().onClosePanel()" />
    } @else if (props().mode === "job" && phoneLayout() && props().editingJob) {
      <app-cron-editor-actions [props]="props()" (cancelEdit)="props().onCancelEdit()" />
    }
  `,
  host: { class: "cron-tab-panel__content" },
  styleUrl: "./editor.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronEditor {
  readonly props = input.required<CronProps>();
  /** The job as it is saved, or as somebody else has just handed it over. */
  readonly selectedJob = input<CronJob>();
  readonly phoneLayout = input(false, { transform: flag });

  protected readonly focusFormField = focusFormField;
  protected readonly formDisabled = computed(() => isFormDisabled(this.props()));
  protected readonly facts = computed(() => payloadFacts(this.props()));
  protected readonly blocking = computed(() => blockingFields(this.props()));
  /** On a phone the header has no room for the switch. */
  protected readonly phoneJob = computed(() =>
    this.phoneLayout() && this.props().canManage ? this.selectedJob() : undefined,
  );
  protected readonly deliveryModes = computed(() => {
    const { deliveryMode, supportsAnnounce } = this.facts();
    const announce =
      this.props().form.deliveryTarget === "owner"
        ? "cron.form.ownerTarget"
        : "cron.form.announceDefault";
    return [
      ...(deliveryMode === ""
        ? [{ value: "", label: t("cron.form.selectDeliveryMode"), disabled: true }]
        : []),
      ...(supportsAnnounce ? [{ value: "announce", label: t(announce) }] : []),
      { value: "webhook", label: t("cron.form.webhookPost") },
      { value: "none", label: t("cron.form.noneInternal") },
    ];
  });

  /** Nothing to choose with a single agent, unless the automation names another one. */
  protected readonly agent = computed(() => {
    const { agentsList: list, editingJob, form } = this.props();
    if (!list) return null;
    const stored = form.clearAgent ? "" : form.agentId.trim();
    const value = stored ? normalizeAgentId(stored) : "";
    const agents = listSelectableAgents(list.agents ?? []);
    const byId = new Map(agents.map((agent) => [normalizeAgentId(agent.id), agent]));
    const options: AgentSelectOption[] = [
      { value: "", label: t("cron.form.defaultAgent") },
      ...Array.from(byId, ([id, agent]) => ({
        value: id,
        label: normalizeAgentLabel(agent),
        agent,
      })),
    ];
    const unlisted = Boolean(value) && !byId.has(value);
    if (unlisted) {
      const system = list.agents.find((agent) => normalizeAgentId(agent.id) === value);
      options.push(
        system
          ? { value, label: normalizeAgentLabel(system), agent: system }
          : { value, label: stored, agent: { id: value }, badge: t("cron.form.agentNotFound") },
      );
    }
    return agents.length !== 1 || unlisted || editingJob?.agentId?.trim()
      ? { options, value }
      : null;
  });

  protected chooseAgent(agentId: string): void {
    this.props().onFormChange({ agentId, clearAgent: agentId === "" });
  }
}
