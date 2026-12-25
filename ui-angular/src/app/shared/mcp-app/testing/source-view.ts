import {
  ApplicationRef,
  createComponent as createAngularComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  type Type,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createMcpAppView } from "@ui/components/mcp-app-view-owner.ts";
import { normalizeApplicationContext } from "@ui/test-helpers/application-context-fixtures.ts";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import { afterEach } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { getQueriesForElement } from "../../../docks/browser/testing/queries";
import { McpAppPanel as Panel } from "../panel/mcp-app-panel";
import { McpAppConfirmation as Confirmation } from "../view/mcp-app-confirmation";
import { McpAppView as View } from "../view/mcp-app-view";
import { MCP_APP_VIEW_OWNER } from "../view/mcp-app-view-owner";

export * from "@ui/test-helpers/application-context-fixtures.ts";

// Test support only: takes the place of the Solid components and test helpers that the tests of
// ui/src for a running app import. source-tests.config.mjs says of which.

prepareJsdomForCarbon();

type Drawable = { readonly type: Type<unknown>; readonly tag: string };
type Element = Drawable & { readonly props: Readonly<Record<string, unknown>> };
type Wrapper = { readonly context: ApplicationContext };

export const McpAppConfirmation: Drawable = {
  type: Confirmation,
  tag: "app-mcp-app-confirmation",
};
export const McpAppView: Drawable = { type: View, tag: "mcp-app-view" };
export const McpAppPanel: Drawable = { type: Panel, tag: "openclaw-mcp-app-panel" };

const patched = new WeakSet<object>();

/** Draws in a microtask, as Solid does. Angular waits for a timer, which some tests replace. */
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

export function flush(): void {
  drawInMicrotasks().tick();
}

/** What the tests use of solid-js. */
export function createComponent(component: Drawable, props: Element["props"]): Element {
  return { ...component, props };
}

/** Takes the place of test-helpers/solid-application-context.tsx. */
export function createSolidApplicationContextProvider(context: ApplicationContext) {
  return { wrapper: { context: normalizeApplicationContext(context) } satisfies Wrapper };
}

const mounted = new Set<() => void>();
afterEach(() => mounted.forEach((unmount) => unmount()));

/** Takes the place of test-helpers/mount-solid.ts. */
export function mountSolid(
  draw: () => Element,
  options: { wrapper?: Wrapper; container?: HTMLElement } = {},
) {
  const { type, tag, props } = draw();
  const container = options.container ?? document.body.appendChild(document.createElement("div"));
  const context = options.wrapper?.context;
  const injector = createEnvironmentInjector(
    [
      context ? { provide: APPLICATION_CONTEXT, useValue: context } : [],
      { provide: MCP_APP_VIEW_OWNER, useValue: createMcpAppView },
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const component = createAngularComponent(type, {
    environmentInjector: injector,
    hostElement: container.appendChild(document.createElement(tag)),
  });
  for (const [name, value] of Object.entries(props)) {
    component.setInput(name, value);
  }
  const application = drawInMicrotasks();
  application.attachView(component.hostView);
  application.tick();
  const unmount = () => {
    if (mounted.delete(unmount)) {
      component.destroy();
      injector.destroy();
      if (options.container) {
        container.replaceChildren();
      } else {
        container.remove();
      }
    }
  };
  mounted.add(unmount);
  return { ...getQueriesForElement(container), container, unmount };
}

/** Takes the place of test-helpers/solid-settle.ts. */
export function waitForSolid<T>(
  assertion: () => T | Promise<T>,
  options?: Parameters<typeof waitForFast>[1],
): Promise<T> {
  return waitForFast(() => {
    flush();
    return assertion();
  }, options);
}
