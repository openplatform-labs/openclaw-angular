import { TestBed } from "@angular/core/testing";
import { Component, signal } from "@angular/core";
import { provideRouter, Router } from "@angular/router";
import type { WebSearchStatusResult } from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createGatewayRequestMock,
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { expect, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { SearchPage } from "../search.page";

@Component({ template: "" })
class EmptyPage {}

export const searchPath = ["tools", "web", "search"];
export const providerPath = (id: string) => ["plugins", "entries", id, "config", "webSearch"];

export function atPath(path: readonly string[], value: unknown): Record<string, unknown> {
  return path.slice(0, -1).reduceRight((node, key) => ({ [key]: node }), { [path.at(-1)!]: value });
}

export function searchStatus(
  id: string,
  label: string,
  provider: Partial<WebSearchStatusResult["providers"][number]> = {},
  status: Partial<WebSearchStatusResult> = {},
): WebSearchStatusResult {
  return {
    enabled: true,
    provider: null,
    agentId: "main",
    model: { provider: "example", id: "local", runtime: "pi" },
    route: { kind: "managed", provider: id, label, testable: true },
    providers: [
      {
        id,
        pluginId: id,
        label,
        hint: label,
        configured: true,
        installed: true,
        available: true,
        requiresCredential: false,
        credentialSource: "none",
        configPath: providerPath(id),
        ...provider,
      },
    ],
    ...status,
  };
}

export function observable<T>(state: T) {
  const listeners = new Set<() => void>();
  return {
    state,
    publish: () => {
      for (const listener of listeners) listener();
      TestBed.tick();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function editInput(input: HTMLInputElement, value: string, blur = true): void {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  TestBed.tick();
  if (blur) input.blur();
}

/** Waits for what comes from promises. With fake timers it does not move the clock. */
export function waitFor<T>(assertion: () => T): Promise<T> {
  return vi.waitFor(
    () => {
      TestBed.tick();
      return assertion();
    },
    { interval: vi.isFakeTimers() ? 0 : 5, timeout: 3000 },
  );
}

type SelectElement = HTMLElement & { value: string; disabled: boolean };
type ItemElement = HTMLElement & { value: string };

/** The page over a gateway that answers with `respond`. */
export async function mountSearch<R>(options: {
  respond: GatewayRequestHandler;
  runtime: (gateway: ApplicationGateway, snapshot: ApplicationGatewaySnapshot) => R | Promise<R>;
  hello: ApplicationGatewaySnapshot["hello"];
  hash?: string;
  waitReady?: boolean;
  agents?: readonly string[];
  cleanup?: (runtime: R) => void;
}) {
  const pending: { method: string; response: Promise<unknown> }[] = [];
  const request = createGatewayRequestMock((method, params) => {
    const response = Promise.resolve(options.respond(method, params));
    response.catch(() => undefined);
    pending.push({ method, response });
    return response;
  });
  const connection = createApplicationGateway(
    createApplicationGatewaySnapshot({
      phase: "connected",
      client: createTestGatewayClient(request),
      sessionKey: "main",
      hello: options.hello,
    }),
  );
  const { snapshot } = connection.gateway;
  const runtime = await options.runtime(connection.gateway, snapshot);
  const selection = observable<{ selectedId: string | null }>({ selectedId: "main" });
  const navigate = vi.fn();
  const agents = (options.agents ?? ["main", "scout"]).map((id) => ({
    id,
    name: id === "main" ? "Main" : "Scout",
  }));
  const location = { pathname: "/settings/search", search: "", hash: "" };
  const context = {
    basePath: "",
    router: { getState: () => ({ location, matches: [] }), subscribe: () => () => {} },
    gateway: connection.gateway,
    runtimeConfig: runtime,
    overlays: { snapshot: { updateRunning: false, updateReconciliationPending: false } },
    settingsAgentSelection: {
      ...selection,
      set: (id: string) => {
        selection.state.selectedId = id;
        selection.publish();
      },
    },
    navigate,
    agents: { state: { agentsList: { agents } }, subscribe: () => () => {} },
  };
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: "**", component: EmptyPage }]),
      // SAFETY: the page reads nothing else of the context.
      { provide: APPLICATION_CONTEXT, useValue: context as unknown as ApplicationContext },
      {
        provide: ROUTE_PAGE,
        useValue: {
          location: signal(location),
          connect: (next: RoutePageSource) => (route = next),
        },
      },
    ],
  });
  await TestBed.inject(Router).navigateByUrl(`/settings/search${options.hash ?? ""}`);
  const fixture = TestBed.createComponent(SearchPage);
  fixture.componentRef.setInput("routeId", "search");
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  let mounted = true;
  const dispose = () => {
    if (!mounted) return;
    mounted = false;
    fixture.destroy();
    element.remove();
  };
  onTestFinished(() => {
    dispose();
    options.cleanup?.(runtime);
  });
  TestBed.tick();

  const name = (control: Element) =>
    (
      control.getAttribute("aria-label") ??
      control.querySelector(".settings-row__title")?.textContent ??
      control.textContent
    )
      .replace(/\s+/gu, " ")
      .trim();
  const button = (label: string) => {
    const control = [
      ...element.querySelectorAll<HTMLButtonElement>("button, cds-button, a.settings-row"),
    ].find((candidate) => name(candidate) === label);
    if (!control) throw new Error(`No button "${label}"`);
    return control;
  };
  const input = (label: string) =>
    element.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  const field = (label: string) => {
    const control = input(label);
    if (!control) throw new Error(`No field "${label}"`);
    return control;
  };
  const select = (setting: string) =>
    element.querySelector<SelectElement>(`[id="${setting}"] cds-select`);
  const row = (setting: string) => element.querySelector<HTMLElement>(`[id="${setting}"]`);
  const ready = () =>
    waitFor(() => {
      const refresh = button(i18n.t("searchPage.refresh"));
      expect(refresh.getAttribute("aria-busy")).not.toBe("true");
      expect(refresh.disabled).toBe(false);
    });
  const settle = async (includeTests = false) => {
    TestBed.tick();
    await Promise.allSettled(
      pending
        .filter(
          ({ method }) => method !== "config.set" && (includeTests || method !== "webSearch.test"),
        )
        .map(({ response }) => response),
    );
    TestBed.tick();
    await ready();
  };
  if (options.waitReady !== false) await settle();

  return {
    element,
    runtime,
    navigate,
    snapshot,
    gateway: connection,
    row,
    select,
    input,
    field,
    button,
    settle,
    dispose,
    route: () => route,
    alert: () => element.querySelector('[role="alert"]:not(:empty)')?.textContent ?? null,
    /** Carbon draws the heading of a message from a property. */
    notices: () =>
      [...element.querySelectorAll("cds-callout-notification")].map(
        ({ title, textContent }) => `${title}: ${textContent.replace(/\s+/gu, " ").trim()}`,
      ),
    /** The field for the id of a secret reference. It stands in the dialog. */
    identifier() {
      const control = element.querySelector<HTMLInputElement>("openclaw-modal-dialog label input");
      if (!control) throw new Error("The dialog is closed");
      return control;
    },
    calls: (method: string) => request.mock.calls.filter(([called]) => called === method),
    async click(label: string) {
      button(label).click();
      TestBed.tick();
    },
    edit(label: string, value: string, blur = true) {
      const control = field(label);
      editInput(control, value, blur);
      return control;
    },
    choose(setting: string, value: string) {
      const control = select(setting);
      const item = [...(control?.querySelectorAll<ItemElement>("cds-select-item") ?? [])].find(
        (candidate) => candidate.dataset["value"] === value,
      );
      if (!control || !item) throw new Error(`No choice "${value}" in ${setting}`);
      control.dispatchEvent(
        new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: item.value } }),
      );
      TestBed.tick();
    },
    expectStatus: (text: string) =>
      expect(
        [...element.querySelectorAll('[role="status"]')].map((node) => node.textContent),
      ).toContainEqual(expect.stringContaining(text)),
    expectText: (...texts: string[]) => {
      for (const text of texts) expect(element.textContent).toContain(text);
    },
    expectNoText: (...texts: string[]) => {
      for (const text of texts) expect(element.textContent).not.toContain(text);
    },
    replaceConnection() {
      connection.publish({
        ...connection.gateway.snapshot,
        client: createTestGatewayClient(request),
      });
      TestBed.tick();
    },
  };
}
