import { ChangeDetectionStrategy, Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { projectChatSystemNotice } from "@ui/pages/chat/chat-system-notice.ts";
import { expect, it, vi } from "vitest";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { button, flush, settle, waitFor } from "../../tools/cards/testing/settle";
import { mountIn, query } from "../../tools/cards/testing/mount-card";
import { ChatNotice } from "./chat-notice";
import { ChatRetryStatus } from "./chat-retry-status";
import { ChatSystemEvents } from "./chat-system-events";
import { ChatTranscriptStatus } from "./chat-transcript-status";
import { CHAT_NOTICE_NEIGHBOURS } from "./notice-neighbours";
import type { ChatNoticeRecovery, NoticeItem } from "./notice-types";

/**
 * Port of ui/src/pages/chat/components/chat-divider.test.tsx, chat-retry-status.test.ts and
 * chat-run-failure-feedback.test.tsx, as far as the mounting of plugins is not concerned.
 */
const notice = (extra: Partial<NoticeItem>): NoticeItem => ({
  kind: "notice",
  key: "notice",
  timestamp: 1,
  text: "",
  label: "Model changed",
  ...extra,
});

function mountNotice(
  item: NoticeItem,
  extra: Partial<{
    modelCatalog: ModelCatalogEntry[];
    recovery: ChatNoticeRecovery;
    onOpenHelper: (sessionKey: string) => void;
  }> = {},
) {
  const inputs = Object.entries({ item, ...extra });
  const { container } = mountIn(
    ChatNotice,
    Object.fromEntries(inputs.map(([name, value]) => [name, () => value])),
  );
  flush();
  return container;
}

const projected = (key: string, message: unknown): NoticeItem => {
  const [item] = projectChatSystemNotice({ kind: "message", key, message });
  if (item?.kind !== "notice") {
    throw new Error("Expected a notice");
  }
  return item;
};
const modelIcons = (container: HTMLElement) =>
  [
    ...container.querySelectorAll<HTMLElement>(
      ".chat-divider__model :is([data-provider-icon], app-provider-fallback-icon)",
    ),
  ].map((icon) => icon.dataset["providerIcon"] ?? icon.textContent.trim());

it("keeps the provider of each model apart", () => {
  const container = mountNotice(
    notice({ modelChange: { from: "workstation/first", to: "workstation/second" } }),
    {
      modelCatalog: [
        { provider: "workstation", id: "first", name: "First", providerName: "Alpha" },
        { provider: "workstation", id: "second", name: "Second", providerName: "Bravo" },
      ],
    },
  );
  expect(modelIcons(container)).toEqual(["A", "B"]);
});

it.each([false, true])(
  "shows each model's own maker icon behind an unbranded proxy (reversed catalog: %s)",
  (reversed) => {
    const rows = [
      { provider: "cliproxy", id: "claude-opus-5-5", name: "Claude Opus 5.5" },
      { provider: "cliproxy", id: "gpt-6.3-astra", name: "GPT-6.3 Astra" },
      { provider: "cliproxy", id: "house-model", name: "House" },
    ];
    const modelCatalog = reversed ? rows.toReversed() : rows;
    const icons = [
      { from: "cliproxy/claude-opus-5-5", to: "cliproxy/gpt-6.3-astra" },
      { from: "cliproxy/gpt-6.3-astra", to: "cliproxy/house-model" },
    ].flatMap((modelChange) => modelIcons(mountNotice(notice({ modelChange }), { modelCatalog })));
    expect(icons).toEqual(["claude", "codex", "codex", "C"]);
  },
);

it.each(["demo", "openai/demo"])(
  "names the providers when a handoff routes the same model through %s",
  (id) => {
    const container = mountNotice(
      notice({
        label: `Context handoff openai/demo → clawrouter/${id}`,
        modelChange: { from: "openai/demo", to: `clawrouter/${id}` },
        handoffDetail: "Context handoff done",
      }),
      {
        modelCatalog: [
          { provider: "openai", id: "demo", name: "Demo" },
          { provider: "clawrouter", id, name: "Demo" },
        ],
      },
    );
    const rule = query(container, "[role=separator]")!;
    expect([...rule.querySelectorAll("bdi")].map((node) => node.textContent)).toEqual([
      "OpenAI",
      "ClawRouter",
    ]);
    expect(rule.getAttribute("aria-label")).toBe(
      "Context handoff OpenAI → ClawRouter, Context handoff done",
    );
    expect(rule.title).toBe("Context handoff done");
  },
);

it("shows a handoff's prompt sizes on the line with one plain accessible label", () => {
  const container = mountNotice(
    notice({
      label: "Context handoff workstation/first → workstation/second",
      modelChange: { from: "workstation/first", to: "workstation/second" },
      handoffMetric: "256.8k → 23.3k tokens",
    }),
  );
  const rule = query(container, ".chat-divider__rule")!;
  expect(query(rule, ".chat-divider__metric")?.textContent).toBe("256.8k → 23.3k tokens");
  expect(rule.hasAttribute("title")).toBe(false);
  expect(rule.hasAttribute("aria-describedby")).toBe(false);
  expect(rule.getAttribute("aria-label")).toBe(
    "Context handoff workstation/first → workstation/second, 256.8k → 23.3k tokens",
  );
});

it.each(["session", "global"] as const)(
  "names the %s destination of an undelivered message without routing IDs",
  async (destination) => {
    const sessionKey = destination === "global" ? "global" : "agent:main:launch checklist\nreview";
    const content = `OpenClaw did not deliver a message this chat sent to ${sessionKey} (runId unread-run), because the Gateway restarted before it ran. Send it again if it is still needed.`;
    const container = mountNotice(
      projected("withdrawal", {
        role: "custom",
        customType: "openclaw.system-note",
        content,
        display: true,
        timestamp: 1,
      }),
    );
    await settle();
    const body = query(container, ".chat-notice__body")!;
    expect(body.textContent).toContain("Chat");
    expect(body.textContent).toContain("Send it again if it is still needed.");
    expect(body.textContent).not.toContain(sessionKey);
    expect(body.textContent).not.toContain("unread-run");
    const link = query(body, "a.markdown-session-link");
    if (destination === "global") {
      expect(body.querySelector('a, [role="link"], [tabindex="0"]')).toBeNull();
    } else {
      expect(link?.textContent).toBe("Chat");
    }
  },
);

it("retains actionable update outcomes rather than collapsing them", () => {
  const container = mountNotice(
    projected("sentinel", {
      role: "user",
      content:
        "Update failed. Run openclaw doctor to inspect the installation before trying again.",
      provenance: { kind: "internal_system", sourceTool: "restart-sentinel" },
    }),
  );
  expect(container.textContent).toContain("OpenClaw couldn’t finish the update");
  expect(container.textContent).not.toContain("doctor");
});

it("offers the helper and the dismissal only with what does them", () => {
  const item = notice({
    label: "Cancelled",
    helperSessionKey: "agent:main:helper",
    retiredPendingInput: { id: "input-1", preview: "Check the report" },
  });
  expect(mountNotice(item).querySelector("button")).toBeNull();
  const onOpenHelper = vi.fn();
  const onDismissPendingInput = vi.fn();
  const container = mountNotice(item, { onOpenHelper, recovery: { onDismissPendingInput } });
  const [helper, dismiss] = container.querySelectorAll("button");
  helper!.click();
  expect(onOpenHelper).toHaveBeenCalledExactlyOnceWith("agent:main:helper");
  expect(dismiss!.getAttribute("aria-label")).toContain("Check the report");
  dismiss!.click();
  expect(onDismissPendingInput).toHaveBeenCalledExactlyOnceWith("input-1");
});

it("announces a failure as an alert, and opens a long text on request", () => {
  const alert = mountNotice(notice({ label: "Failed", text: "Nothing was sent.", tone: "danger" }));
  expect(query(alert, '[role="alert"]')?.textContent).toContain("Nothing was sent.");
  const inline = mountNotice(notice({ label: "Report", text: "All *good*", collapsedBody: true }));
  expect(query(inline, "details.chat-notice-inline summary")?.textContent.trim()).toBe("Report");
  expect(query(inline, ".chat-notice__body em")?.textContent).toBe("good");
});

@Component({
  selector: "app-test-feedback",
  template: `Receipt for {{ feedback().runId }}, {{ feedback().repeatCount }}`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Feedback {
  static created = 0;
  readonly feedback = input.required<{ runId: string; repeatCount: number }>();
  constructor() {
    Feedback.created += 1;
  }
}

it("keeps the feedback of a failed run to that run, beside its title and actions", async () => {
  Feedback.created = 0;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CHAT_NOTICE_NEIGHBOURS,
        useValue: { runFailureFeedback: lazyComponent<unknown>(async () => Feedback) },
      },
    ],
  });
  const onRetryRun = vi.fn();
  const run = signal({ runId: "run-a", repeatCount: 1 });
  const { container } = mountIn(ChatNotice, {
    item: () =>
      notice({
        label: "",
        runError: { runId: run().runId, summary: "Original error details" },
        repeatCount: run().repeatCount,
      }),
    recovery: () => ({
      sessionKey: "agent:example:one",
      currentAgentId: "example",
      failureActionsRunId: run().runId,
      onRetryRun,
    }),
  });
  await waitFor(() => expect(container.textContent).toContain("Receipt for run-a, 1"));
  expect(container.textContent).toContain("Couldn’t finish this reply");
  expect(container.textContent).not.toContain("Original error details");
  button(container, "Try again").click();
  expect(onRetryRun).toHaveBeenCalledExactlyOnceWith("run-a");
  run.set({ runId: "run-a", repeatCount: 2 });
  await waitFor(() => expect(container.textContent).toContain("Receipt for run-a, 2"));
  expect(Feedback.created).toBe(1);
  run.set({ runId: "run-b", repeatCount: 1 });
  await waitFor(() => expect(container.textContent).toContain("Receipt for run-b, 1"));
  expect(Feedback.created).toBe(2);
});

