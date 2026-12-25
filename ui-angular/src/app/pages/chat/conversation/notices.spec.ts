import { ChangeDetectionStrategy, Component, inject, Injector, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createChatErrorState } from "@ui/pages/chat/chat-error-state.ts";
import {
  workspaceConflictPathForDisplay,
  workspaceResultConflictFromTranscript,
} from "@ui/pages/chat/workspace-conflict.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { createChatNotices, type ChatNoticeProps } from "../view/chat-notices";
import { noticeProps } from "../view/testing/chat-view-fixture";
import { ChatComposerNotices } from "./chat-composer-notices";
import { ChatConversationNotices } from "./chat-conversation-notices";
import { ChatTopbarNotices } from "./chat-topbar-notices";

prepareJsdomForCarbon();

@Component({
  imports: [ChatComposerNotices, ChatConversationNotices, ChatTopbarNotices],
  template: `
    <app-chat-topbar-notices [notices]="notices.topbar()" />
    <app-chat-conversation-notices [notices]="notices.conversation()" />
    <div class="chat-footer"><app-chat-composer-notices [notices]="notices.composer()" /></div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Notices {
  readonly props = input.required<ChatNoticeProps>();
  protected readonly notices = createChatNotices({
    injector: inject(Injector),
    props: () => this.props(),
  });
}

async function showNotices(initial: Partial<ChatNoticeProps> = {}) {
  const fixture = TestBed.createComponent(Notices);
  document.body.append(fixture.nativeElement);
  const show = async (overrides: Partial<ChatNoticeProps>) => {
    fixture.componentRef.setInput("props", noticeProps(overrides));
    await fixture.whenStable();
  };
  await show(initial);
  const root: HTMLElement = fixture.nativeElement;
  const all = <E extends HTMLElement>(selector: string) => [...root.querySelectorAll<E>(selector)];
  return {
    root,
    show,
    all,
    find: <E extends HTMLElement>(selector: string) => root.querySelector<E>(selector),
    text: (selector: string) => root.querySelector(selector)?.textContent?.trim(),
    button: (name: string) =>
      all<HTMLButtonElement>("button").find(
        (button) => (button.getAttribute("aria-label") ?? button.textContent?.trim()) === name,
      ),
  };
}

const placement = (more: object = {}) =>
  ({
    sessionKey: "agent:main:failed-start",
    phase: "failed" as const,
    startedAt: 1,
    retryable: false,
    ...more,
  }) satisfies NonNullable<ChatNoticeProps["placementStartup"]>;

const writeText = vi.fn();

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("the error of a request", () => {
  it("shows recovery instructions without redundant details", async () => {
    const error = "Session is busy; wait for the current run to finish.";
    const { find, show, text } = await showNotices({ error });
    expect(text(".chat-error .app-toast__message")).toBe(error);
    expect(find("details")).toBeNull();
    for (const errorDetail of [`${error}\n${error}`, error.replace("; ", ";\n  ")]) {
      await show({ error, errorDetail });
      expect(find("details")).toBeNull();
    }
  });

  it("keeps multiline request diagnostics behind a first-line summary", async () => {
    const message = "Worker enrollment failed\n  at enroll (worker.ts:42:1)";
    const state = createChatErrorState();
    state.setRecoverableChatError(
      message,
      new GatewayRequestError({ code: "UNAVAILABLE", message }),
    );
    const { find, text } = await showNotices({
      error: state.lastError,
      errorDetail: state.lastErrorDetail,
    });
    expect(text(".app-toast__message")).toBe("Worker enrollment failed");
    expect(find<HTMLDetailsElement>("details")?.open).toBe(false);
    expect(find("details code")?.textContent).toBe(message);
  });

  it("lets the user read, copy and dismiss the whole diagnostic", async () => {
    const diagnostic =
      "⚠️ 🛠️ Error:  gateway disconnected near 🧭\n  indented\tdetail\n<img src=x onerror=alert(1)>\nFinal diagnostic line  ";
    const onDismissError = vi.fn();
    const onRetrySessionPlacementStartup = vi.fn();
    const { all, button, find, root } = await showNotices({
      error: diagnostic,
      onDismissError,
      onRetrySessionPlacementStartup,
    });
    const alert = find(".chat-error .app-toast, .chat-error.app-toast");
    expect(alert?.getAttribute("role")).toBe("alert");
    const details = find<HTMLDetailsElement>("details");
    expect(details?.open).toBe(false);
    const full = find("details code");
    expect(full?.textContent).toBe(
      "  Error:  gateway disconnected near 🧭\n  indented\tdetail\n<img src=x onerror=alert(1)>\nFinal diagnostic line  ",
    );
    expect(full?.getAttribute("aria-label")).toBe("Error details");
    expect(root.textContent).not.toMatch(/[⚠🛠]/u);
    expect(root.querySelector("img")).toBeNull();
    expect(find("summary")?.textContent).toContain("Show details");
    expect(all('[aria-label="Copy error"]')).toHaveLength(1);
    const copy = button("Copy error")!;
    for (const [index, open] of [false, true].entries()) {
      details!.open = open;
      copy.click();
      await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(index + 1));
      await vi.waitFor(() => expect(copy.disabled).toBe(false));
      expect(writeText).toHaveBeenLastCalledWith(diagnostic);
      expect(details?.open).toBe(open);
    }
    find("summary")?.click();
    expect(onDismissError).not.toHaveBeenCalled();
    expect(onRetrySessionPlacementStartup).not.toHaveBeenCalled();
    expect(alert?.closest(".chat-topbar-notices")).not.toBeNull();
    button("Dismiss error")?.click();
    expect(onDismissError).toHaveBeenCalledOnce();
  });

  it("offers the diagnostic without a public bug report", async () => {
    const { find, root } = await showNotices({
      error: "Could not restore the conversation.",
      errorDetail: "The session directory is missing.",
    });
    expect(find("details")).not.toBeNull();
    expect(root.textContent).toContain("Could not restore the conversation.");
    expect(root.textContent).not.toContain("Report a bug");
  });

  it("takes no room while there is nothing to say", async () => {
    const { find, show } = await showNotices();
    expect(find("app-chat-topbar-notices")?.hidden).toBe(true);
    await show({ error: "Offline" });
    expect(find("app-chat-topbar-notices")?.hidden).toBe(false);
  });
});

describe("the computer of the session", () => {
  it.each(["transferring", "installing"] as const)("shows %s worker progress", async (phase) => {
    const installing = phase === "installing";
    const title = installing
      ? "Preparing this device…"
      : "Preparing this device · 25 MB of 100 MB (25%)";
    const body = installing
      ? "Installing the update on this device."
      : "Transferring the update to this device: 25 MB of 100 MB (25%). The next reply starts when it finishes.";
    const { find, show } = await showNotices({
      workerRuntimeInstall: {
        phase,
        transferredBytes: (installing ? 100 : 25) * 1_024 * 1_024,
        totalBytes: 100 * 1_024 * 1_024,
        startedAtMs: 1,
        updatedAtMs: 2,
      },
    });
    const notice = find(".chat-worker-runtime-install-notice");
    expect(notice?.getAttribute("role")).toBe("status");
    expect(notice?.querySelector("strong")?.textContent).toBe(title);
    expect(notice?.title).toBe(body);
    expect(notice?.textContent).toContain(body);
    await show({});
    expect(find(".chat-worker-runtime-install-notice")).toBeNull();
  });

  it("updates persistent disk guidance and clears it after recovery", async () => {
    const { find, show } = await showNotices({
      diskSpace: { status: "warning", availableBytes: 400, totalBytes: 1_000, observedAtMs: 1 },
    });
    expect(find(".chat-cloud-disk-space-notice")).not.toBeNull();
    await show({
      diskSpace: {
        status: "critical",
        availableBytes: 50 * 1024 * 1024,
        totalBytes: 10 * 1024 * 1024 * 1024,
        observedAtMs: 1_000,
      },
    });
    const notice = find(".chat-cloud-disk-space-notice");
    expect(notice?.getAttribute("role")).toBe("alert");
    expect(notice?.textContent).toContain("Cloud session disk space is critically low");
    expect(notice?.textContent).toContain("The agent may stop if it can’t write files.");
    expect(notice?.querySelector("svg")).not.toBeNull();
    expect(notice?.querySelector("button")).toBeNull();
    expect(notice?.closest(".chat-topbar-notices")).not.toBeNull();
    await show({
      diskSpace: { status: "ok", availableBytes: 800, totalBytes: 1_000, observedAtMs: 2 },
    });
    expect(find(".chat-cloud-disk-space-notice")).toBeNull();
  });
});

describe("the policy of the provider", () => {
  const model = "<img src=x onerror=alert(1)>";

  it.each([
    ["buffering", "status", "OpenAI is reviewing this response for cyber safety."],
    ["blocked", "alert", "OpenAI blocked this response under its cyber policy."],
    ["fallback", "status", `OpenAI routed this response to ${model}.`],
    ["escalated", "status", `OpenAI declined this request; retried on ${model}.`],
    [
      "unavailable",
      "alert",
      `OpenAI declined this request, and Daybreak wasn’t available with ${model}.`,
    ],
  ] as const)("says %s as plain text, in one place", async (state, role, copy) => {
    const policy = () => ({ runId: "r", seq: 1, state, model: "m", fallbackModel: model });
    const { all, find, show } = await showNotices({ providerPolicyNotice: policy() });
    const notice = find(".chat-provider-policy-notice");
    expect(all(".chat-provider-policy-notice")).toHaveLength(1);
    expect(notice?.getAttribute("role")).toBe(role);
    expect(Boolean(notice?.closest(".chat-footer"))).toBe(role === "status");
    if (state === "blocked") {
      expect(notice?.querySelector("strong")?.textContent).toBe("Response blocked");
    }
    expect(notice?.textContent).toContain(copy);
    expect(notice?.querySelector("img, button")).toBeNull();
    for (const messages of [[], [{ role: "assistant", content: "Updated history" }]]) {
      await show({ messages, providerPolicyNotice: policy() });
      expect(find(".chat-provider-policy-notice")).toBe(notice);
      expect(notice?.getAttribute("role")).toBe(role);
    }
    await show({});
    expect(find(".chat-provider-policy-notice")).toBeNull();
  });
});

describe("a session that could not start", () => {
  it("offers an explicit discard action with the full warning", async () => {
    const discardAndReload = vi.fn();
    const onRetrySessionPlacementStartup = vi.fn();
    const { all, find, text } = await showNotices({
      placementStartup: placement({
        error: "Page not reloaded. Reloading would discard an unsaved session start.",
        discardAndReload,
      }),
      onRetrySessionPlacementStartup,
    });
    expect(find('[role="alert"]')).not.toBeNull();
    expect(find("details")).toBeNull();
    expect(text(".app-toast__message")).toBe("Page not reloaded.");
    expect(text(".app-toast__description")).toBe(
      "Reloading would discard an unsaved session start.",
    );
    expect(all("button").map((button) => button.textContent?.trim())).toEqual([
      "Discard unsaved starts and reload",
    ]);
    expect(discardAndReload).not.toHaveBeenCalled();
    find(".chat-error__discard")?.click();
    expect(discardAndReload).toHaveBeenCalledOnce();
    expect(onRetrySessionPlacementStartup).not.toHaveBeenCalled();
  });

  it("retries, and copies what failed without changing it", async () => {
    const onRetrySessionPlacementStartup = vi.fn();
    const error = "⚠️ Provisioning failed\n  Final diagnostic line  ";
    const { button, find } = await showNotices({
      placementStartup: placement({ targetKind: "profile", error, retryable: true }),
      onRetrySessionPlacementStartup,
    });
    expect(find("details code")?.textContent).toBe(
      " Provisioning failed\n  Final diagnostic line  ",
    );
    expect(find(".chat-error")?.textContent).not.toContain("⚠");
    button("Copy error")?.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(error));
    expect(find<HTMLDetailsElement>("details")?.open).toBe(false);
    find("summary")?.click();
    expect(onRetrySessionPlacementStartup).not.toHaveBeenCalled();
    button("Retry")?.click();
    expect(onRetrySessionPlacementStartup).toHaveBeenCalledOnce();
  });

  it("keeps the diagnostic open and focused while the history is read again", async () => {
    const error = "Synthetic failure\n  at workspace/session.ts:42";
    const { find, show } = await showNotices({ placementStartup: placement({ error }) });
    const details = find<HTMLDetailsElement>("details");
    const summary = find("summary");
    details!.open = true;
    summary?.focus();
    for (const messages of [[], [{ role: "assistant", content: "Updated history" }]]) {
      await show({ messages, placementStartup: placement({ error }) });
      expect(find("details")).toBe(details);
      expect(details?.open).toBe(true);
      expect(document.activeElement).toBe(summary);
      expect(find("details code")?.textContent).toBe(error);
    }
  });
});

describe("files that the cloud changed too", () => {
  const conflict = {
    paths: [
      "src/[path]-1.ts",
      "src/path-2.ts",
      "src/path-3.ts",
      "src/path-4.ts",
      "src/path-5.ts",
      "src/path-6.ts",
    ],
    stagedResultRef: "refs/openclaw/worker-results/claim-123",
    totalCount: 9,
  };

  afterEach(() => void i18n.setLocale("en"));

  it("bounds the guidance and copies the command of one path", async () => {
    const onDismissWorkspaceConflict = vi.fn();
    const { all, button, find, text } = await showNotices({
      workspaceConflict: conflict,
      onDismissWorkspaceConflict,
    });
    const notice = find(".chat-workspace-conflict-notice");
    expect(notice?.closest(".chat-conversation-notices")).not.toBeNull();
    expect(notice?.closest(".chat-footer")).toBeNull();
    for (const part of [
      "9 cloud workspace conflicts",
      "+4 more paths",
      conflict.stagedResultRef,
      "Git Bash on Windows",
      "file/directory conflict",
      "cloud deleted it",
      "staged ref is missing",
    ]) {
      expect(notice?.textContent).toContain(part);
    }
    expect(text(".chat-composer-neighbor-card__copy > span")).toBe("Expand to see affected paths.");
    const rows = all(".chat-workspace-conflict-paths li");
    expect(rows).toHaveLength(5);
    expect(
      all(".chat-workspace-conflict-commands code").map((element) => element.textContent),
    ).toEqual([
      "git show 'refs/openclaw/worker-results/claim-123:src/[path]-1.ts'",
      "git checkout 'refs/openclaw/worker-results/claim-123' -- ':(top,literal)src/[path]-1.ts'",
    ]);
    expect(button("Copy cloud inspect command")).toBeInstanceOf(HTMLButtonElement);
    expect(button("Copy take-cloud command")).toBeInstanceOf(HTMLButtonElement);
    rows[1]?.querySelectorAll("button")[1]?.click();
    await vi.waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        "git checkout 'refs/openclaw/worker-results/claim-123' -- ':(top,literal)src/path-2.ts'",
      ),
    );
    button("Dismiss workspace conflict notice")?.click();
    expect(onDismissWorkspaceConflict).toHaveBeenCalledOnce();
  });

  it("shows a path that could change the terminal without commands to copy", async () => {
    const entryPath = "src/\u0085unsafe.ts";
    const workspaceConflict = workspaceResultConflictFromTranscript({
      role: "custom",
      customType: "cloud-workspace-conflict",
      details: {
        paths: [entryPath],
        stagedResultRef: "refs/openclaw/worker-results/claim-unsafe",
      },
    });
    expect(workspaceConflict).toBeDefined();
    const { find, root } = await showNotices({ workspaceConflict });
    expect(find(".chat-workspace-conflict-paths code")?.textContent).toBe(
      workspaceConflictPathForDisplay(entryPath),
    );
    expect(find(".chat-workspace-conflict-commands")).toBeNull();
    expect(root.textContent).toContain(
      "OpenClaw can’t offer copyable commands because the filenames contain characters that can affect your terminal.",
    );
  });

  it.each([
    { copied: true, expected: "Copied" },
    { copied: false, expected: "Couldn’t copy. Try again." },
  ])("says whether it was copied: $copied", async ({ copied, expected }) => {
    if (!copied) {
      writeText.mockRejectedValue(new DOMException("Clipboard access denied"));
    }
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: vi.fn(() => false),
    });
    const { all } = await showNotices({ workspaceConflict: { ...conflict, paths: ["src/a.ts"] } });
    const copy = all<HTMLButtonElement>("button").find((candidate) =>
      candidate.textContent?.includes("Review the first cloud version"),
    );
    copy?.click();
    await vi.waitFor(() => expect(copy?.textContent?.trim()).toBe(expected));
    expect(copy?.getAttribute("aria-label")).toBeNull();
    expect(writeText).toHaveBeenCalledWith(
      "git show 'refs/openclaw/worker-results/claim-123:src/a.ts'",
    );
    Reflect.deleteProperty(document, "execCommand");
  });
});

it("says that another participant has to approve, until that settles or expires", async () => {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    shouldAdvanceTime: true,
  });
  const participantApproval = {
    approvalId: "approval-1",
    runId: "run-1",
    participantId: "profile:pat",
    expiresAtMs: Date.now() + 60_000,
  };
  const { find, show, text } = await showNotices();
  expect(text(".chat-footer")).toBe("");
  await show({ participantApproval });
  expect(text('.chat-footer [role="status"]')).toBe("Waiting for the session creator’s approval.");
  expect(find(".chat-footer :is(button, a, pre)")).toBeNull();
  await show({});
  expect(text(".chat-footer")).toBe("");
  await show({ participantApproval });
  await vi.advanceTimersByTimeAsync(60_000);
  await show({ participantApproval });
  expect(text(".chat-footer")).toBe("");
});
