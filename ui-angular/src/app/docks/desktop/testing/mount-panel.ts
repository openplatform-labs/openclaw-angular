import { type ComponentRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { DesktopClient } from "@ui/components/desktop/desktop-client.ts";
import type { DesktopPanelInputs } from "@ui/components/desktop/desktop-panel-inputs.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createBareContext } from "../../terminal/testing/bare-context";
import { DesktopPanelHost } from "../desktop-panel-host";
import {
  createConnectionHandle,
  createGatewayClient,
  desktopEnvironment,
} from "./desktop-fixtures";

// Test support only: the component as a page uses it, with a Gateway and a screen that answer.

type Connect = DesktopClient["connect"];
type Answers = Record<string, (params: unknown) => unknown>;

export type SessionRow = { key: string; sessionId?: string; label?: string };

/** The store with the sessions of the Gateway, whose complete list has arrived. */
export function createSessionRoster(client: () => unknown) {
  const listeners = new Set<() => void>();
  const store = {
    canonicalListReady: true,
    state: { result: { sessions: [] as SessionRow[] }, resultCached: false },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    captureConnectionScope: () => ({ client: client() }),
    update(sessions: SessionRow[], changes: { ready?: boolean; cached?: boolean } = {}) {
      store.canonicalListReady = changes.ready ?? true;
      store.state = { result: { sessions }, resultCached: changes.cached ?? false };
      listeners.forEach((listener) => listener());
    },
  };
  return store;
}

export function createDesktopGateway(answers: Answers = {}) {
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    const answer = answers[method];
    if (answer) {
      return answer(params);
    }
    switch (method) {
      case "environments.list":
        return { environments: [desktopEnvironment] };
      case "environments.status":
        return desktopEnvironment;
      case "desktop.observe":
        return { transport: "rfb", wsPath: "/desktop/observe", control: false };
      default:
        throw new Error(`Unexpected request ${method}`);
    }
  });
  return { ...createGatewayClient(request), request };
}

/** A screen that connects at once, with the canvas of the client in its place. */
export function createScreen() {
  const handle = createConnectionHandle();
  const connect = vi.fn<Connect>(async (options) => {
    options.target.append(document.createElement("canvas"));
    options.onConnect?.();
    return handle;
  });
  return { handle, connect, factory: () => ({ connect }) };
}

export function mountDesktop(
  inputs: Partial<DesktopPanelInputs> & { mounted?: () => () => void } = {},
  answers: Answers = {},
) {
  const gateway = createDesktopGateway(answers);
  const screen = createScreen();
  const client = signal<unknown>(gateway.client);
  const roster = createSessionRoster(client);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useFactory: () => createBareContext({ sessions: roster }),
      },
    ],
  });
  const fixture = TestBed.createComponent(DesktopPanelHost);
  const component: ComponentRef<DesktopPanelHost> = fixture.componentRef;
  const set = (values: Partial<DesktopPanelInputs>) => {
    for (const [name, value] of Object.entries(values)) {
      component.setInput(name, value);
    }
  };
  set({
    client: gateway.client,
    available: true,
    desktopClientFactory: screen.factory,
    ...inputs,
  });
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  onTestFinished(() => {
    fixture.destroy();
    host.remove();
  });
  const settle = async () => {
    for (let round = 0; round < 5; round += 1) {
      await Promise.resolve();
      TestBed.tick();
      await fixture.whenStable();
    }
  };
  const query = <T extends HTMLElement = HTMLElement>(selector: string) => {
    const element = host.querySelector<T>(selector);
    if (!element) {
      throw new Error(`Nothing matches ${selector} in ${host.textContent}`);
    }
    return element;
  };
  const byName = (name: string) =>
    [...host.querySelectorAll<HTMLElement>("button, a, select, [role]")].find(
      (element) => (element.getAttribute("aria-label") ?? element.textContent).trim() === name,
    );
  return { ...gateway, screen, roster, fixture, host, set, settle, query, byName };
}
