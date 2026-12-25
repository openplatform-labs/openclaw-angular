import { computed, type Signal } from "@angular/core";
import type { TemplateDraftReviewItem } from "@openclaw/gateway-protocol";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { templateImportFacts } from "@ui/pages/agents-home/template-import-facts.ts";
import type { TemplateAddReviewPlan } from "@ui/pages/agents-home/templates-catalog-client.ts";
import type { TemplatePackagePreviewReader } from "../creator/template-item-details";
import {
  createTemplateReviewCard,
  type TemplateReviewCard,
  type TemplateReviewData,
} from "../creator/template-review-card";
import { templatePackageConsents, type TemplatePackageConsent } from "./template-package-consent";

registerEnglishCatalog(registerTemplatesEnglish);

type ImportFacts = ReturnType<typeof templateImportFacts>;

function serverDetail({ proposed, headers }: ImportFacts["mcpServers"][number]): string {
  return JSON.stringify({
    transport: proposed?.transport,
    command: proposed?.command,
    args: proposed?.arguments,
    // Only the names of variables: the archive never holds their values.
    env:
      proposed?.environment &&
      Object.fromEntries(
        proposed.environment.map(({ name, sourceName }) => [name, `\${${sourceName}}`]),
      ),
    url: proposed?.url,
    ...headers,
    urlDigest: proposed?.urlDigest,
    queryParameterNames: proposed?.queryParameterNames,
    auth: proposed?.authentication,
    toolFilter: proposed?.toolFilter,
    timeout: proposed?.timeout,
    connectTimeout: proposed?.connectTimeout,
  });
}

function scheduleItem(
  { id, name, proposed }: ImportFacts["schedules"][number],
  hasMissingHeaders: boolean,
): TemplateDraftReviewItem[] {
  if (!proposed) {
    return [];
  }
  const { schedule } = proposed;
  return [
    {
      id: `automation:${id}`,
      kind: "automation",
      label: name,
      detail: JSON.stringify(proposed),
      included: true,
      ...("cron" in schedule
        ? {
            automation: {
              message: proposed.message,
              schedule,
              session: proposed.session,
              // The gateway keeps schedules paused until every server has its headers.
              enabled: proposed.enabled && !hasMissingHeaders,
            },
          }
        : {}),
    },
  ];
}

/** The plan of an archive in the form of a reviewed draft. */
export function templateImportReviewData(plan: TemplateAddReviewPlan): TemplateReviewData {
  const facts = templateImportFacts(plan);
  return {
    displayName: facts.name,
    description: facts.description,
    files: plan.reviewFiles,
    items: [
      ...facts.skills.map((skill): TemplateDraftReviewItem => {
        const bundled = skill.source === "bundled";
        return {
          id: `skill:${bundled ? skill.path : skill.ref}`,
          kind: "skill",
          label: bundled ? skill.name : skill.ref,
          detail: bundled ? t("templatesCatalog.dependencyBundled") : skill.version,
          included: true,
          requirement: skill,
        };
      }),
      ...plan.pluginReviews.map((plugin): TemplateDraftReviewItem => ({
        id: plugin.actionId,
        kind: "plugin",
        label: plugin.pluginId,
        detail:
          plugin.source === "bundled" ? t("templatesCatalog.dependencyBundled") : plugin.version,
        included: true,
        requirement: plugin,
      })),
      ...facts.mcpServers.map((server): TemplateDraftReviewItem => ({
        id: `mcp:${server.id}`,
        kind: "mcp",
        label: server.id,
        detail: serverDetail(server),
        included: true,
      })),
      ...facts.schedules.flatMap((job) => scheduleItem(job, facts.hasMissingHeaders)),
    ],
  };
}

export type TemplateImportReview = {
  readonly card: TemplateReviewCard;
  /** Package name and version. Null when the archive does not declare them. */
  readonly byline: Signal<string | null>;
  /** Grants and warnings of the open item, shown under its details. */
  readonly consents: Signal<readonly TemplatePackageConsent[]>;
};

/** The review of an uploaded archive. Needs an injection context. */
export function createTemplateImportReview(options: {
  plan: () => TemplateAddReviewPlan;
  readPackagePreview: TemplatePackagePreviewReader;
}): TemplateImportReview {
  const review = computed(() => templateImportReviewData(options.plan()));
  const consents = computed(() => templatePackageConsents(options.plan()));
  const card = createTemplateReviewCard({
    review,
    readPackagePreview: options.readPackagePreview,
  });
  return {
    card,
    byline: computed(() => {
      const source = options.plan().manifestDisclosure?.source;
      return source
        ? `${source.packageName} · ${t("templatesCatalog.importVersion", { version: source.version })}`
        : null;
    }),
    consents: computed(() => {
      const item = card.item();
      if (!item) {
        return [];
      }
      const { requirement } = item;
      const packageRef = requirement?.source === "bundled" ? requirement.path : requirement?.ref;
      return consents().filter(
        (consent) =>
          consent.kind === item.kind &&
          (item.kind === "plugin"
            ? consent.actionId === item.id
            : packageRef !== undefined && consent.packageRef === packageRef),
      );
    }),
  };
}
