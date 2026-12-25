import {
  ApplicationRef,
  type ComponentRef,
  createComponent as createAngularComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  type Provider,
  signal,
  type Type,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { normalizeApplicationContext } from "@ui/test-helpers/application-context-fixtures.ts";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import { afterEach } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { BrowserPanelHost as PanelComponent } from "../browser-panel-host";
import { getQueriesForElement } from "./queries";
import { CHROME_PROPS, TestChrome, type TestChromeProps } from "./test-chrome.component";

export * from "@ui/test-helpers/application-context-fixtures.ts";
export { getQueriesForElement };

// Test support only: takes the place of the Solid components and test helpers that the browser
// tests of ui/src import. source-tests.config.mjs says of which.

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const INPUTS = [
  "client",
  "available",
  "remoteAvailable",
  "suppressed",
  "resourceBasePath",
  "authToken",
  "embedded",
  "tabsInHeader",
  "mobilePresentation",
  "fetchFavicon",
  "presented",
  "refreshOnPresentation",
  "agentId",
  "sessionKey",
  "sessionTabs",
  "preferredTab",
  "fixedTab",
  "dashboardTarget",
] as const;
const MEMBERS = [
  "browserPanelIsOpen",
  "toggle",
  "handleToggleRequest",
  "selectHostedTab",
  "closeHostedTab",
  "hostedTabs",
  "activeHostedTabId",
  "updateComplete",
] as const;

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

export function flush(): void {
  drawInMicrotasks().tick();
}

const contexts = new WeakMap<Element, ApplicationContext>();

function contextOf(element: Element): ApplicationContext | null {
  for (let host: Element | null = element; host; host = host.parentElement) {
    const context = contexts.get(host);
    if (context) {
      return context;
    }
  }
  return null;
}

type Drawn = { readonly component: ComponentRef<unknown>; readonly injector: EnvironmentInjector };

function draw(component: Type<unknown>, element: HTMLElement, providers: Provider[] = []): Drawn {
  const injector = createEnvironmentInjector(
    // The view asks for it, and is drawn once the element is in its place.
    [{ provide: APPLICATION_CONTEXT, useFactory: () => contextOf(element) }, ...providers],
    TestBed.inject(EnvironmentInjector),
  );
  return {
    injector,
    component: createAngularComponent(component, {
      environmentInjector: injector,
      hostElement: element,
    }),
  };
}

/** `<openclaw-browser-panel>` as a custom element. Its component comes with the first use. */
class SourcePanelElement extends HTMLElement {
  #drawn: Drawn | undefined;
  #attached = false;

  connectedCallback(): void {
    this.prepare();
    if (this.#drawn && !this.#attached) {
      this.#attached = true;
      const application = drawInMicrotasks();
      application.attachView(this.#drawn.component.hostView);
      application.tick();
    }
  }

  /** Moving the element inside the document keeps the panel. */
  disconnectedCallback(): void {
    queueMicrotask(() => {
      if (!this.isConnected) {
        this.erase();
      }
    });
  }

  /** The panel then defines the members on the element itself. */
  prepare(): void {
    if (this.#drawn) {
      return;
    }
    const given: Record<string, unknown> = Object.fromEntries(
      INPUTS.filter((name) => Object.hasOwn(this, name)).map((name) => [
        name,
        Reflect.get(this, name),
      ]),
    );
    if (this.hasAttribute("embedded")) {
      given["embedded"] = true;
    }
    this.#drawn = draw(PanelComponent, this);
    this.#drawn.component.setInput("inputs", given);
  }

  erase(): void {
    const drawn = this.#drawn;
    this.#drawn = undefined;
    this.#attached = false;
    drawn?.component.destroy();
    drawn?.injector.destroy();
    this.replaceChildren();
  }
}

for (const name of [...INPUTS, ...MEMBERS]) {
  Object.defineProperty(SourcePanelElement.prototype, name, {
    configurable: true,
    get(this: SourcePanelElement) {
      this.prepare();
      return Object.hasOwn(this, name) ? Reflect.get(this, name) : undefined;
    },
    set(this: SourcePanelElement, value: unknown) {
      this.prepare();
      if (Object.hasOwn(this, name)) {
        Reflect.set(this, name, value);
      }
    },
  });
}
customElements.define("openclaw-browser-panel", SourcePanelElement);

/** Takes the place of browser-panel-registration.tsx. */
export const BrowserPanelHost = { Element: SourcePanelElement };

/** Takes the place of createApplicationContextProvider of test-helpers/application-context.ts. */
export function createApplicationContextProvider(context: ApplicationContext) {
  const host = document.createElement("div");
  contexts.set(host, normalizeApplicationContext(context));
  return Object.assign(host, {
    setContext(next: ApplicationContext) {
      contexts.set(host, normalizeApplicationContext(next));
      for (const panel of host.querySelectorAll("openclaw-browser-panel")) {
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

/** Takes the place of BrowserPanelChrome of browser-panel-render.tsx. */
export const BrowserPanelChrome = Symbol("BrowserPanelChrome");

type Chrome = { readonly mount: (container: HTMLElement) => () => void };

/** What the tests use of solid-js. */
export function createSignal<T>(initial: T) {
  const value = signal(initial);
  return [() => value(), (next: T) => value.set(next)] as const;
}

export function createComponent(_chrome: symbol, props: TestChromeProps): Chrome {
  return {
    mount(container) {
      const element = container.appendChild(document.createElement("app-test-chrome"));
      const drawn = draw(TestChrome, element, [{ provide: CHROME_PROPS, useValue: props }]);
      const application = drawInMicrotasks();
      application.attachView(drawn.component.hostView);
      application.tick();
      return () => {
        drawn.component.destroy();
        drawn.injector.destroy();
      };
    },
  };
}

const mounted = new Set<() => void>();
afterEach(() => {
  for (const unmount of mounted) {
    unmount();
  }
});

/** Takes the place of test-helpers/mount-solid.ts. */
export function mountSolid(view: () => Node | Node[] | Chrome) {
  const container = document.body.appendChild(document.createElement("div"));
  const content = view();
  const release = "mount" in content ? content.mount(container) : undefined;
  if (!("mount" in content)) {
    container.append(...[content].flat());
  }
  const unmount = () => {
    if (mounted.delete(unmount)) {
      release?.();
      for (const panel of container.querySelectorAll("openclaw-browser-panel")) {
        if (panel instanceof SourcePanelElement) {
          panel.erase();
        }
      }
      container.replaceChildren();
      container.remove();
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
