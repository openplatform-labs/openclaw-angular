import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  type Provider,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  TerminalGatewayClient,
  TerminalSessionInfo,
} from "@ui/components/terminal/terminal-connection.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import {
  TERMINAL_RENDERER,
  type TerminalController,
  type TerminalControllerOptions,
  type TerminalRenderer,
} from "../renderer";
import type { TerminalPanelInputs } from "../terminal-panel";
import type { TerminalPanelComponentInputs } from "../registration";
import { createBareContext } from "./bare-context";
import { TestTerminalPanel } from "./test-panel.component";

export function createEmulator() {
  return {
    readOnly: false,
    terminal: {
      cols: 100,
      rows: 30,
      viewportY: 0,
      options: {} as { fontFamily?: string },
      renderer: {
        getMetrics: () => ({ height: 10 }),
        setTheme: vi.fn(),
        remeasureFont: vi.fn(),
        render: vi.fn(),
      },
      wasmTerm: {},
      focus: vi.fn(),
      paste: vi.fn(),
      input: vi.fn(),
      scrollLines: vi.fn(),
    },
    write: vi.fn(),
    fit: vi.fn(),
    setReadOnly: vi.fn(),
    dispose: vi.fn(),
  };
}

/** The double as the panel sees it. */
export function asController(emulator: ReturnType<typeof createEmulator>): TerminalController {
  // SAFETY: the double has every member that the panel and its modules of ui/src use.
  return emulator as unknown as TerminalController;
}

/** Test support only: takes the place of ghostty-web, and remembers what it was asked for. */
export function createRendererDouble() {
  const created: {
    options: TerminalControllerOptions;
    emulator: ReturnType<typeof createEmulator>;
  }[] = [];
  const renderer: TerminalRenderer = {
    async createTerminal(options) {
      const emulator = createEmulator();
      created.push({ options, emulator });
      return asController(emulator);
    },
    createColorQueries: async () => ({ observe: () => {}, primeFromReplay: () => {} }),
  };
  return { renderer, created };
}

/** Opens shells one after the other, and lists those that it opened. */
export function createGatewayDouble() {
  const sessions: TerminalSessionInfo[] = [];
  const listeners = new Set<Parameters<TerminalGatewayClient["addEventListener"]>[0]>();
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    switch (method) {
      case "terminal.open": {
        const opened = {
          sessionId: `session-${sessions.length + 1}`,
          agentId: "main",
          shell: "/bin/zsh",
          cwd: "/work",
          confined: false,
        };
        sessions.push({ ...opened, attached: true, createdAtMs: 1 });
        return opened;
      }
      case "terminal.list":
        return { sessions: [...sessions] };
      default:
        return { ok: true, params };
    }
  });
  const client: TerminalGatewayClient = {
    forceReconnect: vi.fn(),
    // SAFETY: the double answers each method that the panel calls with the type it expects.
    request: request as TerminalGatewayClient["request"],
    addEventListener(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    client,
    listeners,
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    emit(event: string, payload: unknown) {
      for (const listener of listeners) {
        listener({ event, payload });
      }
    },
  };
}

/** Draws a panel as a component on its element, in `parent`. */
export function mountPanel(
  inputs: TerminalPanelInputs,
  options: {
    parent?: Element | DocumentFragment;
    renderer?: TerminalRenderer;
    mounted?: TerminalPanelComponentInputs["mounted"];
    providers?: Provider[];
  } = {},
) {
  const environmentInjector = createEnvironmentInjector(
    [
      { provide: APPLICATION_CONTEXT, useFactory: () => createBareContext() },
      ...(options.renderer ? [{ provide: TERMINAL_RENDERER, useValue: options.renderer }] : []),
      ...(options.providers ?? []),
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const hostElement = document.createElement("openclaw-terminal-panel");
  (options.parent ?? document.body).append(hostElement);
  const component = createComponent(TestTerminalPanel, { environmentInjector, hostElement });
  component.setInput("inputs", inputs);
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
  return {
    panel,
    element: panel.element,
    destroy,
    setInputs: (next: TerminalPanelInputs) => component.setInput("inputs", next),
    find: (selector: string) => hostElement.querySelector<HTMLElement>(selector),
    button(label: string): HTMLButtonElement {
      const button = hostElement.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
      if (!button) {
        throw new Error(`Missing the button "${label}"`);
      }
      return button;
    },
  };
}

/** The panel remembers its place, its terminals and its waiting actions in the browser. */
export function forgetPanels(): void {
  localStorage.clear();
  sessionStorage.clear();
}
