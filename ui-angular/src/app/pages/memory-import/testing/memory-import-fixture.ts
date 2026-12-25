import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  MemoryMigrationProviderPlan,
  MigrationsMemoryApplyResult,
} from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { expect, type Mock, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { MemoryImportPage } from "../memory-import.page";

type AgentsList = NonNullable<ApplicationContext["agents"]["state"]["agentsList"]>;
type Params = { agentId?: string; overwrite?: boolean };
export type TestContext = ApplicationContext & { notify(): void };

const summary = {
  total: 1,
  planned: 0,
  migrated: 0,
  skipped: 0,
  conflicts: 0,
  errors: 0,
  sensitive: 0,
};
export const emptySummary = summary;

export function memoryPlan(agentId = "research") {
  const workspace = `/tmp/openclaw-${agentId}`;
  const provider: MemoryMigrationProviderPlan = {
    providerId: "codex",
    label: "Codex",
    description: "Import Codex memory.",
    planFingerprint: "a".repeat(64),
    found: true,
    source: "/tmp/codex",
    target: workspace,
    summary: { ...summary, planned: 1 },
    items: [
      {
        id: "memory:codex:MEMORY.md",
        status: "planned",
        source: "/tmp/codex/MEMORY.md",
        target: `${workspace}/memory/imports/codex/MEMORY.md`,
        details: { collectionId: "codex", collectionLabel: "Codex", relativePath: "MEMORY.md" },
      },
    ],
  };
  return { agentId, workspace, providers: [provider] };
}

export function applyResult(): MigrationsMemoryApplyResult {
  return {
    providerId: "codex",
    source: "/tmp/codex",
    summary: { ...summary, migrated: 1 },
    items: [{ id: "memory:codex:MEMORY.md", status: "migrated" }],
  };
}

export function agentRoster(...ids: [string, ...string[]]): AgentsList {
  return {
    defaultId: ids[0],
    mainKey: "main",
    scope: "per-sender",
    agents: ids.map((id) => ({ id, name: id === "research" ? "Research" : "Writer" })),
  };
}

/** Answers by method. A method without a handler fails. */
export function createRequest(handlers: Record<string, (params: Params) => unknown>) {
  return vi.fn(async (method: string, params: Params): Promise<unknown> => {
    const handler = Object.hasOwn(handlers, method) ? handlers[method] : undefined;
    if (!handler) {
      throw new Error(`unexpected method: ${method}`);
    }
    return handler(params);
  });
}

// SAFETY: the page only calls `request`.
export const clientOf = (request: Mock) => ({ request }) as unknown as GatewayBrowserClient;

/** The snapshot and the states can be changed in place. `notify()` then publishes all of them. */
export function createContext(request: Mock): TestContext {
  const client = clientOf(request);
  const snapshot: ApplicationGatewaySnapshot = createApplicationGatewaySnapshot({
    client,
    phase: "connected",
    assistantAgentId: "research",
    sessionKey: "agent:research:main",
  });
  const source = createApplicationGateway(snapshot);
  const listeners = new Set<() => void>();
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  };
  const context = {
    basePath: "",
    notify() {
      source.publish(snapshot);
      listeners.forEach((listener) => listener());
    },
    gateway: source.gateway,
    router: {
      getState: () => ({ location: { pathname: "/memory-import", search: "" } }),
      subscribe: () => () => {},
    },
    agents: {
      state: {
        client,
        connected: true,
        agentsLoading: false,
        agentsError: null,
        agentsList: agentRoster("research"),
      },
      ensureList: vi.fn(async () => null),
      refreshList: vi.fn(async () => null),
      subscribe,
    },
    agentSelection: { state: { selectedId: "research" }, set: vi.fn(), subscribe },
    replace: vi.fn(),
  };
  // SAFETY: holds the members the page uses; reading another one fails the test.
  return context as unknown as TestContext;
}

/** The page in the document, with helpers that read and use it. */
export async function mountPage(context: ApplicationContext) {
  let source: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("memory-import"),
          location: signal({ pathname: "/memory-import", search: "", hash: "" }),
          presented: signal(true),
          connect: (connected: RoutePageSource) => (source = connected),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(MemoryImportPage);
  fixture.componentRef.setInput("routeId", "memory-import");
  fixture.autoDetectChanges();
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => fixture.destroy());
  await fixture.whenStable();

  const button = (id: string) =>
    root.querySelector<HTMLButtonElement>(`[data-test-id='memory-${id}']`);
  const eventually = (assertion: () => unknown) =>
    vi.waitFor(
      () => {
        fixture.detectChanges();
        assertion();
      },
      { interval: 1 },
    );
  /** A busy button refuses clicks too, but keeps the focus. */
  const refuses = (id: string) => {
    const element = button(id);
    return element ? element.disabled || element.getAttribute("aria-busy") === "true" : undefined;
  };
  const waitForButton = (id: string, refused?: boolean) =>
    eventually(() => {
      expect(button(id)).not.toBeNull();
      if (refused !== undefined) {
        expect(refuses(id)).toBe(refused);
      }
    });
  return {
    root,
    fixture,
    source: () => source,
    destroy: () => fixture.destroy(),
    text: () => root.textContent.replace(/\s+/gu, " "),
    detect: () => fixture.detectChanges(),
    eventually,
    button,
    refuses,
    waitForButton,
    refresh: () => root.querySelector<HTMLButtonElement>("button[aria-label='Refresh']")!,
    dates: () => [...root.querySelectorAll<HTMLInputElement>("input[type='date']")],
    boxes: () => [
      ...root.querySelectorAll<HTMLElementTagNameMap["cds-checkbox"]>(
        ".memory-import__collection cds-checkbox",
      ),
    ],
    async openImportConfirmation() {
      await waitForButton("import-provider-button", false);
      button("import-provider-button")!.click();
      await waitForButton("import-confirm");
    },
  };
}

export type MountedPage = Awaited<ReturnType<typeof mountPage>>;

export function check(box: HTMLElement, checked: boolean): void {
  box.dispatchEvent(
    new CustomEvent("cds-checkbox-changed", { bubbles: true, detail: { checked } }),
  );
}

/** The switch that replaces existing files. */
export function replaceExisting(page: MountedPage, toggled: boolean): void {
  page.root
    .querySelector("cds-toggle")!
    .dispatchEvent(new CustomEvent("cds-toggle-changed", { detail: { toggled } }));
}

export function setDate(input: HTMLInputElement, value = "2026-07-01"): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
