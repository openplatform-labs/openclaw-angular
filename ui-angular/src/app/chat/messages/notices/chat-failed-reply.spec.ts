import { signal } from "@angular/core";
import type { RunFailureCause } from "@openclaw-src/shared/run-failure-notice.js";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createChatPaneRunRecoveryActions } from "@ui/pages/chat/chat-pane-run-recovery.ts";
import { createHarnessUpdateSession } from "@ui/pages/chat/chat-pane-session-operations.runtime.ts";
import { projectChatSystemNotice } from "@ui/pages/chat/chat-system-notice.ts";
import { readRetiredChatFailureTitle } from "@ui/pages/chat/components/chat-failure-text.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mountIn } from "../../tools/cards/testing/mount-card";
import { flush, waitFor } from "../../tools/cards/testing/settle";
import { ChatFailedReply } from "./chat-failed-reply";
import { ChatNotice } from "./chat-notice";
import type { ChatNoticeRecovery, NoticeItem } from "./notice-types";

/** Port of ui/src/pages/chat/components/chat-run-failure-notice.test.ts. */
type NoticeProps = {
  item: NoticeItem;
  recovery?: ChatNoticeRecovery;
  modelCatalog?: ModelCatalogEntry[];
};
let container: HTMLDivElement;
let noticeView: { update: (props: NoticeProps) => void } | undefined;
const query = (selector: string) => container.querySelector<HTMLElement>(selector);
const part = (name: string) => query(`.chat-run-failure__${name}`);
const words = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/gu, " ").trim();
const text = (name: string) =>
  name === "actions" && part(name)
    ? [...container.querySelectorAll(".chat-run-failure__action")].map(words).join("")
    : words(part(name));
const retry = () => query(".chat-run-failure__retry")?.click();
const disclosureTarget =
  'details, summary, [popover], [aria-controls], [tabindex], [aria-label="Copy error"]';
const failure = (summary: string) => ({
  kind: "notice" as const,
  key: "failure",
  label: "",
  text: "",
  timestamp: 1,
  runError: { runId: "run-a", summary },
});
type NoticeError = NonNullable<NoticeItem["runError"]>;
function failureWith(summary: string, fields: Pick<NoticeError, "cause" | "presentation">) {
  const item = failure(summary);
  return { ...item, runError: { ...item.runError, ...fields } };
}
const rateLimitCause = () => ({ provider: "acme", model: "large", failoverReason: "rate_limit" });

function mountNotice(type: typeof ChatFailedReply | typeof ChatNotice, initial: NoticeProps) {
  const props = signal(initial);
  mountIn<ChatFailedReply | ChatNotice>(
    type,
    {
      item: () => props().item,
      recovery: () => props().recovery,
      modelCatalog: () => props().modelCatalog,
    },
    container,
  );
  flush();
  return {
    update: (next: NoticeProps) => {
      props.set(next);
      flush();
    },
  };
}
function drawNotice(
  item: NoticeItem,
  recovery?: ChatNoticeRecovery,
  modelCatalog?: ModelCatalogEntry[],
) {
  const props = { item, recovery, modelCatalog };
  if (noticeView) {
    noticeView.update(props);
  } else {
    noticeView = mountNotice(ChatFailedReply, props);
  }
}
beforeEach(() => {
  noticeView = undefined;
  vi.useFakeTimers();
  container = document.body.appendChild(document.createElement("div"));
});

afterEach(async () => {
  container.remove();
  await Promise.resolve();
  vi.clearAllTimers();
  vi.useRealTimers();
});

it.each([false, true])(
  "offers Continue without a rate-limit deadline only on a confirmed replacement (confirmed: %s)",
  (confirmed) => {
    const choose = vi.fn();
    const send = vi.fn(async () => {});
    const recovery = createChatPaneRunRecoveryActions(
      {
        sessionKey: "session-a",
        connected: true,
        chatRunId: null,
        chatSending: false,
        handleSendChat: send,
      },
      {
        canSend: true,
        isCurrent: () => true,
        latestFailedRunId: () => "run-a",
        canContinue: () => true,
        openFailureModelPicker: choose,
        readConfirmedModel: () =>
          confirmed ? { modelProvider: "alternate", model: "other" } : undefined,
      },
    );
    const item = failureWith("Rate limited", { cause: rateLimitCause() });
    drawNotice(item, { ...recovery, failureActionsRunId: "run-a" });
    const actions = [...container.querySelectorAll(".chat-run-failure__action")];
    expect(actions.map(words)).toEqual(
      confirmed ? ["Choose another model", "Continue"] : ["Choose another model"],
    );
    expect(actions.map((action) => action.matches('[data-kind="primary"]'))).toEqual(
      confirmed ? [false, true] : [true],
    );
    expect(actions[0]?.querySelector("svg")).toBeNull();
    part("action")?.click();
    expect(choose).toHaveBeenCalledExactlyOnceWith();
    expect(send).not.toHaveBeenCalled();
    drawNotice(item, { ...recovery, failureActionsRunId: "run-b" });
    expect(part("actions")).toBeNull();
  },
);

