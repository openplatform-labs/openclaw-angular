import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { createChatSendEngine } from "../chat-send-engine";
import { createChatSendHandlers, type ChatNotificationsContext } from "../chat-send-handlers";
import { createSendHost, type SendHostOptions } from "./chat-send-host";

export type EngineFixture = ReturnType<typeof createEngineFixture>;

/** Test support only: one pane with a real outbox. Reset the TestBed before the next pane. */
export function createEngineFixture(
  options: SendHostOptions & { blocked?: boolean; native?: boolean; canSend?: boolean } = {},
) {
  const fixture = createSendHost(options);
  const { host, client } = fixture;
  const gateway = createGatewayFixture({ client, hello: host.hello });
  // SAFETY: notifications only read these stores for a direct user submission.
  const notifications = { gateway: gateway.gateway } as unknown as ChatNotificationsContext;
  Object.assign(host, createChatSendHandlers(host, notifications));
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway.gateway }],
  });
  const page = createPageInjector();
  const blocked = signal(options.blocked ?? false);
  const onDiscarded = vi.fn();
  const engine = page.runInContext(() =>
    createChatSendEngine({
      state: host,
      canSend: () => options.canSend ?? true,
      participationBlocked: blocked,
      nativeConversation: () => options.native ?? true,
      onDiscarded,
    }),
  );
  return { ...fixture, ...engine, gateway, page, blocked, onDiscarded };
}
