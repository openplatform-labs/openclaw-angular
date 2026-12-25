import { Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { McpAppOpenDetail } from "@ui/components/mcp-app-launch.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createGatewayFixture } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { CONTROL_UI_BASE_PATH } from "../../../core/routing/base-path";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SessionDialogs } from "../../../shared/session-actions/views/session-dialogs";
import { ChatDialogs } from "../../chat/page-view/chat-dialogs";
import { ChatPaneComponent } from "../../chat/pane-view";
import { AppsConversation } from "./apps-conversation";

/** The pane has its own tests. */
@Component({
  selector: "openclaw-chat-pane",
  template: "",
  providers: [{ provide: ChatPaneComponent, useExisting: Pane }],
})
class Pane {
  readonly active = input(false);
  readonly paneId = input<string>();
  readonly presentationId = input<string>();
  readonly sessionKey = input<string>();
  readonly agentId = input<string>();
  readonly mcpAppLaunch = input<McpAppOpenDetail>();
  readonly outdated = signal(false);
}

const launch = {
  sessionKey: "agent:main:one",
  agentId: "main",
  owner: null,
  serverName: "parts",
  entrypoint: {
    title: "Library",
    toolName: "library",
    resourceUri: "ui://parts/library",
    entrypoint: { type: "global" },
  },
  deepLink: "/",
} satisfies McpAppOpenDetail;

beforeEach(() => i18n.setLocale("en"));

function mountConversation(inputs: Record<string, unknown>) {
  const { gateway } = createGatewayFixture();
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      { provide: CONTROL_UI_BASE_PATH, useValue: "" },
      // SAFETY: nothing here reads more of the context.
      { provide: APPLICATION_CONTEXT, useValue: { gateway } as unknown as ApplicationContext },
      { provide: SessionDialogs, useValue: {} },
      { provide: ChatDialogs, useValue: {} },
    ],
  });
  TestBed.overrideComponent(AppsConversation, { set: { providers: [] } });
  TestBed.overrideComponent(AppsConversation, {
    remove: { imports: [ChatPaneComponent] },
    add: { imports: [Pane] },
  });
  const fixture = TestBed.createComponent(AppsConversation);
  const set = (values: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(values)) {
      fixture.componentRef.setInput(name, value);
    }
    TestBed.tick();
  };
  set({ connectionRevision: 0, request: undefined, ...inputs });
  const host: HTMLElement = fixture.nativeElement;
  return {
    host,
    set,
    pane: () => host.querySelector("openclaw-chat-pane"),
    paneInstance: (): Pane =>
      fixture.debugElement.query((node) => node.name === "openclaw-chat-pane").componentInstance,
  };
}

it("opens the app in a pane of the session, which another link does not replace", () => {
  const { host, set, pane, paneInstance } = mountConversation({ launch });
  const element = pane();
  expect(element?.className).toBe("mcp-app-conversation");
  const instance = paneInstance();
  expect(instance.active()).toBe(true);
  expect(instance.paneId()).toBe("plugin-app");
  expect(instance.presentationId()).toBe("plugin-app:agent:main:one");
  expect(instance.mcpAppLaunch()).toBe(launch);
  expect(host.querySelector('[role="alert"], [role="status"]')).toBeNull();

  const updated = { ...launch, deepLink: "/updated" };
  set({ launch: updated });
  expect(pane()).toBe(element);
  expect(instance.mcpAppLaunch()).toBe(updated);
});

it("gives another session, connection and an outdated pane a new pane", () => {
  const { set, pane, paneInstance } = mountConversation({ launch });
  const seen = [pane()];
  set({ launch: { ...launch, sessionKey: "agent:main:two" } });
  seen.push(pane());
  set({ connectionRevision: 1 });
  seen.push(pane());
  paneInstance().outdated.set(true);
  TestBed.tick();
  TestBed.tick();
  seen.push(pane());
  expect(new Set(seen).size).toBe(4);
  expect(seen).not.toContain(null);
});

it("says whether the app is missing or the link is wrong, after the search for apps", async () => {
  const found = Promise.withResolvers<void>();
  const { host, set, pane } = mountConversation({
    missingApp: true,
    request: { promise: found.promise },
  });
  expect(pane()).toBeNull();
  expect(host.querySelector('[role="status"]')?.textContent).toContain("Loading");
  found.resolve();
  await vi.waitFor(() => {
    TestBed.tick();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("new chat");
  });
  set({ missingApp: false });
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(
    "OpenClaw couldn’t open an app from this link.",
  );
});
