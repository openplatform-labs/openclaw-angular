import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { sessionMutationGatewayHello } from "@ui/test-helpers/gateway-methods.ts";
import { onTestFinished, vi } from "vitest";
import { createGatewayFixture } from "../../../../core/adapters/testing/gateway-fixture";
import { createChatSendHandlers } from "../../send-engine/chat-send-handlers";
import {
  createSendHost,
  type createSendHost as SendHost,
} from "../../send-engine/testing/chat-send-host";
import { ChatComposerController } from "../chat-composer-controller";
import { createChatComposerHandlers } from "../chat-composer-handlers";

/**
 * Test support only. A page state that can also load a transcript, with the gateway of its page.
 * Its composer is not attached yet.
 */
export function createComposerHost(options: Parameters<typeof SendHost>[0] = {}) {
  const hello = options.hello ?? sessionMutationGatewayHello();
  const sent = createSendHost({
    ...options,
    hello,
    fields: {
      sessionKey: "agent:main:current",
      agentsList: null,
      assistantAgentId: null,
      connectionEpoch: 4,
      chatHistoryPagination: { hasMore: false },
      chatBranches: [],
      chatStreamStartedAt: null,
      chatSessionApprovalQueue: [],
      knownAgentRunIds: new Set<string>(),
      activityEventSeqById: new Map(),
      waitingApprovalStatuses: new Map(),
      waitingApprovalResolvedIds: new Set<string>(),
      guardianNotices: [],
      resetToolStream: vi.fn(),
      handleChatScroll: vi.fn(),
      ...options.fields,
    },
  });
  const { host } = sent;
  vi.spyOn(host.sessions, "listBranches").mockResolvedValue([]);
  const fixture = createGatewayFixture({ client: host.client, hello, sessionKey: host.sessionKey });
  const gateway: ApplicationGateway = Object.assign(fixture.gateway, {
    connection: { gatewayUrl: host.settings.gatewayUrl },
  });
  Object.assign(
    host,
    createChatSendHandlers(host, {
      gateway,
      // SAFETY: a stand-in that never offers notifications.
      nativeNotifications: undefined,
    } as unknown as Parameters<typeof createChatSendHandlers>[1]),
    createChatComposerHandlers(host, gateway),
  );
  return { ...sent, gateway, publishGateway: fixture.publish };
}

/** Substitute for ui/src/pages/chat/chat-pane.test-support.ts, for tests of the composer. */
export function createTestChatPane(
  params: { client?: GatewayBrowserClient; sessions?: ChatPageHost["sessions"] } = {},
) {
  const { host: state, gateway } = createComposerHost({
    fields: {
      ...(params.client ? { client: params.client } : {}),
      ...(params.sessions ? { sessions: params.sessions } : {}),
    },
  });
  const controller = new ChatComposerController();
  controller.attach(state);
  onTestFinished(() => controller.dispose());
  const pane = {
    chatState: {
      composerPersistence: controller.persistence,
      composerDraft: controller.draftSource,
    },
    context: { gateway },
  };
  return { pane, state };
}

export function nativeHistoryMessage(seq: number, text = `message ${seq}`) {
  return {
    role: seq % 2 === 0 ? "assistant" : "user",
    content: [{ type: "text", text }],
    __openclaw: { seq },
  };
}
