import {
  ApplicationRef,
  type ComponentRef,
  createComponent,
  DestroyRef,
  EnvironmentInjector,
  inject,
  inputBinding,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from "@angular/core";
import {
  type NativeLinkMenuView,
  registerNativeLinkMenuView,
} from "../../../core/substitutes/native-link-menu";

const TAG = "openclaw-native-link-menu";

let environment: EnvironmentInjector | undefined;

/** In the page as long as the menu is wanted. Its code loads with the first right click. */
class NativeLinkMenuElement extends HTMLElement {
  request: NativeLinkMenuView | undefined;
  #menu: ComponentRef<unknown> | undefined;

  connectedCallback(): void {
    void this.#open();
  }

  disconnectedCallback(): void {
    const menu = this.#menu;
    this.#menu = undefined;
    // It leaves while it closes, and gives the focus back after that.
    queueMicrotask(() => menu?.destroy());
  }

  async #open(): Promise<void> {
    const { request } = this;
    if (!request) {
      return;
    }
    let view: typeof import("./native-link-menu-view");
    try {
      view = await import("./native-link-menu-view");
    } catch (error) {
      request.onClose();
      throw error;
    }
    if (!environment || !this.isConnected || this.#menu) {
      return;
    }
    const hostElement = this.appendChild(document.createElement("app-native-link-menu"));
    this.#menu = createComponent(view.NativeLinkMenuView, {
      environmentInjector: environment,
      hostElement,
      bindings: [inputBinding("request", () => request)],
    });
    environment.get(ApplicationRef).attachView(this.#menu.hostView);
  }
}

/** The menu of links in the desktop applications. Add it to the providers of the app once. */
export function provideNativeLinkMenu(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const provided = inject(EnvironmentInjector);
    environment = provided;
    if (!customElements.get(TAG)) {
      customElements.define(TAG, NativeLinkMenuElement);
    }
    const stop = registerNativeLinkMenuView((request) => {
      const element = document.createElement(TAG);
      if (element instanceof NativeLinkMenuElement) {
        element.request = request;
      }
      return element;
    });
    inject(DestroyRef).onDestroy(() => {
      stop();
      if (environment === provided) {
        environment = undefined;
      }
    });
  });
}
