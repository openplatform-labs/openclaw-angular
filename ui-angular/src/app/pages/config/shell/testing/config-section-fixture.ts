import { NgComponentOutlet } from "@angular/common";
import { Component, inject, input, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import type { RouteLocation } from "@openclaw/uirouter";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ConfigPageId } from "@ui/pages/config/config-sections.ts";
import { onTestFinished } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { ROUTE_PAGE, type RoutePageSource } from "../../../../shell/outlet/route-page";
import { flush } from "../../../agents/state/testing/page-root";
import { ConfigPage } from "../../config.page";
import { ConfigPageService } from "../config-page.service";
import { completeConfigContext, loadedConfigContext } from "./config-page-fixture";
import type { PartialContext } from "./config-page-fixture";

@Component({
  imports: [NgComponentOutlet],
  template: `<ng-container [ngComponentOutlet]="section()" />`,
  providers: [ConfigPageService],
})
class SectionHost {
  readonly section = input.required<Type<unknown>>();
  readonly page = inject(ConfigPageService);
}

type Options = {
  readonly pageId: ConfigPageId;
  /** Search parameters and hash of the address, for example `?section=messages`. */
  readonly address?: string;
  /** Default: a loaded configuration, not connected. */
  readonly context?: PartialContext;
};

function prepare({ pageId, address = "", context: partial }: Options) {
  prepareJsdomForCarbon();
  const context: ApplicationContext = partial
    ? completeConfigContext(partial)
    : loadedConfigContext();
  const locate = (id: ConfigPageId, rest: string): RouteLocation => {
    const { pathname, search, hash } = new URL(`/settings/${id}${rest}`, "http://config.test");
    return { pathname, search, hash };
  };
  const routeId = signal<string>(pageId);
  const location = signal(locate(pageId, address));
  let source: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: APPLICATION_CONTEXT, useValue: context },
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId,
          location,
          presented: signal(true),
          connect: (connected: RoutePageSource) => (source = connected),
        },
      },
    ],
  });
  return {
    context,
    routeId,
    /** What the page told the outlet. */
    source: () => source,
    /** Goes on to another settings page or address. */
    navigate(this: void, id: ConfigPageId, rest = "") {
      routeId.set(id);
      location.set(locate(id, rest));
      flush();
    },
  };
}

function attach(element: HTMLElement, destroy: () => void): HTMLElement {
  document.body.append(element);
  onTestFinished(() => {
    destroy();
    element.remove();
  });
  return element;
}

/** Test support only. A section with the state of its page around it, in the document. */
export function renderConfigSection(section: Type<unknown>, options: Options) {
  const prepared = prepare(options);
  const fixture = TestBed.createComponent(SectionHost);
  fixture.componentRef.setInput("section", section);
  const element = attach(fixture.nativeElement, () => fixture.destroy());
  flush();
  return { ...prepared, fixture, element, page: fixture.componentInstance.page };
}

/** Test support only. The whole settings page, which loads its sections on demand. */
export function renderConfigPage(options: Options) {
  const prepared = prepare(options);
  const fixture = TestBed.createComponent(ConfigPage);
  fixture.componentRef.setInput("routeId", options.pageId);
  const element = attach(fixture.nativeElement, () => fixture.destroy());
  flush();
  return { ...prepared, fixture, element };
}
