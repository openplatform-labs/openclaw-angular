import type {
  ApprovalGetResult,
  ApprovalHistoryResult,
  ApprovalResolveResult,
  ExecApprovalGrantsListResult,
  ExecApprovalGrantsRevokeResult,
  QuestionGetResult,
  QuestionResolveResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  DAY,
  HOUR,
  isRecord,
  MINUTE,
  type Params,
  Refusal,
  strings,
  text,
  type World,
} from "./kit.ts";

type Resolved = ApprovalHistoryResult["items"][number];
type Pending = Extract<ApprovalGetResult["approval"], { status: "pending" }>;
type Question = QuestionGetResult["question"];

/** Decided approvals, standing grants, and the pages of one approval or question. */
export function approvalAnswers({ now, prepared }: World): Answers {
  const request = (id: string, commandText: string, askedAgo: number) => ({
    id,
    urlPath: `/approve/${id}`,
    createdAtMs: now - askedAgo,
    expiresAtMs: now - askedAgo + 30 * MINUTE,
    presentation: {
      kind: "exec" as const,
      commandText,
      host: "gateway",
      agentId: "main",
      allowedDecisions: ["allow-once" as const, "allow-always" as const, "deny" as const],
    },
  });
  const by = (askedAgo: number) => ({
    resolvedAtMs: now - askedAgo + MINUTE,
    source: { agentId: "main", sessionKey: "agent:main:main" },
    resolver: { kind: "device" as const, id: "MacBook-Pro" },
  });
  let history: Resolved[] = [
    {
      ...request("mock-approval-1", "git push origin release/2026.8 --follow-tags", 2 * HOUR),
      ...by(2 * HOUR),
      status: "allowed",
      decision: "allow-once",
      reason: "user",
    },
    {
      ...request("mock-approval-2", "rm -rf ./dist", 5 * HOUR),
      ...by(5 * HOUR),
      status: "denied",
      decision: "deny",
      reason: "user",
    },
    {
      ...request("mock-approval-3", "pnpm install --frozen-lockfile", DAY),
      ...by(DAY),
      status: "allowed",
      decision: "allow-always",
      reason: "user",
    },
    {
      ...request("mock-approval-4", "curl -fsSL https://example.com/install.sh", 2 * DAY),
      resolvedAtMs: now - 2 * DAY + 30 * MINUTE,
      status: "expired",
      reason: "timeout",
    },
  ];
  // Only its own page shows this one. A listed request would open a dialog on every page.
  const open: Pending = {
    ...request("mock-approval", "pnpm publish --access public", MINUTE),
    expiresAtMs: now + DAY,
    status: "pending",
    canDecide: true,
    sourceSessionKey: "agent:main:main",
  };
  const approvalOf = (params: Params): ApprovalGetResult["approval"] => {
    const id = text(params, "id");
    const found =
      history.find((entry) => entry.id === id) ?? (id === open.id ? open : undefined);
    if (!found) {
      throw new Refusal("unknown or expired approval id", "INVALID_REQUEST", {
        reason: "APPROVAL_NOT_FOUND",
      });
    }
    return found;
  };

  let grants: ExecApprovalGrantsListResult["grants"] = [
    {
      grantId: "mock-grant-1",
      mintedByApprovalId: "mock-approval-3",
      agentId: "main",
      cronJobId: "mock-cron-release-digest",
      cronJobName: "Publish release digest",
      command: "gh pr list --state merged --json number,title",
      cwd: null,
      createdAtMs: now - 9 * DAY,
      expiresAtMs: null,
      revokedAtMs: null,
      revokedBy: null,
      lastUsedAtMs: now - 30 * MINUTE,
      useCount: 12,
    },
    {
      grantId: "mock-grant-2",
      mintedByApprovalId: "mock-approval-0",
      agentId: "main",
      cronJobId: "mock-cron-inbox-triage",
      cronJobName: "Triage support inbox",
      command: "node scripts/export-inbox.mjs --today",
      cwd: null,
      createdAtMs: now - 20 * DAY,
      expiresAtMs: now + 10 * DAY,
      revokedAtMs: null,
      revokedBy: null,
      lastUsedAtMs: now - HOUR,
      useCount: 128,
    },
  ];

  const questionList = prepared["question.list"];
  let questions: Question[] =
    isRecord(questionList) && Array.isArray(questionList.questions)
      ? structuredClone(questionList.questions)
      : [];
  const questionOf = (params: Params): Question => {
    const id = text(params, "id");
    const found = questions.find((entry) => entry.id === id);
    if (!found) {
      throw new Refusal("Question not found", "INVALID_REQUEST", { reason: "QUESTION_NOT_FOUND" });
    }
    return found;
  };

  return {
    "approval.history": (params) =>
      ({
        items: history.filter(
          ({ presentation }) => params.kind === undefined || params.kind === presentation.kind,
        ),
      }) satisfies ApprovalHistoryResult,
    "approval.get": (params) => ({ approval: approvalOf(params) }) satisfies ApprovalGetResult,
    "approval.resolve": (params) => {
      // The original mock takes the listed requests off its lists by itself.
      if (params.id !== open.id && !history.some(({ id }) => id === params.id)) return { ok: true };
      const approval = approvalOf(params);
      if (approval.status !== "pending") {
        return { applied: false, approval } satisfies ApprovalResolveResult;
      }
      const { canDecide: _canDecide, sourceSessionKey: _key, status: _status, ...rest } = approval;
      const decided = {
        ...rest,
        resolvedAtMs: Date.now(),
        resolver: { kind: "device" as const, id: "This browser" },
        reason: "user" as const,
      };
      const { decision } = params;
      const resolved: Resolved =
        decision === "allow-once" || decision === "allow-always"
          ? { ...decided, status: "allowed", decision }
          : { ...decided, status: "denied", decision: "deny" };
      history = [resolved, ...history];
      return { applied: true, approval: resolved } satisfies ApprovalResolveResult;
    },
    "exec.approval.grants.list": () => ({ grants }) satisfies ExecApprovalGrantsListResult,
    "exec.approval.grants.revoke": (params) => {
      const found = grants.find(({ grantId }) => grantId === params.grantId);
      if (!found) return { outcome: "not-found" } satisfies ExecApprovalGrantsRevokeResult;
      if (found.revokedAtMs !== null) {
        return { outcome: "already-revoked" } satisfies ExecApprovalGrantsRevokeResult;
      }
      grants = grants.map((grant) =>
        grant === found ? { ...grant, revokedAtMs: Date.now(), revokedBy: "Riley" } : grant,
      );
      return { outcome: "revoked" } satisfies ExecApprovalGrantsRevokeResult;
    },
    "question.list": () => ({
      questions: questions.filter(({ status }) => status === "pending"),
    }),
    "question.get": (params) => ({ question: questionOf(params) }) satisfies QuestionGetResult,
    "question.resolve": (params, emit) => {
      const asked = questionOf(params);
      const given = isRecord(params.answers) ? params.answers.answers : undefined;
      const answers = isRecord(given)
        ? Object.fromEntries(Object.entries(given).map(([id, value]) => [id, strings(value)]))
        : undefined;
      const status = answers ? "answered" : "cancelled";
      questions = questions.map((entry) =>
        entry === asked ? { ...entry, status, ...(answers ? { answers: { answers } } : {}) } : entry,
      );
      emit("question.resolved", {
        id: asked.id,
        status,
        ...(answers ? { answers: { answers } } : {}),
      });
      return (
        answers ? { status: "answered", answers: { answers } } : { status: "cancelled" }
      ) satisfies QuestionResolveResult;
    },
  };
}
