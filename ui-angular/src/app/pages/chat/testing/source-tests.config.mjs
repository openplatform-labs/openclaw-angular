/**
 * Runs the original ui/src tests of the chat modules that this project imports unchanged, through
 * the import graph and the substitutes of the build. No other suite of this folder lists them.
 * `pnpm exec vitest run --config src/app/pages/chat/testing/source-tests.config.mjs`.
 *
 * Not listed: chat-message-access renders the pane (chat-pane.spec.ts has its tests),
 * route-snapshot starts the Solid router (route-snapshot.spec.ts and chat-route-resolver.spec.ts
 * have them), chat-progress and chat-thread-permissions import views, and
 * chat-silent-turn-activity.node loads the database packages of the Gateway.
 */
import path from "node:path";
import base from "../send-engine/testing/source-tests.config.mjs";

const files = [
  "chat-accepted-history",
  "chat-activity-grouping",
  "chat-background-run-lifecycle",
  "chat-bubble-mode",
  "chat-child-questions",
  "chat-created-automation-receipts.node",
  "chat-export",
  "chat-fallback-divider.node",
  "chat-gateway.auth-refresh",
  "chat-gateway.contention",
  "chat-gateway.model-wait",
  "chat-github-publication",
  "chat-history-attachments",
  "chat-history-composer",
  "chat-history-cursor",
  "chat-history-live-echo",
  "chat-history-mid-snapshot.node",
  "chat-history-recovery-state",
  "chat-history-retry",
  "chat-history-subscription-admission",
  "chat-history-terminal-recovery",
  "chat-history.inflight",
  "chat-history.media",
  "chat-history.recovery-status",
  "chat-incognito-expired",
  "chat-initial-submission-lifecycle",
  "chat-live-events",
  "chat-live-output-recovery",
  "chat-main-session-absent",
  "chat-model-setup",
  "chat-observer",
  "chat-outbox-volatile-custody",
  "chat-pane-attachment-catalog",
  "chat-pane-placement-composer",
  "chat-pane-session-controls.pending-inputs",
  "chat-provider-review",
  "chat-pull-request-refresh",
  "chat-realtime-adopt",
  "chat-realtime-handoff",
  "chat-reconnect-reply",
  "chat-reconnect-reply-scope",
  "chat-send-attachment-retirement",
  "chat-state-render-lifecycle",
  "chat-state-required-worker",
  "chat-state-route",
  "chat-state-terminal-recovery",
  "chat-steer-order",
  "chat-submit-handoff",
  "chat-thread-incremental",
  "chat-thread-input-order",
  "history-merge",
  "link-favicon-cache",
  "link-favicon-loader",
  "message-derived-cache",
  "route-pending-create",
  "route-subscription-preload",
  "run-lifecycle.abort",
  "session-approval-projection",
  "session-snapshot-prewarm",
  "session-snapshot-write",
  "sidebar-snapshot-store",
  "stream-reconciliation",
  "tool-stream-fallback.node",
  "tool-stream-finalizing.node",
  "tool-stream-preamble.commentary-dedupe.node",
  "tool-stream.node",
  "tool-stream.provider-policy.node",
  "tool-stream.usage.node",
  "tool-stream.widget-input.node",
];

export default {
  ...base,
  resolve: { alias: { "solid-js": path.join(import.meta.dirname, "solid-store.ts") } },
  test: {
    ...base.test,
    setupFiles: [...base.test.setupFiles, path.join(import.meta.dirname, "observers.setup.ts")],
    include: files.map((file) => `ui/src/pages/chat/${file}.test.ts`),
  },
};
