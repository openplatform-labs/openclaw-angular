import {
  ApplicationRef,
  type ComponentRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import terminalStyles from "@ui/components/terminal/terminal-panel.css?inline";
import { normalizeApplicationContext } from "@ui/test-helpers/application-context-fixtures.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { TerminalPanelInputs } from "../terminal-panel";
import { createBareContext } from "./bare-context";
import { TestTerminalPanel } from "./test-panel.component";

const INPUTS = [
  "gatewayConnected",
  "mobile",
  "client",
  "agentId",
  "sessionKey",
  "available",
  "suppressed",
  "themeMode",
  "basePath",
  "fullscreen",
  "embedded",
  "openingInput",
  "onClose",
  "tabsInHeader",
  "page",
  "routeTarget",
] as const satisfies readonly (keyof TerminalPanelInputs)[];

const patched = new WeakSet<object>();

/** Draws in a microtask, as Solid does. Angular waits for a timer, which these tests replace. */
function drawInMicrotasks(): ApplicationRef {
  const application = TestBed.inject(ApplicationRef);
  const scheduler = TestBed.inject(ChangeDetectionScheduler);
  if (!patched.has(scheduler)) {
    patched.add(scheduler);
    const notify = scheduler.notify.bind(scheduler);
    let waiting = false;
    scheduler.notify = (source) => {
      notify(source);
      if (!waiting) {
        waiting = true;
        queueMicrotask(() => {
          waiting = false;
          if (!application.destroyed) {
            application.tick();
          }
        });
      }
    };
  }
  return application;
}

const contexts = new WeakMap<Element, ApplicationContext>();

function contextOf(element: Element): ApplicationContext {
  for (let host: Element | null = element; host; host = host.parentElement) {
    const context = contexts.get(host);
    if (context) {
      return context;
    }
  }
  return createBareContext();
}

const leaving = new Set<SourcePanelElement>();

/** Test support only: `<openclaw-terminal-panel>` as a custom element, for the tests of ui/src. */
class SourcePanelElement extends HTMLElement {
  #drawn: { component: ComponentRef<TestTerminalPanel>; injector: EnvironmentInjector } | undefined;

  connectedCallback(): void {
    // A panel that left goes first, as it does when Angular replaces one component with another.
    for (const panel of leaving) {
      if (panel !== this) {
        panel.erase();
      }
    }
    if (this.#drawn) {
      return;
    }
    const application = drawInMicrotasks();
    const injector = createEnvironmentInjector(
      [{ provide: APPLICATION_CONTEXT, useValue: contextOf(this) }],
      TestBed.inject(EnvironmentInjector),
    );
    const given = Object.fromEntries(
      INPUTS.filter((name) => name in this).map((name) => [name, Reflect.get(this, name)]),
    );
    const component = createComponent(TestTerminalPanel, {
      environmentInjector: injector,
      hostElement: this,
    });
    this.#drawn = { component, injector };
    component.setInput("inputs", given);
    application.attachView(component.hostView);
    application.tick();
  }

  /** Moving the element inside the document keeps the panel. */
  disconnectedCallback(): void {
    leaving.add(this);
    queueMicrotask(() => {
      if (leaving.delete(this) && !this.isConnected) {
        this.erase();
      }
    });
  }

  erase(): void {
    leaving.delete(this);
    const drawn = this.#drawn;
    this.#drawn = undefined;
    drawn?.component.destroy();
    drawn?.injector.destroy();
    this.replaceChildren();
  }
}

customElements.define("openclaw-terminal-panel", SourcePanelElement);
document.head.append(
  Object.assign(document.createElement("style"), { textContent: terminalStyles }),
);

/** Takes the place of terminal-panel-registration.tsx. */
export const TerminalPanelHost = { Element: SourcePanelElement };

/** Takes the place of createApplicationContextProvider of test-helpers/application-context.ts. */
export function createApplicationContextProvider(context: ApplicationContext) {
  const host = document.createElement("div");
  contexts.set(host, normalizeApplicationContext(context));
  return Object.assign(host, {
    setContext(next: ApplicationContext) {
      contexts.set(host, normalizeApplicationContext(next));
      for (const panel of host.querySelectorAll("openclaw-terminal-panel")) {
        if (panel instanceof SourcePanelElement) {
          const { parentNode, nextSibling } = panel;
          // Angular takes the element of a destroyed component out of the document.
          panel.erase();
          parentNode?.insertBefore(panel, nextSibling);
        }
      }
    },
  });
}