it("offers the existing model picker for the provider-app-only free tier only when available", () => {
  const choose = vi.fn();
  const retryRun = vi.fn();
  const base = failure("Legacy provider error");
  const item = {
    ...base,
    runError: {
      ...base.runError,
      cause: {
        provider: "acme",
        failoverReason: "auth",
        code: "free_tier_client_restricted" as const,
      },
    },
  };
  const recovery = { failureActionsRunId: "run-a", onRetryRun: retryRun };
  drawNotice(item, recovery);
  expect(query(".chat-run-failure--card")).toBeNull();
  expect(part("action")).toBeNull();
  drawNotice(item, { ...recovery, onChooseRunFailureModel: choose });
  expect(text("title")).toBe("Free tier restricted");
  expect(text("description")).toContain("only in the model provider’s own app");
  expect(text("actions")).toBe("Choose another model");
  part("action")?.click();
  expect(choose).toHaveBeenCalledExactlyOnceWith("run-a");
  expect(retryRun).not.toHaveBeenCalled();
  drawNotice(item, { ...recovery, onChooseRunFailureModel: choose, failureActionsRunId: "stale" });
  expect(part("action")).toBeNull();
});

it("preserves a saved rate-limit model name before the catalog is available", () => {
  drawNotice(
    failureWith("Rate limited", {
      cause: rateLimitCause(),
      presentation: {
        title: "Rate limit reached",
        description: "Acme is limiting requests to Example Large.",
      },
    }),
  );
  expect(text("description")).toBe("Acme is limiting requests to Example Large.");
});

it("shows the provider's reason under classified and unclassified failures", () => {
  const detail = "Upstream provider openai returned 429: Rate limit reached";
  const summary = `⚠️ The AI service is having trouble.\n\nError details: ${detail}`;
  drawNotice(
    failureWith(summary, {
      cause: { provider: "acme", model: "large", failoverReason: "server_error" },
    }),
  );
  expect(text("title")).toBe("The AI service is having trouble.");
  expect(text("details")).toBe(detail);
  drawNotice(failure(summary));
  expect(text("title")).toBe("Couldn’t finish this reply");
  expect(text("details")).toBe(detail);
  expect(query(disclosureTarget)).toBeNull();
});

it("offers a Claude reset only when known, without replaying the saved diagnostic", async () => {
  const handleSendChat = vi.fn(async () => {});
  const recovery = createChatPaneRunRecoveryActions(
    {
      sessionKey: "session-a",
      connected: true,
      chatRunId: null,
      chatSending: false,
      handleSendChat,
    },
    {
      canSend: true,
      isCurrent: () => true,
      latestFailedRunId: () => "run-a",
      canContinue: () => true,
      readConfirmedModel: () => ({
        modelProvider: "anthropic",
        model: "fixture-model",
        agentRuntime: { id: "claude-cli", source: "session" },
      }),
      openFailureModelPicker: vi.fn(),
    },
  );
  const prepare = vi.fn(() => () => {});
  const controls = {
    ...recovery,
    failureActionsRunId: "run-a",
    retryTimer: { prepare, cancel: vi.fn() },
  };
  const summary =
    "Rate limited\n\nError details: You've hit your 5-hour limit · resets 12pm (America[path]";
  const cause = { provider: "claude-cli", failoverReason: "rate_limit" };
  drawNotice(failureWith(summary, { cause }), controls);
  expect(text("actions")).toBe("Choose another model");
  expect(part("details")).toBeNull();
  expect(part("description")).toBeNull();
  expect(text("title")).toBe("Claude Code’s 5-hour limit reached");
  const resetAt = Date.now() + 1_000;
  const timed = failureWith("Rate limited", {
    cause: { ...cause, code: "claude_five_hour_limit", rateLimitResetAt: resetAt },
  });
  drawNotice(timed, { ...controls, retryTimer: undefined });
  expect(text("actions")).toBe("Choose another model");
  drawNotice(timed, controls);
  expect(text("title")).toBe("Claude Code’s 5-hour limit reached");
  expect(text("actions")).toContain("Try again at ");
  expect(prepare).toHaveBeenCalledWith("run-a", resetAt, expect.any(Function), true);
  await vi.advanceTimersByTimeAsync(1_000);
  flush();
  expect([...container.querySelectorAll(".chat-run-failure__retry")].map(words)).toEqual([
    "Try again",
  ]);
  expect(handleSendChat).not.toHaveBeenCalled();
  retry();
  expect(handleSendChat).toHaveBeenCalledExactlyOnceWith(
    "Continue from where you stopped. Check which actions already completed before retrying anything.",
    { recoveryRunId: "run-a" },
  );
});

