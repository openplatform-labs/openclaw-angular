import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { provideUiDialogs } from "../../../../core/dialogs/ui-dialogs";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { installDialogDom } from "../../../../shared/dialogs/testing/dialog-dom";
import { flush, waitForSettled } from "../../../agents/state/testing/page-root";
import { TemplatesPage } from "../../templates.page";
import {
  createTemplatesFixture,
  templatesRouteProviders,
  type TemplatesFixture,
  type TemplatesFixtureOptions,
} from "./templates-fixture";

/** What the views need and jsdom lacks. Call it before the test creates anything. */
export function installTemplatesDom() {
  const dom = installDialogDom();
  globalThis.IntersectionObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof IntersectionObserver;
  onTestFinished(() => dom.restore());
  return {
    /** Dialogs also wait for animation frames. */
    waitFor: <T>(assertion: () => T) =>
      waitForSettled(async () => {
        await dom.completeFrames();
        return assertion();
      }),
  };
}

export function provideTemplatesContext(fixture: TemplatesFixture): void {
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: fixture.context },
      provideUiDialogs(),
      ...templatesRouteProviders,
    ],
  });
}

/** Shows the real page of an application in which only the gateway is a stand-in. */
export function drawTemplatesPage(options: TemplatesFixtureOptions = {}) {
  const fixture = createTemplatesFixture(options);
  provideTemplatesContext(fixture);
  const page = TestBed.createComponent(TemplatesPage);
  page.componentRef.setInput("routeId", "templates");
  const root = page.nativeElement as HTMLElement;
  document.body.append(root);
  page.autoDetectChanges();
  flush();
  return { ...fixture, page, root };
}

/** The buttons in a part of the page with this name. */
export function buttonsNamed(name: string, root: ParentNode = document): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("button, cds-button")].filter(
    (button) =>
      (button.getAttribute("aria-label") ?? button.textContent)?.replace(/\s+/gu, " ").trim() ===
      name,
  );
}

export function buttonNamed(name: string, root: ParentNode = document): HTMLElement {
  const [button, ...others] = buttonsNamed(name, root);
  if (!button || others.length > 0) {
    throw new Error(`Expected one button "${name}", found ${others.length + (button ? 1 : 0)}.`);
  }
  return button;
}

/** Native and Carbon buttons say in the same property whether they are off. */
export function isDisabled(button: HTMLElement): boolean {
  return Boolean(Reflect.get(button, "disabled"));
}
