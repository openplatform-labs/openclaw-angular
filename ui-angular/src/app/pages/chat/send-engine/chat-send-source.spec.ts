/**
 * Runs the original tests of the send pipeline against the Angular substitutes. The pipeline
 * itself is the ui/src code. Tests that mock modules, spy on exports or use Node built-ins cannot
 * run in a bundle: testing/source-tests.config.mjs runs those.
 */
import { beforeEach, describe } from "vitest";
import { renderConfirmDialogs } from "./testing/confirm-dialog-dom";

const sourceTests = {
  "chat-command-executor": () => import("@ui/pages/chat/chat-command-executor.test.ts"),
  "chat-command-executor.failures": () =>
    import("@ui/pages/chat/chat-command-executor.failures.test.ts"),
  "chat-commands": () => import("@ui/pages/chat/chat-commands.test.ts"),
  "chat-model-restriction-recovery": () =>
    import("@ui/pages/chat/chat-model-restriction-recovery.test.ts"),
  "chat-outbox-attention": () => import("@ui/pages/chat/chat-outbox-attention.test.ts"),
  "chat-outbox-recovery-scope": () => import("@ui/pages/chat/chat-outbox-recovery-scope.test.ts"),
  "chat-outbox-transient-recovery": () =>
    import("@ui/pages/chat/chat-outbox-transient-recovery.test.ts"),
  "chat-pending-input-display": () => import("@ui/pages/chat/chat-pending-input-display.test.ts"),
  "chat-question-actions": () => import("@ui/pages/chat/chat-question-actions.test.ts"),
  "chat-queue-reorder": () => import("@ui/pages/chat/chat-queue-reorder.test.ts"),
  "chat-reconnect-turn": () => import("@ui/pages/chat/chat-reconnect-turn.test.ts"),
  "chat-restart-input": () => import("@ui/pages/chat/chat-restart-input.test.ts"),
  "chat-route-write-readiness": () => import("@ui/pages/chat/chat-route-write-readiness.test.ts"),
  "chat-send-abort": () => import("@ui/pages/chat/chat-send-abort.test.ts"),
  "chat-send-access": () => import("@ui/pages/chat/chat-send-access.test.ts"),
  "chat-send-command-recovery": () => import("@ui/pages/chat/chat-send-command-recovery.test.ts"),
  "chat-send-deadline": () => import("@ui/pages/chat/chat-send-deadline.test.ts"),
  "chat-send-history-handoff": () => import("@ui/pages/chat/chat-send-history-handoff.test.ts"),
  "chat-send-mentions": () => import("@ui/pages/chat/chat-send-mentions.test.ts"),
  "chat-send-pasted-text": () => import("@ui/pages/chat/chat-send-pasted-text.test.ts"),
  "chat-send-settings": () => import("@ui/pages/chat/chat-send-settings.test.ts"),
  "chat-send-stale-busy": () => import("@ui/pages/chat/chat-send-stale-busy.test.ts"),
  "chat-send-state": () => import("@ui/pages/chat/chat-send-state.test.ts"),
  "chat-send-steer-session-run": () => import("@ui/pages/chat/chat-send-steer-session-run.test.ts"),
  "chat-send-submit.annotations": () =>
    import("@ui/pages/chat/chat-send-submit.annotations.test.ts"),
  "chat-settings-patches": () => import("@ui/pages/chat/chat-settings-patches.test.ts"),
  "chat-upload-policy": () => import("@ui/pages/chat/chat-upload-policy.test.ts"),
  "chat-work-context": () => import("@ui/pages/chat/chat-work-context.test.ts"),
  "outbox-identity": () => import("@ui/pages/chat/outbox-identity.test.ts"),
  "outbox-pending-defaults": () => import("@ui/pages/chat/outbox-pending-defaults.test.ts"),
};

// Loading inside a suite keeps the hooks that a file registers away from the other files.
for (const [name, load] of Object.entries(sourceTests)) {
  describe(name, async () => {
    beforeEach(renderConfirmDialogs);
    await load();
  });
}
