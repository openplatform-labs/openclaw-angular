import { runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { CreationComposer as CreationComposerOwner } from "@ui/pages/new-session/creation-composer.ts";
import { onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import {
  createCreationComposerView,
  type CreationComposerView,
} from "../../../new-session/submission/creation-composer-view";
import {
  createTemplatesFixture,
  mountTemplatesPage,
  type TemplatesFixtureOptions,
} from "./templates-fixture";

/**
 * Test support only: what templates-admission.test.ts of ui/src takes from the helpers of the Solid
 * page, from Solid itself and from the view of the follow-ups. source-tests.config.mjs puts this
 * module in their place.
 */
export { workflowOperator } from "./templates-fixture";

export function createPage(options: TemplatesFixtureOptions = {}) {
  const fixture = createTemplatesFixture(options);
  mountTemplatesPage(fixture.context);
  return fixture;
}

export const setupAgentsHomePageTest = (): void => undefined;

export function cleanupAgentsHomePageTest(): void {
  vi.useRealTimers();
  document.body.replaceChildren();
}

type ComposerProps = { readonly composer: CreationComposerOwner };

/** The status and the error of the start with their buttons. */
export function CreationComposer({ composer }: ComposerProps): HTMLElement {
  const view: CreationComposerView = runInInjectionContext(createPageInjector(), () =>
    createCreationComposerView({
      composer: () => composer,
      input: { textarea: () => null, release: () => undefined },
      onOpenImage: () => undefined,
    }),
  );
  const root = document.createElement("section");
  notices.set(root, () => {
    root.replaceChildren(
      ...view.notices().map(({ tone, message, action }) => {
        const alert = document.createElement("div");
        alert.setAttribute("role", tone === "danger" ? "alert" : "status");
        alert.append(Object.assign(document.createElement("p"), { textContent: message }));
        if (action) {
          const button = document.createElement("button");
          button.textContent = action.label;
          button.disabled = action.disabled;
          button.addEventListener("click", () => action.run());
          alert.append(button);
        }
        return alert;
      }),
    );
  });
  return root;
}

const notices = new WeakMap<HTMLElement, () => void>();

/** createComponent() of Solid, for the only component these tests create. */
export const createComponent = <Props>(
  component: (props: Props) => HTMLElement,
  props: Props,
): HTMLElement => component(props);

type RoleOptions = { readonly name?: string };

/** mountSolid() of ui/src/test-helpers, whose queries come from a package that is not here. */
export function mountSolid(render: () => HTMLElement) {
  const root = document.body.appendChild(render());
  const unmount = () => root.remove();
  onTestFinished(unmount);
  const current = () => {
    TestBed.tick();
    notices.get(root)?.();
    return root;
  };
  const roles = (role: string, { name }: RoleOptions) =>
    [
      ...current().querySelectorAll<HTMLElement>(role === "button" ? "button" : `[role="${role}"]`),
    ].filter((element) => name === undefined || element.textContent === name);
  const one = (found: readonly HTMLElement[], what: string): HTMLElement => {
    const [element] = found;
    if (!element || found.length > 1) {
      throw new Error(`Found ${found.length} elements for ${what}: ${root.innerHTML}`);
    }
    return element;
  };
  return {
    container: root,
    unmount,
    getByRole: (role: string, options: RoleOptions = {}) =>
      one(roles(role, options), `${role} ${options.name ?? ""}`),
    queryByRole: (role: string, options: RoleOptions = {}) => roles(role, options)[0] ?? null,
    getByText: (text: string | RegExp) =>
      one(
        [...current().querySelectorAll<HTMLElement>("p")].filter(({ textContent }) =>
          typeof text === "string" ? textContent === text : text.test(textContent),
        ),
        String(text),
      ),
  };
}
