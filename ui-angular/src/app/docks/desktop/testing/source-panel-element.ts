import {
  type ComponentRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { DesktopClient } from "@ui/components/desktop/desktop-client.ts";
import type { DesktopPanelInputs } from "@ui/components/desktop/desktop-panel-inputs.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { drawInMicrotasks } from "../../link-reader/testing/draw-in-microtasks";
import { createBareContext } from "../../terminal/testing/bare-context";
import type { DesktopPanelElement } from "../desktop-panel";
import { DesktopPanelHost } from "../desktop-panel-host";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const DEFAULTS: DesktopPanelInputs = {
  client: null,
  sessions: undefined,
  available: false,
  suppressed: false,
  documentMode: false,
  presentation: null,
  requestedSource: null,
  sessionKey: null,
  documentControl: false,
  basePath: "",
  suppliedEnvironments: null,
  workspaceControls: false,
  embedded: false,
  presented: false,
  refreshOnPresentation: true,
  runtimeConfig: null,
  onDocumentClose: null,
  onFocusTargetChange: null,
  desktopClientFactory: () => new DesktopClient(),
};

/** Elements of ui/src that have another name here. */
const RENAMED: Readonly<Record<string, string>> = {
  "section.bp": "app-dock-panel.bp",
  "resizable-divider": "app-resizable-divider",
  "openclaw-panel-loading-skeleton": "app-panel-loading-skeleton",
};

type AngularDebug = { getDirectives(element: Element): readonly object[] };
declare global {
  // The debugging tools of Angular, which it adds in a build for development.
  // oxlint-disable-next-line no-var
  var ng: AngularDebug | undefined;
}

const leaving = new Set<SourcePanelElement>();

/** Test support only: `<openclaw-desktop-panel>` as a custom element, for the tests of ui/src. */
export class SourcePanelElement extends HTMLElement {
  #drawn: { component: ComponentRef<DesktopPanelHost>; injector: EnvironmentInjector } | undefined;

  constructor() {
    super();
    Object.assign(this, DEFAULTS);
  }

  /** The component replaces it. Before that, there is no connection to act on. */
  handleToggleRequest(_event: Event): void {}

  /** Everything that was set before is on screen then. */
  get updateComplete(): Promise<void> {
    return Promise.resolve().then(() => {
      if (this.#drawn) {
        drawInMicrotasks().tick();
      }
    });
  }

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
      [
        {
          provide: APPLICATION_CONTEXT,
          useValue: createBareContext({
            sessions: { subscribe: () => () => {}, canonicalListReady: false, state: {} },
          }),
        },
      ],
      TestBed.inject(EnvironmentInjector),
    );
    const given = Object.keys(DEFAULTS).map((name) => [name, Reflect.get(this, name)] as const);
    const component = createComponent(DesktopPanelHost, {
      environmentInjector: injector,
      hostElement: this,
    });
    this.#drawn = { component, injector };
    given.forEach(([name, value]) => component.setInput(name, value));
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
    for (const name of Object.keys(DEFAULTS)) {
      const value: unknown = Reflect.get(this, name);
      Object.defineProperty(this, name, { configurable: true, writable: true, value });
    }
  }

  override querySelector(selector: string): Element | null {
    if (selector === "openclaw-tooltip") {
      return this.#tooltip();
    }
    return super.querySelector(RENAMED[selector] ?? selector);
  }

  /** The tooltip of ui/src is an element around its button. Here it is a directive of the button. */
  #tooltip(): Element | null {
    for (const trigger of super.querySelectorAll("[data-tooltip-trigger]")) {
      const tooltip = globalThis.ng
        ?.getDirectives(trigger)
        .find((directive) => directive instanceof Tooltip);
      const content = tooltip?.content();
      if (tooltip && typeof content === "string") {
        const element = Object.assign(document.createElement("div"), { content });
        element.toggleAttribute("open-on-click", tooltip.options().openOnClick === true);
        return element;
      }
    }
    return null;
  }
}

customElements.define("openclaw-desktop-panel", SourcePanelElement);

export type SourcePanel = DesktopPanelElement & Pick<SourcePanelElement, "updateComplete">;
