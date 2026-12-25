import { type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { onTestFinished } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { flush } from "../../agents/state/testing/page-root";

export type DocumentPage = HTMLElement;

/** Test support only. Lets answers arrive and the page change, also with fake timers. */
export async function settle(rounds = 1): Promise<void> {
  for (let round = 0; round < rounds; round += 1) {
    flush();
    for (let turn = 0; turn < 12; turn += 1) {
      await Promise.resolve();
    }
    flush();
  }
}

/** A page of one approval or question on a gateway whose snapshot can change. */
export async function mountDocument(
  component: Type<unknown>,
  inputs: Readonly<Record<string, string>>,
  request: GatewayRequestHandler,
  hello: ApplicationGatewaySnapshot["hello"],
) {
  const source = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: createTestGatewayClient(request),
      phase: "connected",
      hello,
      assistantAgentId: "main",
      sessionKey: "main",
    }),
  );
  const { gateway } = source;
  // SAFETY: the documents read the gateway and the paths.
  const context = { basePath: "", resourceBasePath: "", gateway } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const fixture = TestBed.createComponent(component);
  const page: DocumentPage = fixture.nativeElement;
  document.body.append(page);
  onTestFinished(() => {
    fixture.destroy();
    page.remove();
  });
  const set = (name: string, value: string) => fixture.componentRef.setInput(name, value);
  Object.entries(inputs).forEach(([name, value]) => set(name, value));
  await settle();
  return {
    page,
    fixture,
    set,
    publishEvent: source.publishEvent,
    update: (patch: Partial<ApplicationGatewaySnapshot>) =>
      source.publish({ ...gateway.snapshot, ...patch }),
  };
}

export type { GatewayBrowserClient, GatewayRequestHandler };
