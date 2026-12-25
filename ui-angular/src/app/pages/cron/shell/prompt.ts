import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import edit from "@carbon/icons/es/edit/16.js";
import settings from "@carbon/icons/es/settings/16.js";
import time from "@carbon/icons/es/time/16.js";
import type { CronJob } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { registerPreferencesEnglish } from "@ui/i18n/locales/en-preferences.ts";
import { jobToForm } from "@ui/lib/cron/form.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MarkdownView } from "../../../shared/content-views/markdown-view";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { type CronFieldKey, type CronProps, payloadFacts } from "../cron-props";
import { CronModelPickers } from "../delivery/model-pickers";
import { errorIdForField, inputIdForField } from "../form/form-fields";
import {
  CronScheduleControls,
  CronTrayErrors,
  TRAY_SCHEDULE_FIELDS,
} from "../schedule/schedule-controls";
import { describeJobSchedule, describeScriptCopy } from "./job-status";
import { CronPayloadCode } from "./payload-code";

registerEnglishCatalog(registerCronEnglish);
registerEnglishCatalog(registerPreferencesEnglish);

const TRAY_FIELDS: readonly CronFieldKey[] = [
  ...TRAY_SCHEDULE_FIELDS,
  "payloadModel",
  "payloadThinking",
];

/** The task: its name, what the agent is told, and below it when and with what model. */
@Component({
  selector: "app-cron-prompt-editor",
  imports: [
    CronModelPickers,
    CronPayloadCode,
    CronScheduleControls,
    CronTrayErrors,
    MarkdownView,
    SettingsDisclosure,
    TranslatePipe,
  ],
  template: `
    <div class="cron-prompt__sheet">
      @if (showsName()) {
        <textarea
          class="cron-prompt__name"
          rows="1"
          [id]="nameId"
          [value]="props().form.name"
          [attr.aria-label]="'cron.form.fieldName' | t"
          [attr.placeholder]="props().editingJob?.name ?? ('cron.form.namePlaceholder' | t)"
          (keydown)="keepOneLine($event)"
          (input)="changeName($event)"
        ></textarea>
      }
      @if (facts().payloadLocked) {
        <app-cron-payload-code
          codeId="cron-payload-text"
          [form]="props().form"
          [label]="promptLabel()"
        />
        <div class="cron-help cron-prompt__note">{{ promptHelp() }}</div>
      } @else {
        <textarea
          id="cron-payload-text"
          class="cron-prompt__text"
          rows="3"
          aria-required="true"
          [value]="props().form.payloadText"
          [attr.aria-label]="promptLabel()"
          [attr.placeholder]="'cron.form.promptPlaceholder' | t"
          [attr.aria-invalid]="error() ? 'true' : 'false'"
          [attr.aria-describedby]="'cron-payload-text-help' + (error() ? ' ' + errorId : '')"
          (input)="changePrompt($event)"
        ></textarea>
        <span id="cron-payload-text-help" class="sr-only">{{ promptHelp() }}</span>
      }
      @if (facts().isAgentTurn && props().form.payloadText.trim()) {
        <app-settings-disclosure
          class="cron-prompt__preview"
          kind="quiet"
          [label]="'cron.form.promptPreview' | t"
          [(open)]="previewOpen"
        >
          @if (previewOpen()) {
            <div
              class="cron-prompt-preview"
              role="region"
              tabindex="0"
              [attr.aria-label]="'cron.form.promptPreview' | t"
            >
              <app-markdown-view [source]="props().form.payloadText" />
            </div>
          }
        </app-settings-disclosure>
      }
      @if (error(); as error) {
        <div class="cron-help cron-error" role="alert" [id]="errorId">{{ error | t }}</div>
      }
    </div>
    <div class="cron-prompt__tray">
      <div class="cron-prompt__controls">
        <app-cron-schedule-controls [props]="props()" [phoneLayout]="phoneLayout()" />
        @if (facts().isAgentTurn) {
          <app-cron-model-pickers [props]="props()" />
        }
      </div>
    </div>
    <app-cron-tray-errors [fieldErrors]="props().fieldErrors" [fields]="trayFields" />
  `,
  host: { class: "cron-prompt cron-prompt--editing" },
  styleUrl: "./prompt.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronPromptEditor {
  readonly props = input.required<CronProps>();
  readonly phoneLayout = input(false, { transform: flag });

  protected readonly nameId = inputIdForField("name");
  protected readonly errorId = errorIdForField("payloadText");
  protected readonly trayFields = TRAY_FIELDS;
  protected readonly previewOpen = signal(false);
  protected readonly facts = computed(() => payloadFacts(this.props()));
  protected readonly error = computed(() => this.props().fieldErrors.payloadText);
  /** A new automation gets its name from its task. */
  protected readonly showsName = computed(() => {
    const { canManage, cloning, mode } = this.props();
    return (mode === "job" && canManage) || cloning;
  });
  protected readonly promptLabel = computed(() => {
    const { payloadKind, payloadLocked } = this.props().form;
    if (payloadLocked) {
      return t(payloadKind === "script" ? "cron.form.script" : "cron.form.command");
    }
    return t(
      payloadKind === "systemEvent"
        ? "cron.form.mainTimelineMessage"
        : "cron.form.assistantTaskPrompt",
    );
  });
  protected readonly promptHelp = computed(() => {
    const { cloning, editingJob, form, ownerOptions } = this.props();
    if (!form.payloadLocked) {
      return t(
        form.payloadKind === "systemEvent"
          ? "cron.form.systemEventHelp"
          : "cron.form.agentTurnHelp",
      );
    }
    if (cloning) return t("cron.form.scriptCopyHelp");
    return describeScriptCopy(editingJob, ownerOptions) ?? t("cron.form.readOnlyPayloadHelp");
  });

  protected keepOneLine(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.isComposing) event.preventDefault();
  }

  protected changeName({ target }: Event): void {
    if (!(target instanceof HTMLTextAreaElement)) return;
    const name = target.value.replace(/[\r\n]+/g, "");
    // The form does not change when only a line break was pasted.
    if (name !== target.value) target.value = name;
    this.props().onFormChange({ name });
  }

  protected changePrompt({ target }: Event): void {
    if (target instanceof HTMLTextAreaElement) {
      this.props().onFormChange({ payloadText: target.value });
    }
  }
}

