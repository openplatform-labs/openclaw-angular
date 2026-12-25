import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RouteLocation } from "@openclaw/uirouter";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createMediaQueryList } from "@ui/test-helpers/media-query.ts";
import { installResizeObserverStub } from "@ui/test-helpers/resize-observer.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_GATEWAY, GatewayService } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageSource } from "../../../../shell/outlet/route-page";
import { NewSessionPage } from "../../new-session.page";
import {
  createDraftPageContext,
  type DraftPageContextOptions,
} from "../../submission/testing/draft-page-harness";

const MODEL = { primary: "openai/fixture" };
export const ONE_AGENT = [{ id: "main", name: "Assistant", model: MODEL }];
const TWO_AGENTS = [...ONE_AGENT, { id: "research", name: "Research", model: MODEL }];

/** Test support only. The page as the outlet shows it, for an address below /new. */
export async function openNewSessionPage(options: DraftPageContextOptions = {}, search = "") {
  installResizeObserverStub();
  vi.stubGlobal("matchMedia", (media: string) => createMediaQueryList(media, false));
  const { context, request } = await createDraftPageContext({ agents: TWO_AGENTS, ...options });
  Object.assign(context, {
    revalidate: vi.fn(async () => undefined),
    settingsAgentSelection: { set: vi.fn() },
    webPush: { snapshot: { supported: false }, subscribe: () => () => undefined },
  });
  const location = signal<RouteLocation>({ pathname: "/new", search, hash: "" });
  let source: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context satisfies ApplicationContext },
      { provide: APPLICATION_GATEWAY, useValue: context.gateway },
      GatewayService,
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("new-session"),
          location,
          presented: signal(true),
          connect: (next: RoutePageSource) => (source = next),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(NewSessionPage);
  fixture.componentRef.setInput("routeId", "new-session");
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    localStorage.clear();
    window.history.replaceState({}, "", "/");
  });
  const settle = async () => {
    for (let round = 0; round < 3; round += 1) {
      TestBed.tick();
      await vi.dynamicImportSettled();
      await new Promise((resolve) => setTimeout(resolve));
    }
    TestBed.tick();
  };
  const page = {
    context,
    element,
    request,
    settle,
    source: () => source,
    destroy: () => fixture.destroy(),
    find: <E extends Element = HTMLElement>(selector: string) => element.querySelector<E>(selector),
    get<E extends Element = HTMLElement>(selector: string): E {
      const found = element.querySelector<E>(selector);
      if (!found) {
        throw new Error(`Nothing matches ${selector}`);
      }
      return found;
    },
    textarea: () => page.get<HTMLTextAreaElement>(".new-session-page__message"),
    eventually: (check: () => void) =>
      vi.waitFor(async () => {
        await settle();
        check();
      }),
    async go(next: string) {
      location.set({ pathname: "/new", search: next, hash: "" });
      await settle();
    },
    async type(value: string) {
      const field = page.textarea();
      field.value = value;
      field.setSelectionRange(value.length, value.length);
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      await settle();
    },
  };
  await settle();
  return page;
}
