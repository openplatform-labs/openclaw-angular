import { t } from "@ui/lib/reactive/i18n.ts";
import { resolveScrollBehavior } from "@ui/lib/scroll-behavior.ts";
import type { CronFieldErrors, CronFieldKey, CronFormState } from "../cron-props";

export type BlockingField = {
  readonly label: string;
  /** A translation key. */
  readonly message: string;
  readonly inputId: string;
};

const FIELD_LABELS: Record<CronFieldKey, string> = {
  recentChatSource: "cron.form.recentChatSource",
  name: "cron.form.fieldName",
  eventServer: "cron.events.server",
  eventName: "cron.events.name",
  eventArguments: "cron.events.arguments",
  scheduleAt: "cron.form.runAt",
  everyAmount: "cron.form.every",
  cronExpr: "cron.form.expression",
  cronTz: "cron.form.timezoneOptional",
  staggerAmount: "cron.form.staggerWindow",
  activeHoursStart: "cron.form.activeHoursStart",
  activeHoursEnd: "cron.form.activeHoursEnd",
  activeHoursTimezone: "cron.form.timezoneOptional",
  triggerScript: "cron.form.triggerScript",
  payloadText: "cron.form.assistantTaskPrompt",
  payloadModel: "cron.form.model",
  payloadThinking: "cron.form.thinking",
  timeoutSeconds: "cron.form.timeoutSeconds",
  deliveryMode: "cron.form.deliveryModeLabel",
  deliveryDirectPolicy: "cron.form.directPolicy",
  deliveryTo: "cron.form.to",
  failureAlertAfter: "cron.form.failureAlertAfter",
  failureAlertCooldownSeconds: "cron.form.failureAlertCooldown",
};

export function errorIdForField(field: CronFieldKey): string {
  return `cron-error-${field}`;
}

export function inputIdForField(field: string): string {
  return `cron-${field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

/** What still keeps the form from being saved, in the order of the form. Tracks the locale. */
export function collectBlockingFields(
  errors: CronFieldErrors,
  form: CronFormState,
  deliveryMode: CronFormState["deliveryMode"],
): BlockingField[] {
  const labelOf = (key: string, label: string) => {
    if (key === "payloadText" && form.payloadKind === "systemEvent") {
      return "cron.form.mainTimelineMessage";
    }
    return key === "deliveryTo" && deliveryMode === "webhook" ? "cron.form.webhookUrl" : label;
  };
  const messages: Record<string, string | undefined> = errors;
  return Object.entries(FIELD_LABELS).flatMap(([key, label]) => {
    const message = messages[key];
    return message
      ? [{ label: t(labelOf(key, label)), message, inputId: inputIdForField(key) }]
      : [];
  });
}

/** The pickers of the message box have ids of their own. */
function findField(inputId: string): HTMLElement | null {
  const model = "[data-chat-model-select]";
  const pickers =
    inputId === inputIdForField("payloadThinking")
      ? ["[data-chat-thinking-select]", model]
      : inputId === inputIdForField("payloadModel")
        ? [model]
        : [];
  for (const picker of pickers) {
    const trigger = document.querySelector<HTMLElement>(`.cron-prompt__run-controls ${picker}`);
    if (trigger) return trigger;
  }
  return document.getElementById(inputId);
}

/** Opens what hides the field, brings it into view and focuses it. */
export function focusFormField(inputId: string): void {
  const field = findField(inputId);
  if (!field) return;
  const details = field.tagName === "SUMMARY" ? null : field.closest("details");
  if (details) details.open = true;
  field.scrollIntoView?.({ block: "center", behavior: resolveScrollBehavior() });
  field.focus();
}
