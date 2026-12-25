import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ConfigPageProps } from "../appearance-preferences/config-props";

registerEnglishCatalog(registerSettingsEnglish);

export type AccountPreferences = Parameters<ConfigPageProps["onWebPushSetUserPreferences"]>[0];
export type DevicePreferences = Parameters<ConfigPageProps["onWebPushSetDevicePreferences"]>[0];
export type QuietHours = AccountPreferences["quietHours"];
export type DetailLevel = AccountPreferences["detailLevel"];
export type SessionScope = NonNullable<AccountPreferences["sessionScope"]>;
export type InheritChoice = "inherit" | "on" | "off";

type Option<T extends string> = { readonly value: T; readonly label: string };

export const NOTIFICATION_CATEGORIES = [
  "approvalRequested",
  "agentFinished",
  "agentQuestion",
  "humanMentioned",
  "scheduledTaskFailed",
  "accountSecurity",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
type CategoryChoices = Partial<Record<NotificationCategory, boolean>>;

export const detailLevelOptions = (): Option<DetailLevel>[] => [
  { value: "private", label: t("configView.notifications.private") },
  { value: "identified", label: t("configView.notifications.namesOnly") },
  { value: "detailed", label: t("configView.notifications.detailed") },
];

export const sessionScopeOptions = (): Option<SessionScope>[] => [
  { value: "involving-me", label: t("configView.notifications.sessionScopeInvolvingMe") },
  { value: "all", label: t("configView.notifications.sessionScopeAll") },
];

export const inheritOptions = (inheritLabel: string): Option<InheritChoice>[] => [
  { value: "inherit", label: inheritLabel },
  { value: "on", label: t("configForm.enumOn") },
  { value: "off", label: t("configForm.enumOff") },
];

export const inheritChoice = (value: boolean | undefined): InheritChoice =>
  value === undefined ? "inherit" : value ? "on" : "off";

/** A copy with one category set, or without it when it follows the account. */
export function withCategory(
  categories: CategoryChoices | undefined,
  category: NotificationCategory,
  choice: InheritChoice,
): CategoryChoices {
  const next = { ...categories };
  if (choice === "inherit") {
    delete next[category];
  } else {
    next[category] = choice === "on";
  }
  return next;
}
