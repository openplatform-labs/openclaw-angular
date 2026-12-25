import {
  ApplicationRef,
  type ComponentRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ModelSetupRouteData } from "@ui/pages/model-setup/first-run-setup.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ModelSetupPanel } from "../model-setup-panel";

/**
 * Test support only: substitute for ui/src/pages/model-setup/test-helpers/solid-page.test-support.tsx,
 * so that the original tests of the page run here unchanged. Call `disposePages()` after each test.
 */
type PageProps = {
  routeData?: ModelSetupRouteData;
  discoveryOpen?: boolean;
  agentLabel?: string;
  credentialChoices?: readonly string[];
  onClose?: () => void;
};
export type TestModelSetupPage = HTMLElement &
  PageProps & { readonly updateComplete: Promise<boolean> };

const PROPS = ["routeData", "discoveryOpen", "agentLabel", "credentialChoices", "onClose"] as const;
const pages = new Map<TestModelSetupPage, { mount(): void; unmount(): void }>();

export function createPage(context: ApplicationContext): TestModelSetupPage {
  const props: PageProps = {};
  let mounted = false;
  let panel: ComponentRef<ModelSetupPanel> | undefined;

  const root: TestModelSetupPage = Object.assign(document.createElement("div"), {
    updateComplete: Promise.resolve(true),
  });
  Object.defineProperty(root, "updateComplete", {
    get: async () => {
      for (let round = 0; round < 3; round += 1) {
        await Promise.resolve();
        TestBed.tick();
      }
      return true;
    },
  });

  // Solid shows a change at once, and the tests look right after a click.
  const { querySelector, querySelectorAll } = root;
  root.querySelector = (selector: string) => {
    TestBed.tick();
    return querySelector.call(root, selector);
  };
  root.querySelectorAll = (selector: string) => {
    TestBed.tick();
    return querySelectorAll.call(root, selector);
  };

  const update = () => {
    // The panel starts with its route. The page around it waits for that.
    if (!mounted || !props.routeData) {
      return;
    }
    if (!panel) {
      panel = createComponent(ModelSetupPanel, {
        environmentInjector: createEnvironmentInjector(
          [{ provide: APPLICATION_CONTEXT, useValue: context }],
          TestBed.inject(EnvironmentInjector),
        ),
        hostElement: root.appendChild(document.createElement("app-model-setup-panel")),
      });
      panel.instance.closed.subscribe(() => props.onClose?.());
      TestBed.inject(ApplicationRef).attachView(panel.hostView);
    }
    panel.setInput("firstRun", props.routeData.firstRun);
    panel.setInput("discoveryOpen", props.discoveryOpen ?? false);
    panel.setInput("agentLabel", props.agentLabel ?? "");
    panel.setInput("credentialChoices", props.credentialChoices ?? []);
  };
  for (const key of PROPS) {
    Object.defineProperty(root, key, {
      get: () => props[key],
      set: (value: PageProps[typeof key]) => {
        Object.assign(props, { [key]: value });
        update();
      },
    });
  }
  pages.set(root, {
    mount: () => {
      if (!mounted) {
        mounted = true;
        update();
        TestBed.tick();
      }
    },
    unmount: () => {
      mounted = false;
      panel?.destroy();
      panel = undefined;
      root.replaceChildren();
    },
  });
  return root;
}

export function mountModelSetupPage(page: TestModelSetupPage): void {
  const mounted = pages.get(page);
  if (!mounted) {
    throw new Error("Page was not created by this harness");
  }
  mounted.mount();
}

export function unmountModelSetupPage(page: TestModelSetupPage): void {
  pages.get(page)?.unmount();
}

export function disposePages(): void {
  for (const page of pages.values()) {
    page.unmount();
  }
  pages.clear();
}
