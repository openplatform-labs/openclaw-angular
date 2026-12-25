import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { meetingPage as paginatedMeetingPage } from "@ui/test-helpers/transcripts.test-support.ts";
import { expect, onTestFinished, vi } from "vitest";
import {
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { MeetingsPage } from "../meetings.page";

export const meetingPage = { ...paginatedMeetingPage, nextCursor: null };

/** What the page sends with a request for transcripts. */
export type TranscriptParams = {
  selector?: string;
  cursor?: string;
  limit?: number;
  query?: string;
  format?: string;
  includeUtterances?: boolean;
};

/** A request handler with typed parameters, and its calls. */
export function meetingsRequest(handler: (method: string, params: TranscriptParams) => unknown) {
  // SAFETY: the page sends only the parameters of these methods.
  return vi.fn<RequestHandler>(async (method, params) =>
    handler(method, params as TranscriptParams),
  );
}

/** Timers must be fake. The address changes only through `setSearch` and the page itself. */
export async function mountMeetings(
  request: RequestHandler,
  search = "",
  options: Partial<ApplicationGatewaySnapshot> & { scopes?: readonly string[] } = {},
) {
  const { scopes = ["operator.admin"], ...patch } = options;
  const { gateway, publish } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      phase: "connected",
      client: gatewayClient(request),
      hello: gatewayHello([], scopes),
      ...patch,
    }),
  );
  const location = signal({ pathname: "/meetings", search, hash: "" });
  const navigate = vi.fn(async (routeId: string, target: { search?: string; hash?: string }) => {
    if (routeId === "meetings") location.update((now) => ({ ...now, search: target.search ?? "" }));
    return true;
  });
  const href = (routeId: string, target: { search?: string; hash?: string } = {}) =>
    `/${routeId === "communications" ? "settings/" : ""}${routeId}${target.search ?? ""}${target.hash ?? ""}`;
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      { provide: NavigationService, useValue: { location, navigate, href } },
      {
        provide: ROUTE_PAGE,
        useValue: { location, connect: (next: RoutePageSource) => (route = next) },
      },
    ],
  });
  const pane = document.createElement("main");
  document.body.append(pane);
  const fixture = TestBed.createComponent(MeetingsPage);
  fixture.componentRef.setInput("routeId", "meetings");
  const page: HTMLElement = fixture.nativeElement;
  pane.append(page);
  const unmount = () => {
    if (!pane.isConnected) return;
    fixture.destroy();
    pane.remove();
  };
  onTestFinished(unmount);

  /** Draws the page after what is due now, or in `ms`, has run. */
  const settle = async (ms = 0) => {
    for (let turn = 0; turn < 4; turn++) {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(turn === 0 ? ms : 0);
    }
    TestBed.tick();
  };
  await settle();

  /** With the titles of notifications, which are in their shadow. */
  const text = (selector = ".transcripts-workspace") => {
    const element = page.querySelector(selector);
    const titles = [...(element?.querySelectorAll("cds-callout-notification") ?? [])].map(
      ({ title }) => title,
    );
    return [...titles, element?.textContent].join(" ").replace(/\s+/gu, " ").trim();
  };
  const get = <T extends Element = HTMLElement>(selector: string, scope: ParentNode = page) => {
    const element = scope.querySelector<T>(selector);
    if (!element) throw new Error(`Nothing matches ${selector}`);
    return element;
  };
  const button = (label: string, scope: ParentNode = page) => {
    const found = [...scope.querySelectorAll<HTMLButtonElement>("button, cds-button")].find(
      (element) =>
        element.textContent.trim() === label || element.getAttribute("aria-label") === label,
    );
    if (!found) throw new Error(`Missing button: ${label}`);
    return found;
  };
  const field = (name: string) =>
    get<HTMLInputElement>(
      name === "query"
        ? ".transcripts-filters cds-search"
        : name === "find"
          ? ".transcripts-search cds-search"
          : `[name="${name}"]`,
    );
  return {
    page,
    pane,
    request,
    navigate,
    settle,
    text,
    get,
    button,
    field,
    unmount,
    route: () => route,
    search: () => location().search,
    async setSearch(next: string) {
      location.update((now) => ({ ...now, search: next }));
      await settle();
    },
    async publish(next: Partial<ApplicationGatewaySnapshot>) {
      publish({ ...gateway.snapshot, ...next });
      await settle();
    },
    async click(target: HTMLElement | string, scope?: ParentNode) {
      (typeof target === "string" ? button(target, scope) : target).click();
      await settle();
    },
    async enter(name: string, value: string) {
      const element = field(name);
      element.value = value;
      element.dispatchEvent(
        name === "query" || name === "find"
          ? new CustomEvent("cds-search-input", { bubbles: true, detail: { value } })
          : new Event("input", { bubbles: true }),
      );
      await settle();
      return element;
    },
    /** Presses Enter in the field. */
    async submit(name: string) {
      const element = field(name);
      await customElements.whenDefined("cds-search");
      const inner = element.shadowRoot?.querySelector("input") ?? element;
      inner.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      );
      await settle();
    },
    async selectTab(tab: "text" | "summary") {
      get(`#transcript-reader-tab-${tab}`).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await settle();
    },
    selectedTab: () => get("#transcript-reader-panel").getAttribute("aria-labelledby"),
    speech: () =>
      [...page.querySelectorAll(".transcripts-utterances p")].map((line) => line.textContent),
    rows: () => [...page.querySelectorAll<HTMLElement>(".meetings-row")],
    busy: () => page.querySelector(".transcripts-reader")?.getAttribute("aria-busy"),
  };
}

export const count = (request: RequestHandler, method: string) =>
  vi.mocked(request).mock.calls.filter(([name]) => name === method).length;

export function expectRequest(
  request: RequestHandler,
  method: string,
  params: Readonly<Record<string, unknown>>,
) {
  expect(request).toHaveBeenCalledWith(method, expect.objectContaining(params), expect.anything());
}