it("starts the wait of an automatic retry as soon as the pane can take it", () => {
  const sending = signal(true);
  const arm = vi.fn();
  const prepare = vi.fn(() => (sending() ? undefined : arm));
  drawNotice(
    failureWith("Rate limited", {
      cause: { ...rateLimitCause(), rateLimitResetAt: Date.now() + 60_000 },
    }),
    {
      failureActionsRunId: "run-a",
      connected: true,
      onRetryRun: vi.fn(),
      retryTimer: { prepare, cancel: vi.fn() },
    },
  );
  expect(prepare).toHaveBeenCalled();
  expect(arm).not.toHaveBeenCalled();
  expect(words(container)).not.toContain("Try again at ");

  sending.set(false);
  flush();
  expect(arm).toHaveBeenCalledOnce();
  expect(text("actions")).toContain("Try again at ");
});

it("renders a cached fallback failure without mounting raw diagnostics or a focus target", async () => {
  const summary = "Cached failure details\n  at synthetic stack frame";
  mountNotice(ChatNotice, { item: failure(summary) });
  expect(query('[data-chat-row-key="failure"]')).not.toBeNull();
  expect(words(container)).toBe("Couldn’t finish this reply");
  await waitFor(() =>
    expect(container.querySelectorAll(".chat-run-failure__heading svg")).toHaveLength(1),
  );
  expect(words(container)).toBe("Couldn’t finish this reply");
  expect(query(".chat-run-failure__heading svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(query("button, " + disclosureTarget)).toBeNull();
});

it("preserves a curated legacy title without rendering its diagnostic tail", () => {
  const title = "The session ended before the reply was saved.";
  const item = failure(title + "\n  at synthetic stack frame");
  drawNotice(
    { ...item, runError: { ...item.runError, summaryAsTitle: true } },
    { failureActionsRunId: item.runError.runId, onRetryRun: vi.fn() },
  );
  expect(part("retry")).toBeNull();
  expect(text("title")).toBe(title);
  expect(words(container)).toBe(title);
  expect(query(disclosureTarget)).toBeNull();
});

it("describes an unclassified failed reply and offers only admitted actions", () => {
  const summary = "⚠️ The AI service needs a short break. Please try again in a few minutes.";
  const message = {
    role: "custom",
    content: summary,
    timestamp: 1,
    openclawRunError: { runId: "run-a", summary },
  };
  const items = projectChatSystemNotice({ kind: "message", key: "failure", message });
  expect(items).toHaveLength(1);
  const item = items[0];
  if (item?.kind !== "notice") {
    throw new Error("Expected failure notice");
  }
  const onRetry = vi.fn();
  drawNotice(item, { failureActionsRunId: "run-a", onRetryRun: onRetry });
  expect(text("title")).toBe("Couldn’t finish this reply");
  expect(text("description")).toBe("An unexpected error stopped the reply before it was complete.");
  expect(container.textContent).not.toContain("⚠");
  expect(query(disclosureTarget)).toBeNull();
  expect(container.textContent).not.toContain("The AI service needs a short break");
  expect(part("retry")?.matches('[data-kind="primary"]')).toBe(true);
  retry();
  expect(onRetry).toHaveBeenCalledExactlyOnceWith("run-a");
});

it("keeps Try again focused on refresh but not across failed runs", async () => {
  const onRetry = vi.fn();
  const item = failure("First failure\nFirst details");
  const view = mountNotice(ChatNotice, {
    item,
    recovery: { failureActionsRunId: "run-a", onRetryRun: onRetry },
  });
  await waitFor(() => expect(part("retry")).not.toBeNull());
  const host = query("openclaw-chat-run-failure-notice");
  const button = part("retry");
  button?.focus();
  expect(container.textContent).not.toContain("First details");

  const nextRetry = vi.fn();
  const detail = `${"Long failure ".repeat(30)}\nUpdated details`;
  const summary = `⚠️ ${detail}`;
  const update = (runId: string) =>
    view.update({
      item: { ...item, runError: { runId, summary } },
      recovery: { failureActionsRunId: runId, onRetryRun: nextRetry },
    });
  update("run-a");
  expect(query("openclaw-chat-run-failure-notice")).toBe(host);
  expect(container.textContent).not.toContain("Updated details");
  expect(query(disclosureTarget)).toBeNull();
  expect(document.activeElement).toBe(button);
  button?.click();
  expect(onRetry).not.toHaveBeenCalled();
  expect(nextRetry).toHaveBeenCalledExactlyOnceWith("run-a");

  update("run-b");
  await waitFor(() => expect(part("retry")).not.toBeNull());
  expect(part("retry")).not.toBe(button);
});

it.each([{ failureActionsRunId: "run-b" }, { failureActionsRunId: "run-a", runActive: true }])(
  "removes recovery actions when the run is no longer eligible: %j",
  (recovery) => {
    const item = failure("Failure details");
    const actions = { onRetryRun: vi.fn() };
    drawNotice(item, { failureActionsRunId: "run-a", ...actions });
    expect(query(".chat-run-failure__retry")).not.toBeNull();
    drawNotice(item, { ...recovery, ...actions });
    expect(query(".chat-run-failure__retry")).toBeNull();
    expect(query("button")).toBeNull();
  },
);

it("keeps ordinary assistant warning text as authored content", () => {
  const item = {
    kind: "message" as const,
    key: "text",
    message: { role: "assistant", content: "⚠️ A warning written by the assistant" },
  };
  expect(projectChatSystemNotice(item)).toEqual([item]);
});

it("shows only the structured title when no recovery can run", () => {
  const item = failureWith("Legacy provider text must not leak into the new presentation.", {
    presentation: {
      title: "OpenClaw couldn’t finish this reply.",
      recoveries: ["choose_model", "retry"],
    },
  });
  drawNotice(item);
  expect(text("title")).toBe("OpenClaw couldn’t finish this reply.");
  expect(query(".chat-run-failure--card")).toBeNull();
  expect(query("button")).toBeNull();
  expect(container.textContent).not.toContain("Legacy provider text");
  drawNotice(item, { failureActionsRunId: "run-a", onRetryRun: vi.fn() });
  expect(query(".chat-run-failure--card")).not.toBeNull();
  expect(text("description")).toBe("An unexpected error stopped the reply before it was complete.");
  expect(text("actions")).toBe("Try again");
});

it("shows the grouped failure count without offering another retry", () => {
  const item = failure("Rate-limit recovery stopped");
  const onRetryRun = vi.fn();
  const recovery = { failureActionsRunId: "run-a", onRetryRun };
  drawNotice({ ...item, repeatCount: 3 }, recovery);
  expect(part("retry")).toBeNull();
  expect(query(".chat-run-failure--card")).toBeNull();
  expect(text("repeat")).toBe("· 3 times");
  drawNotice(item, recovery);
  expect(part("repeat")).toBeNull();
  expect(text("retry")).toBe("Try again");
});

it("keeps the provider's declared billing label and independent Models access", () => {
  const base = failure("Provider error");
  const item = {
    ...base,
    runError: { ...base.runError, cause: { provider: "acme", failoverReason: "billing" } },
  };
  const open = vi.fn();
  const modelsAction = vi.fn(() => open);
  const onChooseRunFailureModel = vi.fn();
  const onRetryRun = vi.fn();
  const modelCatalog = [
    { id: "acme-large", name: "Acme Large", provider: "acme", providerName: "Acme Cloud Plan" },
  ];
  const recovery = { failureActionsRunId: "run-a", onRetryRun };
  drawNotice(item, recovery, modelCatalog);
  expect(text("title")).toBe("Billing problem");
  expect(text("description")).toBe(
    "Acme Cloud Plan reported a billing problem with the account OpenClaw uses.",
  );
  expect(part("actions")).toBeNull();
  const continueOnAlternateProvider = vi.fn();
  drawNotice(
    item,
    { ...recovery, providerFailureContinue: () => continueOnAlternateProvider },
    modelCatalog,
  );
  expect(text("actions")).toBe("Continue");
  retry();
  expect(continueOnAlternateProvider).toHaveBeenCalledExactlyOnceWith();
  drawNotice(
    item,
    { ...recovery, runFailureModelsAction: modelsAction, onChooseRunFailureModel },
    modelCatalog,
  );
  expect(text("actions")).toBe("Choose another modelOpen Models");
  part("action")?.click();
  expect(onChooseRunFailureModel).toHaveBeenCalledExactlyOnceWith("run-a");
  container.querySelectorAll<HTMLButtonElement>("button.chat-run-failure__action")[1]?.click();
  expect(open).toHaveBeenCalledExactlyOnceWith();
  expect(onRetryRun).not.toHaveBeenCalled();
});

it("offers the Models command for a recoverable sign-in only when usable", () => {
  const base = failure("Sign-in error");
  const item = {
    ...base,
    runError: {
      ...base.runError,
      cause: { provider: "acme", failoverReason: "auth" },
      presentation: { title: "Couldn't sign in.", recoveries: ["open_models"] as const },
    },
  };
  const recovery = { failureActionsRunId: "run-a" };
  const open = vi.fn();
  const resolveAction = vi.fn(() => open);
  drawNotice(item, recovery);
  expect(part("action")).toBeNull();
  expect(query(".chat-run-failure--card")).toBeNull();
  drawNotice(item, { ...recovery, runFailureModelsAction: resolveAction });
  expect(text("title")).toBe("Sign-in failed");
  expect(text("description")).toBe("OpenClaw couldn’t sign in to the model provider.");
  expect(query("a[href]")).toBeNull();
  expect(part("action")?.matches("button[type=button]")).toBe(true);
  expect(part("action")?.matches('[data-kind="primary"]')).toBe(true);
  expect(resolveAction).toHaveBeenCalledWith("run-a", "acme");
  part("action")?.click();
  expect(open).toHaveBeenCalledExactlyOnceWith();
  drawNotice(
    {
      ...item,
      runError: { ...item.runError, cause: { provider: "acme", failoverReason: "auth_permanent" } },
    },
    { ...recovery, runFailureModelsAction: resolveAction },
  );
  expect(text("title")).toBe("Account rejected");
  expect(text("action")).toBe("Open Models");
});

it("does not turn expired-key provenance into an account edit or resend", () => {
  const base = failure("Legacy key error");
  const item = {
    ...base,
    runError: {
      ...base.runError,
      cause: { provider: "acme", failoverReason: "auth", code: "api_key_expired" as const },
    },
  };
  const open = vi.fn();
  const resolver = vi.fn(() => open);
  const onRetryRun = vi.fn();
  drawNotice(item, { failureActionsRunId: "run-a", runFailureModelsAction: resolver, onRetryRun });
  expect(text("title")).toBe("API key expired");
  expect(text("description")).toBe(
    "Create a new key with your model provider and replace the one OpenClaw uses.",
  );
  expect(container.querySelectorAll(".chat-run-failure__heading svg")).toHaveLength(1);
  expect(text("actions")).toBe("Open Models");
  expect(open).not.toHaveBeenCalled();
  expect(onRetryRun).not.toHaveBeenCalled();
  drawNotice(item, { failureActionsRunId: "run-a", onRetryRun });
  expect(part("actions")).toBeNull();
});

it("uses the provider display name when projecting an older sign-in notice", () => {
  const base = failure("Legacy summary");
  drawNotice(
    {
      ...base,
      runError: {
        ...base.runError,
        cause: { provider: "acme", failoverReason: "auth" },
        presentation: {
          title: "Couldn't sign in to the AI service.",
          recoveries: ["open_models"],
        },
      },
    },
    undefined,
    [
      {
        id: "acme-model",
        name: "Example Model",
        provider: "acme",
        providerName: "Acme Cloud",
        available: true,
      },
    ],
  );
  expect(text("title")).toBe("OpenClaw couldn’t sign in to Acme Cloud.");
});

it("stays inline when a structured notice has a title and only undisplayed details", () => {
  const item = failureWith("Compatibility diagnostics are not public details.", {
    presentation: {
      title: "The reply stopped.",
      details: "The provider could not finish the request.",
    },
  });
  drawNotice(item);
  expect(query(".chat-run-failure--card")).toBeNull();
  expect(words(container)).toBe("The reply stopped.");
  expect(query("button, " + disclosureTarget)).toBeNull();
});

it.each<{
  cause: RunFailureCause | undefined;
  action: ChatNoticeRecovery;
}>([
  { cause: undefined, action: { onRetryRun: vi.fn() } },
  {
    cause: { provider: "acme", failoverReason: "auth" },
    action: { runFailureModelsAction: () => vi.fn() },
  },
  {
    cause: { provider: "acme", code: "free_tier_client_restricted" },
    action: { onChooseRunFailureModel: vi.fn() },
  },
  {
    cause: { provider: "acme", code: "harness_update_required" },
    action: { onStartNewSession: vi.fn() },
  },
  { cause: { provider: "acme", failoverReason: "rate_limit" }, action: {} },
])("keeps a retired card hidden with unavailable actions ($cause)", ({ cause, action }) => {
  const base = failure("A failure receipt without stored presentation");
  const item = { ...base, runError: { ...base.runError, cause } };
  drawNotice(item, { failureActionsRunId: "run-a", ...action });
  expect(query(".chat-run-failure--card")).not.toBeNull();
  const retirement = {
    failureRetirement: (runId: string) => (runId === "run-a" ? ("hidden" as const) : undefined),
  };
  for (const state of [
    { failureActionsRunId: "run-a", ...action },
    { runActive: true },
    { failureActionsRunId: "run-a" },
    { failureActionsRunId: "run-a", ...action },
  ]) {
    drawNotice(item, { ...retirement, ...state });
    expect(query(".chat-run-failure-row, [role=status]")).toBeNull();
  }
  drawNotice(
    { ...item, runError: { ...item.runError, runId: "run-b" } },
    { ...retirement, failureActionsRunId: "run-b", ...action },
  );
  expect(query(".chat-run-failure--card")).not.toBeNull();
});

it("keeps explicitly text-only notices and non-retryable streaks in history", () => {
  const item = failure("The reply stopped.");
  const recovery = { failureRetirement: () => "hidden" as const };
  drawNotice({ ...item, repeatCount: 3 }, recovery);
  expect(text("title")).toBe("Couldn’t finish this reply");
  drawNotice(
    { ...item, runError: { ...item.runError, presentation: { title: item.runError.summary } } },
    recovery,
  );
  expect(text("title")).toBe("The reply stopped.");
  expect(query(".chat-run-failure--card, button")).toBeNull();
});

it.each([
  {
    cause: { provider: "acme", failoverReason: "tls_certificate" },
    title: "Couldn't connect securely to the AI service.",
  },
  {
    cause: { provider: "acme", code: "harness_update_required" },
    title: undefined,
  },
  {
    cause: { provider: "acme", failoverReason: "auth" },
    curatedTitle: "Sign-in failed",
    title: "Sign-in failed",
  },
  {
    cause: { provider: "acme", failoverReason: "auth" },
    curatedTitle: "Check the provider's sign-in settings.",
    title: undefined,
  },
] satisfies Array<{ cause: RunFailureCause; curatedTitle?: string; title?: string }>)(
  "uses the same safe inline title for retired typed failures ($cause)",
  ({ cause, curatedTitle, title }) => {
    const item = failure("Private synthetic diagnostic");
    const runError = {
      ...item.runError,
      cause,
      ...(curatedTitle
        ? { summaryAsTitle: true as const, presentation: { title: curatedTitle } }
        : {}),
    };
    const retired = { ...item, runError };
    expect(readRetiredChatFailureTitle(runError)).toBe(title);
    drawNotice(retired, { failureRetirement: () => "hidden" });
    expect(text("title")).toBe(title);
    expect(query(".chat-run-failure--card, button")).toBeNull();
    expect(container.textContent).not.toContain("Private synthetic diagnostic");
  },
);

it("renders structured descriptions and only runnable, native actions", () => {
  const message = {
    role: "custom",
    content: "Private compatibility summary",
    timestamp: 1,
    openclawRunError: {
      runId: "run-a",
      summary: "Private compatibility summary",
      cause: { provider: "acme" },
      presentation: {
        title: "The AI service stopped.",
        description: "Your earlier reply is still here.",
        recoveries: ["refresh", "open_models", "choose_model", "start_new_session"],
        details: "Public diagnostic note",
      },
    },
  };
  const [item] = projectChatSystemNotice({ kind: "message", key: "failure", message });
  if (item?.kind !== "notice") {
    throw new Error("Expected failure notice");
  }
  const onRefreshRunFailure = vi.fn();
  drawNotice(item, { failureActionsRunId: "run-a", onRefreshRunFailure });
  expect(query(".chat-run-failure--card")).not.toBeNull();
  expect(text("title")).toBe("The AI service stopped.");
  expect(text("description")).toBe("Your earlier reply is still here.");
  expect(container.textContent).not.toContain("Private compatibility summary");
  expect(text("actions")).toBe("Refresh");
  expect(container.querySelectorAll(".chat-run-failure__heading svg")).toHaveLength(1);
  expect(query(".chat-run-failure__actions svg")).toBeNull();
  expect(query(disclosureTarget)).toBeNull();
  expect(container.textContent).not.toContain("Public diagnostic note");
  part("action")?.click();
  expect(onRefreshRunFailure).toHaveBeenCalledExactlyOnceWith("run-a");
  expect(part("action")?.matches('[data-kind="primary"]')).toBe(true);
  drawNotice(item, { failureActionsRunId: "run-a", runActive: true, onRefreshRunFailure });
  expect(part("actions")).toBeNull();
  expect(query(".chat-run-failure--card")).not.toBeNull();
  expect(text("title")).toBe("The AI service stopped.");
  expect(text("description")).toBe("Your earlier reply is still here.");
  expect(query(disclosureTarget)).toBeNull();
  expect(container.textContent).not.toContain("Public diagnostic note");
  const onStartNewSession = vi.fn();
  drawNotice(item, { failureActionsRunId: "run-a", onStartNewSession });
  expect(text("action")).toBe("Start a new session");
  part("action")?.click();
  expect(onStartNewSession).toHaveBeenCalledExactlyOnceWith("run-a", undefined);
});

it("starts an OpenClaw update session only for a harness-update failure", async () => {
  vi.useRealTimers();
  const summary = 'gpt-6.2-sol needs a newer Codex. Update with "npm i -g @openai/codex".';
  const create = vi.fn<ApplicationContext["sessions"]["createResult"]>().mockResolvedValue({
    key: "agent:cx:update-session",
    initialRun: { status: "started", runId: "update-run" },
  });
  const open = vi.fn();
  const actions = createChatPaneRunRecoveryActions(
    {
      sessionKey: "agent:cx:failed",
      connected: true,
      chatRunId: null,
      chatSending: false,
      handleSendChat: vi.fn(),
    },
    {
      canSend: true,
      isCurrent: () => true,
      latestFailedRunId: () => "run-a",
      onStartNewSession: (failureSummary) => {
        if (!failureSummary) {
          throw new Error("Expected the harness update summary");
        }
        void createHarnessUpdateSession(
          {
            agentId: "cx",
            sourceSessionKey: "agent:cx:failed",
            model: "openai/gpt-6.2-sol",
            create,
            open,
            signal: new AbortController().signal,
            isCurrent: () => true,
          },
          failureSummary,
        );
      },
    },
  );
  const item = failure(summary);
  const recovery = { failureActionsRunId: "run-a", ...actions };
  const start = () =>
    Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) => words(button) === "Start a new session",
    );
  drawNotice(item, recovery);
  expect(start()).toBeUndefined();
  const updateItem = {
    ...item,
    runError: {
      ...item.runError,
      cause: { provider: "openai", code: "harness_update_required" as const },
    },
  };
  drawNotice(updateItem, { failureActionsRunId: "run-a" });
  expect(start()).toBeUndefined();
  drawNotice(updateItem, recovery);
  expect(start()?.classList.contains("chat-run-failure__action")).toBe(true);
  expect(text("description")).toBe(
    "This model needs a newer version of the harness. Start a new session for help updating it.",
  );
  expect(container.querySelectorAll(".chat-run-failure__action")).toHaveLength(1);
  start()?.click();
  await waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith("agent:cx:update-session"));
  expect(create).toHaveBeenCalledExactlyOnceWith(
    {
      agentId: "cx",
      model: "openai/gpt-6.2-sol",
      agentRuntime: "openclaw",
      message: expect.stringContaining(summary),
    },
    { signal: expect.any(AbortSignal) },
  );
});
