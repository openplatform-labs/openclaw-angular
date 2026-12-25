import { registerPluginConsentEnglish } from "@ui/i18n/locales/en-plugin-consent.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { TemplateAddReviewPlan } from "@ui/pages/agents-home/templates-catalog-client.ts";

registerEnglishCatalog(registerPluginConsentEnglish);
registerEnglishCatalog(registerTemplatesEnglish);

type CapabilityGrants = TemplateAddReviewPlan["pluginReviews"][number]["capabilityGrants"];

/** A package that the reader must accept before the archive is imported. */
export type TemplatePackageConsent = {
  readonly kind: "plugin" | "skill";
  readonly actionId: string;
  /** Path inside the archive, or the name on ClawHub. */
  readonly packageRef: string;
  readonly label: string;
  /** What the plugin may do. Empty for a skill. */
  readonly grants: readonly string[];
  readonly warning: string | undefined;
};

function grantSummary({ hooks, llm, subagent }: CapabilityGrants): string[] {
  const status = (enabled: boolean) =>
    t(enabled ? "pluginConsent.allowed" : "pluginConsent.blocked");
  const modelOverride = (labelKey: string, enabled: boolean) =>
    `${t(labelKey)}: ${t("pluginConsent.modelOverride", { value: status(enabled) })}`;
  const summary = [
    `${t("pluginConsent.promptInjection")}: ${status(hooks.allowPromptInjection.effective)}`,
    `${t("pluginConsent.conversationAccess")}: ${status(hooks.allowConversationAccess.effective)}`,
  ];
  if (llm?.allowModelOverride !== undefined) {
    summary.push(modelOverride("pluginConsent.modelOverrides", llm.allowModelOverride));
  }
  if (llm?.allowedModels?.length) {
    summary.push(t("pluginConsent.allowedModels", { models: llm.allowedModels.join(", ") }));
  }
  if (llm?.allowedCompletionModels?.length) {
    summary.push(
      t("pluginConsent.allowedCompletionModels", {
        models: llm.allowedCompletionModels.join(", "),
      }),
    );
  }
  if (llm?.allowAuthProfileOverride !== undefined) {
    summary.push(
      t("pluginConsent.authProfileOverride", { value: status(llm.allowAuthProfileOverride) }),
    );
  }
  if (llm?.allowAgentIdOverride !== undefined) {
    summary.push(t("pluginConsent.agentIdOverride", { value: status(llm.allowAgentIdOverride) }));
  }
  if (subagent?.allowModelOverride !== undefined) {
    summary.push(
      modelOverride("pluginConsent.subagentModelOverrides", subagent.allowModelOverride),
    );
  }
  if (subagent?.allowedModels?.length) {
    summary.push(
      `${t("pluginConsent.subagentModelOverrides")}: ${t("pluginConsent.allowedModels", { models: subagent.allowedModels.join(", ") })}`,
    );
  }
  return summary;
}

/** Plugins this import installs, and skills with a warning. */
export function templatePackageConsents(plan: TemplateAddReviewPlan): TemplatePackageConsent[] {
  const identity = (
    item:
      | TemplateAddReviewPlan["pluginReviews"][number]
      | TemplateAddReviewPlan["skillReviews"][number],
  ) => {
    const packageRef = "path" in item ? item.path : item.ref;
    const origin =
      "path" in item
        ? t("templatesCatalog.dependencyBundled")
        : t("templatesCatalog.version", { version: item.version });
    return { actionId: item.actionId, packageRef, label: `${packageRef} · ${origin}` };
  };
  return [
    ...plan.pluginReviews
      .filter((item) => item.ownerAction === "install")
      .map((item) => ({
        kind: "plugin" as const,
        ...identity(item),
        grants: [
          ...grantSummary(item.capabilityGrants),
          // One package can bring more plugins than the one it is named after.
          ...Object.entries(item.capabilityGrantsByPluginId)
            .filter(([id]) => id !== item.pluginId)
            .flatMap(([id, grants]) => grantSummary(grants).map((grant) => `${id}: ${grant}`)),
        ],
        warning: item.riskWarning,
      })),
    ...plan.skillReviews.map((item) => ({
      kind: "skill" as const,
      ...identity(item),
      grants: [],
      warning: item.riskWarning,
    })),
  ];
}
