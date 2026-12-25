import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerTemplatesEnglish);

export type ClawHubAudit = {
  release: string;
  outcome: string;
  overview: string;
  details: string;
};

/** Reads the box that ClawHub draws around an audit. Null for any other warning text. */
export function parseClawHubAudit(warning: string): ClawHubAudit | null {
  const lines = warning.trim().split(/\r?\n/u);
  if (
    !/^╭─ ClawHub Security Audit ─+╮$/u.test(lines[0] ?? "") ||
    !/^╰─+╯$/u.test(lines.at(-1) ?? "")
  ) {
    return null;
  }
  const body = lines.slice(1, -1).map((line) => /^│ (.*) │$/u.exec(line)?.[1]?.trim() ?? null);
  if (body.some((line) => line === null)) {
    return null;
  }
  const content = body.filter((line): line is string => Boolean(line));
  const release = content[0];
  const outcome = content[1]?.match(/^Outcome: (.+)$/u)?.[1];
  const overviewHeading = content[2];
  const wrappedDetails = content.at(-2) === "Details:";
  const details = wrappedDetails ? content.at(-1) : content.at(-1)?.match(/^Details: (.+)$/u)?.[1];
  const overview = content.slice(3, wrappedDetails ? -2 : -1).join(" ");
  if (!release || !outcome || overviewHeading !== "Overview:" || !overview || !details) {
    return null;
  }
  return { release, outcome, overview, details };
}

function httpUrl(value: string): string | null {
  const url = URL.parse(value);
  return url?.protocol === "http:" || url?.protocol === "https:" ? url.href : null;
}

export type TemplateTrustWarning =
  | { readonly kind: "text"; readonly text: string }
  | {
      readonly kind: "audit";
      readonly title: string;
      readonly overview: string;
      /** Open it in a new tab with rel="noopener noreferrer". Null unless it is a web address. */
      readonly detailsUrl: string | null;
    };

/** The full warning. A text that is not an audit is shown as it is, never dropped. */
export function templateTrustWarning(warning: string): TemplateTrustWarning {
  const audit = parseClawHubAudit(warning);
  if (!audit) {
    return { kind: "text", text: warning };
  }
  return {
    kind: "audit",
    title:
      audit.outcome.toLowerCase() === "review"
        ? t("templatesTrustWarning.reviewRequired")
        : `${t("templatesTrustWarning.title")}: ${audit.outcome}`,
    overview: audit.overview,
    detailsUrl: httpUrl(audit.details),
  };
}
