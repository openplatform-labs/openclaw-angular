import {
  type ComponentRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  getDebugNode,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { normalizeApplicationContext } from "@ui/test-helpers/application-context-fixtures.ts";
import { beforeEach, vi } from "vitest";
import { APPLICATION_GATEWAY, GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { drawInMicrotasks } from "../../link-reader/testing/draw-in-microtasks";
import "../../link-reader/testing/page.setup";
import { AssistantPanelHost } from "../assistant-panel-host";

export * from "@ui/test-helpers/application-context-fixtures.ts";

// Test support only: takes the place of the Solid components and of
// test-helpers/application-context.ts, which assistant-panel.test.ts of ui/src imports.

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const INPUTS = [
  "context",
  "custodianAvailable",
  "homeAvailable",
  "custodianSuppressed",
  "firstUse",
  "pageSessionKey",
  "onNavigate",
  "getPrimaryChatPane",
  "pageAgentId",
  "pageRouteId",
  "pageRouteFailed",
  "minimizeRequestId",
  "store",
] as const;

const contexts = new WeakMap<Element, ApplicationContext>();
let latest: ApplicationContext | null = null;

beforeEach(() => {
  latest = null;
  // For services of the application. The panel itself has the context of the elements around it.
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useFactory: () => latest },
      { provide: APPLICATION_GATEWAY, useFactory: () => latest?.gateway },
    ],
  });
});

function contextOf(element: Element): ApplicationContext | null {
  for (let host: Element | null = element; host; host = host.parentElement) {
    const context = contexts.get(host);
    if (context) {
      return context;
    }
  }
  return null;
}

/** `<openclaw-assistant-panel>` as a custom element. */
class SourcePanelElement extends HTMLElement {
  #component: ComponentRef<AssistantPanelHost> | undefined;
  #injector: EnvironmentInjector | undefined;
  #drawn: () => Promise<boolean> = () => Promise.resolve(false);

  connectedCallback(): void {
    const given = Object.fromEntries(
      INPUTS.filter((name) => Object.hasOwn(this, name)).map((name) => [
        name,
        Reflect.get(this, name),
      ]),
    );
    const application = drawInMicrotasks();
    this.#injector = createEnvironmentInjector(
      [
        { provide: APPLICATION_CONTEXT, useValue: contextOf(this) },
        { provide: APPLICATION_GATEWAY, useFactory: () => contextOf(this)?.gateway },
        GatewayService,
      ],
      TestBed.inject(EnvironmentInjector),
    );
    this.#component = createComponent(AssistantPanelHost, {
      environmentInjector: this.#injector,
      hostElement: this,
    });
    this.#component.setInput("inputs", given);
    application.attachView(this.#component.hostView);
    application.tick();
    this.#waitForContent();
  }

  /** Solid has a part that is loaded already in the same drawing. Here it comes a moment later. */
  #waitForContent(): void {
    const drawn = () => (this.isConnected ? this.#drawn() : Promise.resolve(false));
    this.#drawn = Object.getOwnPropertyDescriptor(this, "updateComplete")!.get!;
    Object.defineProperty(this, "updateComplete", {
      configurable: true,
      get: async () => {
        await drawn();
        await vi.dynamicImportSettled();
        return drawn();
      },
    });
  }

  /** The values that the element has stay on it for the next time. */
  disconnectedCallback(): void {
    const given = INPUTS.map((name) => [name, Reflect.get(this, name)] as const);
    this.#component?.destroy();
    this.#injector?.destroy();
    this.#component = undefined;
    for (const name of Object.keys(Object.getOwnPropertyDescriptors(this))) {
      Reflect.deleteProperty(this, name);
    }
    Object.assign(this, Object.fromEntries(given));
    this.replaceChildren();
  }
}

/** The mascot of Angular has its mood as an input, not on the element. */
Object.defineProperty(HTMLElement.prototype, "mood", {
  configurable: true,
  get(this: HTMLElement) {
    return getDebugNode(this)?.componentInstance?.mood?.();
  },
});

customElements.define("openclaw-assistant-panel", SourcePanelElement);

/** Takes the place of createApplicationContextProvider. A new context goes to the panel in it. */
export function createApplicationContextProvider(context: ApplicationContext) {
  const host = document.createElement("div");
  const provide = (next: ApplicationContext) => {
    latest = normalizeApplicationContext(next);
    contexts.set(host, latest);
  };
  provide(context);
  return Object.assign(host, {
    setContext(next: ApplicationContext) {
      provide(next);
      for (const panel of host.querySelectorAll("openclaw-assistant-panel")) {
        Reflect.set(panel, "context", next);
      }
    },
  });
}