it("draws events in the background only when their line is opened", async () => {
  const { container } = mountIn(ChatSystemEvents, {
    item: () => ({
      kind: "system-event-group",
      key: "events",
      events: [
        notice({ key: "first", label: "Report", text: "The report is ready" }),
        { kind: "divider", key: "second", label: "New session", timestamp: 2 },
      ],
    }),
  });
  flush();
  const details = query(container, "details") as HTMLDetailsElement;
  expect(query(details, "summary")?.textContent.trim()).toBe("2 system events");
  expect(details.querySelector(".chat-notice")).toBeNull();
  details.open = true;
  details.dispatchEvent(new Event("toggle"));
  flush();
  expect(details.textContent).toContain("The report is ready");
  expect(query(details, ".chat-divider")?.textContent).toContain("New session");
});

it("says why a session is open without an answer", () => {
  const reason = signal<"background-command" | "message">("background-command");
  const { container } = mountIn(ChatTranscriptStatus, { reason });
  flush();
  expect(query(container, ".chat-group--working [role=status] svg")).not.toBeNull();
  const command = query(container, "[role=status]")!.textContent.trim();
  reason.set("message");
  flush();
  expect(query(container, "[role=status] svg")).toBeNull();
  expect(query(container, "[role=status]")!.textContent.trim()).not.toBe(command);
});

it("counts down the actual retry deadline, then stops without claiming success", async () => {
  vi.useFakeTimers({ now: 10_000 });
  const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  try {
    const retryAt = signal<number | null>(null);
    const { container, fixture } = mountIn(ChatRetryStatus, { retryAt });
    flush();
    expect(container.textContent).toBe("Retrying");
    expect(vi.getTimerCount()).toBe(0);
    retryAt.set(18_000);
    flush();
    expect(container.textContent).toBe("Retrying in 8s");
    await vi.advanceTimersByTimeAsync(8_000);
    flush();
    expect(container.textContent).toBe("Retrying");
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(20_000);
    retryAt.set(Date.now() + 3_000);
    flush();
    expect(container.textContent).toBe("Retrying in 3s");
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    visible.mockRestore();
    vi.useRealTimers();
  }
});
