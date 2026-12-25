import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  type Provider,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { TerminalPanelComponentInputs } from "../registration";
import { TERMINAL_RENDERER, type TerminalRenderer } from "../renderer";
import type { TerminalPanelInputs } from "../terminal-panel";
import { TerminalPanelHost } from "../terminal-panel-host";
import { createBareContext } from "./bare-context";
import { createGatewayDouble, createRendererDouble } from "./mount-panel";

/** Test support only: the real panel, with doubles for the Gateway and the emulator. */
export function mountHost(
  inputs: TerminalPanelInputs = {},
  options: {
    gateway?: ReturnType<typeof createGatewayDouble>;
    renderer?: TerminalRenderer;
    mounted?: TerminalPanelComponentInputs["mounted"];
    providers?: Provider[];
  } = {},
) {
  const { renderer, created } = createRendererDouble();
  const gateway = options.gateway ?? createGatewayDouble();
  const environmentInjector = createEnvironmentInjector(
    [
      { provide: APPLICATION_CONTEXT, useFactory: () => createBareContext() },
      { provide: TERMINAL_RENDERER, useValue: options.renderer ?? renderer },
      ...(options.providers ?? []),
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const hostElement = document.createElement("openclaw-terminal-panel");
  document.body.append(hostElement);
  const component = createComponent(TerminalPanelHost, { environmentInjector, hostElement });
  const all = (next: TerminalPanelInputs) => ({ available: true, client: gateway.client, ...next });
  component.setInput("inputs", all(inputs));
  component.setInput("mounted", options.mounted);
  TestBed.inject(ApplicationRef).attachView(component.hostView);
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) {
      destroyed = true;
      component.destroy();
      environmentInjector.destroy();
      hostElement.remove();
    }
  };
  onTestFinished(destroy);
  const { panel } = component.instance;
  const find = (selector: string) => hostElement.querySelector<HTMLElement>(selector);
  return {
    panel,
    element: panel.element,
    gateway,
    created,
    destroy,
    find,
    setInputs: (next: TerminalPanelInputs) => component.setInput("inputs", all(next)),
    button: (label: string) => findButton(hostElement, label),
    /** Waits for a running shell in the open panel. */
    async live() {
      await vi.waitFor(() => expect(panel.attached()).toBe(true));
      if (!panel.element.terminalPanelOpen) {
        panel.element.toggle();
      }
      await vi.waitFor(() => expect(panel.element.hostedTabs[0]?.className).toBe("is-live"));
      await vi.waitFor(() => expect(find(".tp-host")).not.toBeNull());
      await settled();
    },
  };
}

export function findButton(parent: ParentNode, label: string): HTMLButtonElement {
  const button = parent.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!button) {
    throw new Error(`Missing the button "${label}"`);
  }
  return button;
}

export const settled = () => TestBed.inject(ApplicationRef).whenStable();
