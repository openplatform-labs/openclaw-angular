import { type ComponentRef, createComponent, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { LinkReaderPanelHost } from "../panel/link-reader-panel-host";
import { drawInMicrotasks } from "./draw-in-microtasks";

const INPUTS = [
  "client",
  "available",
  "agentId",
  "readers",
  "suppressed",
  "embedded",
  "mobile",
  "presented",
  "tabsInHeader",
  "sessionKey",
  "onClose",
  "onScrollPortRef",
];

const leaving = new Set<SourcePanelElement>();

function eraseLeaving(): void {
  for (const panel of leaving) {
    if (!panel.isConnected) {
      panel.erase();
    }
  }
}

/**
 * Test support only: `<openclaw-link-reader-panel>` as a custom element, for the tests of ui/src.
 * Takes the place of ui/src/components/link-reader-panel.tsx.
 */
class SourcePanelElement extends HTMLElement {
  #component: ComponentRef<LinkReaderPanelHost> | undefined;

  connectedCallback(): void {
    // A panel that left goes first, as it does when Angular replaces one component with another.
    eraseLeaving();
    if (this.#component) {
      return;
    }
    const application = drawInMicrotasks(eraseLeaving);
    const inputs = Object.fromEntries(
      INPUTS.filter((name) => name in this).map((name) => [name, Reflect.get(this, name)]),
    );
    this.#component = createComponent(LinkReaderPanelHost, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
      hostElement: this,
    });
    this.#component.setInput("inputs", inputs);
    application.attachView(this.#component.hostView);
    application.tick();
  }

  /** Moving the element inside the document keeps the panel. */
  disconnectedCallback(): void {
    leaving.add(this);
    queueMicrotask(() => {
      eraseLeaving();
      leaving.delete(this);
    });
  }

  erase(): void {
    leaving.delete(this);
    const component = this.#component;
    this.#component = undefined;
    component?.destroy();
    this.replaceChildren();
  }
}

if (!customElements.get("openclaw-link-reader-panel")) {
  customElements.define("openclaw-link-reader-panel", SourcePanelElement);
}
