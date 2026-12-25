import type { CronCompactJob, CronJobsListResult } from "@ui/api/types.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { t } from "@ui/i18n/index.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { resolveUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import type { ConfirmDialogOptions, ConfirmDialogView } from "../../../../core/dialogs/ui-dialogs";
import { BoundAutomationCards } from "../../../../shared/session-actions/views/bound-automation-cards";

registerSessionOrganizationEnglish();

const LISTED_AUTOMATION_LIMIT = 10;

type SessionAutomationTarget = {
  key: string;
  agentId?: string;
  label?: string;
  hasAutomation?: boolean;
};

type BoundAutomationNotice = {
  action: "archive" | "delete";
  message: string;
  jobs?: readonly CronCompactJob[];
  automationCount: number;
};

function hasBoundAutomation(sessions: readonly SessionAutomationTarget[]): boolean {
  return sessions.some((session) => session.hasAutomation === true);
}

type BoundAutomationRequest = {
  action: "archive" | "delete";
  sessions: readonly SessionAutomationTarget[];
  gateway: { snapshot: ApplicationGatewaySnapshot };
  selectedAgentId?: string;
  signal?: AbortSignal;
};

export function confirmWithBoundAutomations<T>(
  request: BoundAutomationRequest,
  present: (notice: BoundAutomationNotice | null) => Promise<T>,
  confirmed: (result: T) => boolean,
): Promise<T> {
  if (!hasBoundAutomation(request.sessions)) {
    return present(null);
  }
  return readBoundAutomationNotice(request).then(async (notice) => {
    logBoundAutomationConfirm(notice, "shown");
    const result = await present(notice);
    logBoundAutomationConfirm(notice, confirmed(result) ? "confirmed" : "cancelled");
    return result;
  });
}

async function readBoundAutomationNotice(
  params: BoundAutomationRequest,
): Promise<BoundAutomationNotice> {
  const targets = params.sessions.filter((session) => session.hasAutomation === true);
  const { jobs, total } = await listBoundAutomations(params.gateway.snapshot, targets, params);
  const single = params.sessions.length === 1 ? params.sessions[0] : undefined;
  const message = t(
    params.action === "archive"
      ? single
        ? "sessionsView.automationPauseArchiveOne"
        : "sessionsView.automationPauseArchiveOther"
      : single
        ? "sessionsView.automationDeleteWarningOne"
        : "sessionsView.automationDeleteWarningOther",
    { session: single?.label ?? single?.key ?? "", count: String(targets.length) },
  );
  if (jobs.length === 0) {
    return {
      action: params.action,
      message: message + "\n\n" + t("sessionsView.automationPauseUnlisted"),
      automationCount: targets.length,
    };
  }
  return {
    action: params.action,
    message,
    jobs: jobs.slice(0, LISTED_AUTOMATION_LIMIT),
    automationCount: total,
  };
}

async function listBoundAutomations(
  snapshot: ApplicationGatewaySnapshot,
  targets: readonly SessionAutomationTarget[],
  params: { selectedAgentId?: string; signal?: AbortSignal },
): Promise<{ jobs: CronCompactJob[]; total: number }> {
  const client = snapshot.client;
  if (
    !client ||
    !canCallGatewayMethod(snapshot, "cron.list", "operator.read", { requireAdvertisement: false })
  ) {
    return { jobs: [], total: 0 };
  }
  const pages = await Promise.all(
    targets.map(async (target) => {
      const identity = resolveUiConversationIdentity(
        snapshot,
        target.key,
        target.agentId ?? params.selectedAgentId,
      );
      try {
        return await client.request<CronJobsListResult<CronCompactJob>>(
          "cron.list",
          {
            sessionKey: identity.sessionKey,
            ...(identity.agentId ? { sessionAgentId: identity.agentId } : {}),
            enabled: "enabled",
            compact: true,
            includeDeliveryPreviews: false,
            sortBy: "name",
            limit: LISTED_AUTOMATION_LIMIT,
          },
          { signal: params.signal },
        );
      } catch {
        return null;
      }
    }),
  );
  const jobs = new Map<string, CronCompactJob>();
  let unlisted = 0;
  for (const page of pages) {
    const listed = Array.isArray(page?.jobs) ? page.jobs : [];
    for (const job of listed) {
      jobs.set(job.id, job);
    }
    unlisted += Math.max(0, (page?.total ?? 0) - listed.length);
  }
  return { jobs: [...jobs.values()], total: jobs.size + unlisted };
}

export function withBoundAutomationNotice<T extends ConfirmDialogOptions>(
  options: T,
  notice: BoundAutomationNotice,
): T {
  const jobs = notice.jobs;
  return {
    ...options,
    skipPreference: undefined,
    message: options.message ? options.message + "\n\n" + notice.message : notice.message,
    ...(jobs ? { details: automationCards(jobs, notice.automationCount) } : {}),
    confirmLabel: t(
      notice.action === "archive" ? "sessionsView.archiveAnyway" : "sessionsView.deleteAnyway",
    ),
  };
}

function automationCards(jobs: readonly CronCompactJob[], total: number): ConfirmDialogView {
  return { component: BoundAutomationCards, inputs: { jobs, total } };
}

function logBoundAutomationConfirm(
  notice: BoundAutomationNotice,
  outcome: "shown" | "confirmed" | "cancelled",
) {
  console.info("[session-automation-confirm] " + notice.action + " " + outcome, {
    automations: notice.automationCount,
  });
}