/** The task as it is saved, with the way to change it. */
@Component({
  selector: "app-cron-saved-prompt",
  imports: [CdsButton, CronPayloadCode, IconDirective, TranslatePipe],
  template: `
    <div class="cron-prompt__sheet">
      @if (saved().payloadLocked) {
        <app-cron-payload-code [form]="saved()" [label]="codeLabel()" />
      } @else {
        <div
          class="cron-prompt__saved-text"
          tabindex="0"
          role="region"
          [attr.aria-label]="'cron.form.promptPreview' | t"
          [textContent]="saved().payloadText"
        ></div>
      }
      @if (note(); as note) {
        <div class="cron-help cron-prompt__note">{{ note }}</div>
      }
    </div>
    <div class="cron-prompt__tray">
      <div class="cron-prompt__controls">
        <span class="cron-prompt__clock" aria-hidden="true"><svg [appIcon]="time"></svg></span>
        <span class="cron-prompt__facts">{{ facts() }}</span>
        <cds-button
          class="cron-prompt__edit"
          kind="ghost"
          size="sm"
          data-test-id="cron-edit"
          (click)="props().onOpenJobSettings(job())"
          ><span>{{
            (props().canManage ? "cron.detail.edit" : "cron.detail.settingsTab") | t
          }}</span
          ><svg slot="icon" [appIcon]="props().canManage ? edit : settings"></svg
        ></cds-button>
      </div>
    </div>
  `,
  host: { class: "cron-prompt cron-prompt--saved", "data-test-id": "cron-saved-prompt" },
  styleUrl: "./prompt.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronSavedPrompt {
  readonly props =
    input.required<Pick<CronProps, "canManage" | "form" | "onOpenJobSettings" | "ownerOptions">>();
  readonly job = input.required<CronJob>();

  protected readonly edit = edit;
  protected readonly settings = settings;
  protected readonly time = time;
  protected readonly saved = computed(() => jobToForm(this.job(), this.props().form));
  protected readonly note = computed(() =>
    describeScriptCopy(this.job(), this.props().ownerOptions),
  );
  protected readonly codeLabel = computed(() =>
    t(this.saved().payloadKind === "script" ? "cron.form.script" : "cron.form.command"),
  );
  protected readonly facts = computed(() => {
    const { deliveryMode, payloadKind, payloadModel } = this.saved();
    const delivery = {
      announce: "cron.form.announceDefault",
      webhook: "cron.form.webhookPost",
      none: "cron.form.noneInternal",
      "": undefined,
    }[deliveryMode];
    return [
      describeJobSchedule(this.job()),
      payloadKind === "agentTurn" ? payloadModel || t("quickSettings.model.default") : undefined,
      delivery && t(delivery),
    ]
      .filter(Boolean)
      .join(" · ");
  });
}
