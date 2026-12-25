import {
  ApplicationRef,
  createComponent,
  DestroyRef,
  EnvironmentInjector,
  inject,
  inputBinding,
  provideEnvironmentInitializer,
  signal,
  type EnvironmentProviders,
} from "@angular/core";
import { MarkdownViewElement } from "../content/markdown-view-element";
import type { ReleaseView } from "../content/markdown-views";

const TAG = "openclaw-person-reference";

let environment: EnvironmentInjector | undefined;

/** What markdown.ts writes for a mentioned person. It keeps the plain name until the code is here. */
class PersonReferenceElement extends MarkdownViewElement {
  static readonly observedAttributes = ["profile-id", "label"];

  readonly #profileId = signal("");
  readonly #label = signal("");

  attributeChangedCallback(name: string, _previous: string | null, value: string | null): void {
    (name === "label" ? this.#label : this.#profileId).set(value ?? "");
  }

  protected async mountView(isCurrent: () => boolean): Promise<ReleaseView | undefined> {
    const { PersonReference } = await import("./person-reference");
    if (!environment || !isCurrent()) {
      return undefined;
    }
    const application = environment.get(ApplicationRef);
    const hostElement = document.createElement("app-person-reference");
    this.replaceChildren(hostElement);
    const reference = createComponent(PersonReference, {
      environmentInjector: environment,
      hostElement,
      bindings: [inputBinding("profileId", this.#profileId), inputBinding("label", this.#label)],
    });
    application.attachView(reference.hostView);
    return () => {
      reference.destroy();
      this.textContent = this.#label();
    };
  }
}

/** Shows the people whom rendered markdown mentions. Add it to the providers of the app once. */
export function providePersonReferences(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const provided = inject(EnvironmentInjector);
    environment = provided;
    inject(DestroyRef).onDestroy(() => {
      if (environment === provided) {
        environment = undefined;
      }
    });
    if (!customElements.get(TAG)) {
      customElements.define(TAG, PersonReferenceElement);
    }
  });
}
