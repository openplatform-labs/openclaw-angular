import { runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { toastOwnerFor } from "@ui/lib/toast.ts";
import { onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { ToastHostElement } from "../../../../core/toasts/toast-host.element";
import { getQueriesForElement } from "../../../../docks/browser/testing/queries";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { Logbook } from "../logbook";
import { LogbookConnection } from "../state/logbook-connection";
import { createLogbook } from "../state/logbook-state";

/** Test support only. */
prepareJsdomForCarbon();
prepareJsdomForPopovers();

export const NEVER = new Promise<void>(() => {});

/** Draws what changed. Also works while the test controls the time. */
export function flush(): void {
  TestBed.tick();
}

export async function waitFor(check: () => void): Promise<void> {
  await vi.waitFor(() => {
    flush();
    check();
  });
}

export async function advance(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  flush();
}

/** The Logbook on one connection. */
export function mountLogbook(client: GatewayBrowserClient | null, retired = NEVER) {
  TestBed.configureTestingModule({
    providers: [{ provide: LogbookConnection, useValue: { client, retired: () => retired } }],
  });
  const fixture = TestBed.createComponent(Logbook);
  flush();
  return { ...logbookQueries(fixture.nativeElement), destroy: () => fixture.destroy() };
}

export function logbookQueries(container: HTMLElement) {
  const queries = getQueriesForElement(container);
  const field = () => {
    const input = container
      .querySelector("cds-text-input")
      ?.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!input) throw new Error("The field for a question is not drawn yet");
    return input;
  };
  return {
    ...queries,
    container,
    button: (name: string) => queries.getByRole("button", { name }) as HTMLButtonElement,
    queryButton: (name: string) => queries.queryByRole("button", { name }),
    query: <T extends HTMLElement>(selector: string) => container.querySelector<T>(selector),
    all: <T extends HTMLElement>(selector: string) => [...container.querySelectorAll<T>(selector)],
    text: (selector: string) =>
      container.querySelector(selector)?.textContent.replace(/\s+/gu, " ").trim(),
    field,
    type(question: string) {
      const input = field();
      input.value = question;
      input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      flush();
    },
  };
}

export type LogbookPage = ReturnType<typeof mountLogbook>;

/** The model alone, with an owner that the test can end. */
export function createModel(client: GatewayBrowserClient) {
  const injector = createPageInjector();
  const model = runInInjectionContext(injector, () => createLogbook(client));
  return Object.assign(model, { dispose: () => injector.destroy() });
}

/** The notices, the newest last. */
export function watchToasts() {
  const element = new ToastHostElement();
  document.body.append(element);
  const show = vi.spyOn(toastOwnerFor(element), "show").mockReturnValue();
  onTestFinished(() => element.remove());
  return show;
}
