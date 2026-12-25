import {
  ApplicationRef,
  createComponent,
  EnvironmentInjector,
  type ComponentRef,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { LobsterPetProps } from "@ui/components/lobster-pet-contract.ts";
import { LobsterPet } from "../lobster-pet";
import { prepareJsdomForBrand } from "./browser";

/**
 * Test support only: substitute for ui/src/components/lobster-pet.tsx, so that its original tests
 * run against the Angular component. An element takes the properties and shows the component while
 * it is in the page.
 */
const INPUTS = [
  "composerElements",
  "seed",
  "mode",
  "visitsEnabled",
  "residentEnabled",
  "critters",
  "critterArtwork",
  "floorEnabled",
  "runOutcome",
  "soundsEnabled",
  "gatewayVersion",
] as const satisfies readonly (keyof LobsterPetProps)[];

class LobsterPetElement extends HTMLElement {
  readonly #values = new Map<string, unknown>();
  #component: ComponentRef<LobsterPet> | undefined;

  static {
    for (const name of INPUTS) {
      Object.defineProperty(this.prototype, name, {
        get(this: LobsterPetElement) {
          return this.#values.get(name);
        },
        set(this: LobsterPetElement, value: unknown) {
          this.#values.set(name, value);
          this.#component?.setInput(name, value);
        },
      });
    }
  }

  get updateComplete(): Promise<boolean> {
    return Promise.resolve().then(() => {
      TestBed.tick();
      return true;
    });
  }

  connectedCallback(): void {
    if (this.#component) {
      return;
    }
    const component = createComponent(LobsterPet, {
      hostElement: this,
      environmentInjector: TestBed.inject(EnvironmentInjector),
    });
    this.#component = component;
    for (const [name, value] of this.#values) {
      component.setInput(name, value);
    }
    TestBed.inject(ApplicationRef).attachView(component.hostView);
  }

  disconnectedCallback(): void {
    queueMicrotask(() => {
      if (!this.isConnected) {
        this.#component?.destroy();
        this.#component = undefined;
      }
    });
  }
}

prepareJsdomForBrand();
customElements.define("openclaw-lobster-pet", LobsterPetElement);
