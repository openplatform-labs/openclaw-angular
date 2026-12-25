/*
 * Port of what ui/src/components/sidebar-attention.test.ts and sidebar-attention-lazy-failure.test.ts
 * check of the elements. attention-source.spec.ts runs the tests of the logic behind them.
 */
import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ModelAuthStatusResult } from "@ui/api/types.ts";
import type { NavigationRouteId } from "@ui/app-navigation.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  client,
  createGatewayHarness,
  type RequestFn,
} from "@ui/app/overlays-access.test-support.ts";
import { createApplicationOverlays } from "@ui/app/overlays.ts";
import { createSidebarAttentionStore } from "@ui/app/sidebar-attention-store.ts";
import { CUSTODIAN_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import type { SidebarInboxEntry } from "@ui/components/sidebar-attention-entries.ts";
import { cronPage } from "@ui/components/sidebar-attention-store.test-support.ts";
import { inboxMention } from "@ui/components/sidebar-inbox.test-support.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../core/runtime/application-context.token";
import { ToastHostElement } from "../../core/toasts/toast-host.element";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { overlaySettled, prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { OPEN_OWNER_INBOX_ACTION } from "./owner-inbox-action.token";
import { ShellRegistration } from "../root/shell-registration.service";
import { SidebarAttention } from "./sidebar-attention";
import type { SidebarAttentionElement } from "./sidebar-attention.element";
import { createAttentionContext } from "./testing/attention-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const cleanups: (() => void)[] = [];

beforeEach(async () => {
  await i18n.setLocale("en");
});

afterEach(async () => {
  await vi.dynamicImportSettled();
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  cleanups.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const cronResponse = (id?: string) => ({
  ...cronPage(id),
  snapshotRevision: "sidebar-attention-cron-fixture",
});
const mentionItem = (id: string) => ({ ...inboxMention(id), sessionKey: "agent:writer:review" });
const authStatus = (ts: number, status: "missing" | "ok" = "missing"): ModelAuthStatusResult => ({
  ts,
  providers: [{ provider: "openai", displayName: "OpenAI", status, profiles: [] }],
});

function respond(responses: Record<string, unknown>) {
  return vi.fn<RequestFn>(async (method) => {
    if (!Object.hasOwn(responses, method)) {
      throw new Error(`Unexpected request: ${method}`);
    }
    const response = responses[method];
    return typeof response === "function" ? response() : response;
  });
}

// SAFETY: the inbox reads only the state of a selection.
const selection = (selectedId: string, scopeId: string | null = selectedId) =>
  ({
    state: { selectedId, scopeId },
    subscribe: () => () => undefined,
  }) as unknown as ApplicationContext["agentSelection"];

@Component({
  imports: [SidebarAttention],
  template: `
    <openclaw-sidebar-attention
      [cachedCount]="cachedCount()"
      [activeRouteId]="route()"
      [navigate]="navigate()"
    />
  `,
})
class Page {
  readonly cachedCount = signal<number | undefined>(undefined);
  readonly route = signal<NavigationRouteId>("chat");
  readonly navigate = signal<ApplicationContext["navigate"] | undefined>(undefined);
  readonly attention = viewChild.required(SidebarAttention);
}

type Options = Partial<
  Pick<ApplicationContext, "agentSelection" | "settingsAgentSelection" | "gateway" | "overlays">
> & {
  entries?: readonly SidebarInboxEntry[];
  activate?: () => Promise<never> | undefined;
  openOwnerInboxAction?: () => Promise<void>;
};

function mount({ entries, activate, openOwnerInboxAction, ...overrides }: Options = {}) {
  const context: { -readonly [Key in keyof ApplicationContext]: ApplicationContext[Key] } =
    createAttentionContext({
      // SAFETY: as above.
      agentSelection: {
        state: { selectedId: null, scopeId: null },
        subscribe: () => () => undefined,
      } as unknown as ApplicationContext["agentSelection"],
      ...overrides,
    });
  const store = createSidebarAttentionStore(context);
  cleanups.push(() => store.dispose());
  if (entries) {
    vi.spyOn(store, "entries", "get").mockReturnValue(entries);
  }
  context.sidebarAttention = store;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_CONTEXT_OWNER, useValue: { context, setShell: () => undefined } },
      ...(openOwnerInboxAction
        ? [{ provide: OPEN_OWNER_INBOX_ACTION, useValue: openOwnerInboxAction }]
        : []),
    ],
  });
  if (activate) {
    const registration = TestBed.inject(ShellRegistration);
    const original = registration.activateAttention.bind(registration);
    vi.spyOn(registration, "activateAttention").mockImplementation(() => activate() ?? original());
  }
  const toasts = document.body.appendChild(new ToastHostElement());
  const fixture = TestBed.createComponent(Page);
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  TestBed.tick();
  const element = host.querySelector<SidebarAttentionElement>("openclaw-sidebar-attention")!;
  const find = <T extends HTMLElement>(selector: string) => element.querySelector<T>(selector);
  const issues = <T extends HTMLElement>(suffix: string) => find<T>(`.sidebar-issues-${suffix}`);
  return {
    page: fixture.componentInstance,
    host,
    store,
    element,
    find,
    issues,
    trigger: issues<HTMLButtonElement>("button")!,
    alert: (kind: string) => find(`[data-attention-kind="${kind}"]`),
    toasts: () => toasts.toasts.map(({ options }) => options),
    async open(): Promise<void> {
      issues("button")!.click();
      await waitFor(() => expect(issues("panel")).not.toBeNull());
    },
  };
}

const waitFor = (assertion: () => void) =>
  vi.waitFor(
    () => {
      TestBed.tick();
      assertion();
    },
    { interval: 5 },
  );

const key = (name: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init });

function click(target: HTMLElement | null | undefined): void {
  expect(target).toBeTruthy();
  target!.click();
  TestBed.tick();
}

describe("SidebarAttention", () => {
  it("prewarms without opening and keeps the panel inside its top-layer menu surface", async () => {
    const view = mount();
    view.trigger.focus();
    await vi.dynamicImportSettled();
    TestBed.tick();
    expect(view.issues("panel")).toBeNull();
    expect(view.trigger.getAttribute("aria-expanded")).toBe("false");
    await view.open();
    expect(view.trigger.getAttribute("aria-expanded")).toBe("true");
    const panel = view.issues("panel")!;
    expect(panel.closest("openclaw-menu-surface")).not.toBeNull();
    panel.dispatchEvent(key("Escape"));
    TestBed.tick();
    expect(view.issues("panel")).toBeNull();
    expect(document.activeElement).toBe(view.trigger);
  });

  it("shows the number of the last visit until the entries have loaded", async () => {
    const view = mount();
    view.page.cachedCount.set(12);
    TestBed.tick();
    expect(view.issues("button__count")?.textContent).toBe("9+");
    expect(view.trigger.getAttribute("aria-label")).toContain("12");
    expect(view.find("[aria-live]")?.textContent).toBe(view.trigger.getAttribute("aria-label"));
    view.page.cachedCount.set(undefined);
    TestBed.tick();
    expect(view.issues("button__count")).toBeNull();
  });

  it("closes for a press outside and for another page", async () => {
    const view = mount();
    await view.open();
    view.issues("panel")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    TestBed.tick();
    expect(view.issues("panel")).not.toBeNull();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    TestBed.tick();
    expect(view.issues("panel")).toBeNull();
    await view.open();
    view.page.route.set("config");
    TestBed.tick();
    expect(view.issues("panel")).toBeNull();
  });

  it("resamples overflow after resizing while preserving the two-pixel scroll threshold", async () => {
    const view = mount();
    await view.open();
    const list = view.issues("panel__list")!;
    const above = view.issues("panel__overflow-cue--top")!;
    const below = view.issues("panel__overflow-cue--bottom")!;
    const viewport = 100;
    Object.defineProperties(list, {
      scrollHeight: { get: () => 304 },
      clientHeight: { get: () => viewport },
    });
    const scrollTo = async (top: number) => {
      list.scrollTop = top;
      list.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      TestBed.tick();
    };
    await scrollTo(2);
    expect([above.hidden, below.hidden]).toEqual([true, false]);
    await scrollTo(202);
    expect([above.hidden, below.hidden]).toEqual([false, true]);
    expect(document.activeElement).toBe(list);
    await scrollTo(3);
    expect(above.hidden).toBe(false);
    click(view.find("#sidebar-issues-tab-mentions"));
    TestBed.tick();
    expect(list.scrollTop).toBe(0);
    expect(above.hidden).toBe(true);
  });

  it("wraps panel focus across collapsed details, expanded actions and an empty tab", async () => {
    const harness = createGatewayHarness(
      client(respond({ "cron.list": cronResponse(), "models.authStatus": authStatus(1) })),
    );
    harness.update({ selfUser: { id: "alice", name: "Alice" } });
    const view = mount({ gateway: harness.gateway, agentSelection: selection("main", null) });
    await waitFor(() => expect(view.issues("button__count")?.textContent).toBe("1"));
    await view.open();
    const details = view.alert("modelAuthExpired") as HTMLDetailsElement;
    const first = view.issues("panel__more")!;
    const summary = details.querySelector("summary")!;
    const dismiss = summary.querySelector("button")!;
    const wrap = (from: HTMLElement, shiftKey = false) => {
      from.focus();
      const event = key("Tab", { shiftKey });
      from.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    };
    expect(details.open).toBe(false);
    wrap(first, true);
    expect(document.activeElement).toBe(dismiss);

    summary.click();
    expect(details.open).toBe(true);
    const actions = [
      ...details.querySelectorAll<HTMLElement>(
        ".sidebar-issues-panel__body .sidebar-issues-panel__action",
      ),
    ];
    wrap(actions.at(-1)!);
    expect(document.activeElement).toBe(first);

    click(view.find("#sidebar-issues-tab-mentions"));
    expect(view.alert("modelAuthExpired")).toBeNull();
    wrap(view.issues("panel__list")!);
    expect(document.activeElement).toBe(first);

    click(first);
    await waitFor(() => expect(first.getAttribute("aria-expanded")).toBe("true"));
    first.dispatchEvent(key("Escape"));
    await waitFor(() => expect(first.getAttribute("aria-expanded")).toBe("false"));
    expect(view.issues("panel__list")).not.toBeNull();
    expect(document.activeElement).toBe(first);
  });

  it.each([false, true])(
    "only dismisses on window blur into an outside frame: %s",
    async (outsideFrame) => {
      const view = mount();
      const frame = outsideFrame
        ? document.body.appendChild(document.createElement("iframe"))
        : null;
      await view.open();
      frame?.focus();
      window.dispatchEvent(new Event("blur"));
      TestBed.tick();
      if (frame) {
        expect(view.issues("panel")).toBeNull();
        expect(document.activeElement).toBe(frame);
      } else {
        expect(view.issues("panel")).not.toBeNull();
      }
    },
  );

  it("updates cross-agent mentions and opens them through shell navigation", async () => {
    let result = { gatewayInstanceId: "boot-a", revision: 1, items: [mentionItem("first")] };
    const request = respond({
      "cron.list": cronResponse(),
      "models.authStatus": { ts: 1, providers: [] },
      "mentions.list": () => result,
      "mentions.dismiss": () => result,
    });
    const harness = createGatewayHarness(client(request));
    harness.update({
      hello: {
        type: "hello-ok",
        protocol: 1,
        server: { bootId: "boot-a", connId: "connection-a" },
        auth: { role: "operator", scopes: ["operator.read"] },
        features: { methods: ["mentions.list", "mentions.dismiss"] },
      },
      selfUser: { id: "bob", identity: { type: "profile", id: "bob" }, name: "Bob" },
    });
    const view = mount({ gateway: harness.gateway, agentSelection: selection("main", "main") });
    const count = () => view.issues("button__count")?.textContent;
    await waitFor(() => expect(count()).toBe("1"));
    result = { ...result, revision: 2, items: [mentionItem("first"), mentionItem("second")] };
    harness.emitEvent("mentions.changed", { gatewayInstanceId: "boot-a", revision: 2 });
    await waitFor(() => expect(count()).toBe("2"));
    expect(view.issues("panel")).toBeNull();
    const navigate = vi.fn();
    view.page.navigate.set(navigate);
    await view.open();
    const connected = harness.gateway.snapshot;
    harness.update({ phase: "reconnecting", hello: null, selfUser: null });
    TestBed.tick();
    expect(view.element.querySelectorAll(".sidebar-mention-row")).toHaveLength(2);
    expect(
      view.find<HTMLButtonElement>(".sidebar-mention-row .sidebar-issues-panel__dismiss")?.disabled,
    ).toBe(true);
    const menuItems = () =>
      [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent.trim());
    click(view.issues("panel__more"));
    await overlaySettled();
    TestBed.tick();
    expect(menuItems()).toEqual(["Notification settings"]);
    harness.update(connected);
    await waitFor(() => expect(menuItems()).toEqual(["Notification settings", "Dismiss shown"]));
    view.find<HTMLAnchorElement>(".sidebar-mention-row a")!.click();
    TestBed.tick();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      "chat",
      expect.objectContaining({ pathname: "/chat/writer/review" }),
    );
    expect(request).toHaveBeenCalledWith("mentions.dismiss", { ids: ["first"] });
    expect(view.issues("panel")).toBeNull();
  });

  it("retains an open panel during a move but resets it after a genuine disconnect", async () => {
    const view = mount();
    await view.open();
    const panel = view.issues("panel");
    const parent = view.element.parentElement!;
    view.element.remove();
    parent.append(view.element);
    await Promise.resolve();
    TestBed.tick();
    expect(view.issues("panel")).toBe(panel);

    view.element.remove();
    await Promise.resolve();
    parent.append(view.element);
    TestBed.tick();
    expect(view.issues("panel")).toBeNull();
    expect(view.trigger.getAttribute("aria-expanded")).toBe("false");
    await view.open();
  });

  it("does not let an obsolete opening steal a later interaction", async () => {
    const view = mount();
    view.trigger.click();
    expect(view.element.dismissPanel()).toBe(false);
    const other = document.body.appendChild(document.createElement("button"));
    other.focus();
    await vi.dynamicImportSettled();
    TestBed.tick();
    expect(view.issues("panel")).toBeNull();
    expect(document.activeElement).toBe(other);

    await view.open();
    expect(document.activeElement).toBe(view.issues("panel__list"));
    expect(view.element.dismissPanel()).toBe(true);
    TestBed.tick();
    other.focus();
    await Promise.resolve();
    expect(document.activeElement).toBe(other);
  });

  it("cancels an opening with Escape, which nothing else gets", async () => {
    const view = mount();
    const outside = vi.fn();
    view.host.addEventListener("keydown", outside);
    view.trigger.focus();
    view.trigger.click();
    const escape = key("Escape");
    view.trigger.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(outside).not.toHaveBeenCalled();
    await vi.dynamicImportSettled();
    TestBed.tick();
    expect(view.issues("panel")).toBeNull();
    const next = key("Escape");
    view.trigger.dispatchEvent(next);
    expect(next.defaultPrevented).toBe(false);
  });

  it.each([
    { name: "same panel", reopen: false },
    { name: "reopened panel", reopen: true },
  ])("restores approval focus only within the initiating panel ($name)", async ({ reopen }) => {
    const resolution = createDeferred<unknown>();
    const request = respond({
      "approval.resolve": () => resolution.promise,
      "update.status": { sentinel: null, updateAvailable: null },
      "cron.list": cronResponse(),
      "exec.approval.list": [],
      "plugin.approval.list": [],
      "openclaw.approval.list": [],
    });
    const harness = createGatewayHarness(client(request));
    harness.update({ selfUser: { id: "alice", name: "Alice" } });
    const overlays = createApplicationOverlays(harness.gateway);
    cleanups.push(() => overlays.dispose());
    const decideApproval = vi.spyOn(overlays, "decideApproval");
    const view = mount({ gateway: harness.gateway, overlays });
    harness.emitApproval("remaining", 1);
    harness.emitApproval("selected", 2);
    await view.open();
    const allow = '[data-approval-id="selected"] .sidebar-approval-row__action--allow-once';
    await waitFor(() => expect(view.find(allow)).not.toBeNull());
    expect(document.activeElement).toBe(view.issues("panel__list"));
    click(view.find(allow));
    expect(decideApproval).toHaveBeenCalledExactlyOnceWith("allow-once", "selected");
    expect(request).toHaveBeenCalledWith("approval.resolve", {
      id: "selected",
      kind: "exec",
      decision: "allow-once",
    });
    await waitFor(() => expect(view.find<HTMLButtonElement>(allow)?.disabled).toBe(true));
    if (reopen) {
      view.element.dismissPanel();
      await waitFor(() => expect(view.issues("panel")).toBeNull());
      await view.open();
      view.find("#sidebar-issues-tab-all")!.focus();
    }
    const focused = document.activeElement;
    resolution.resolve({ ok: true });
    await decideApproval.mock.results[0]!.value;
    TestBed.tick();
    expect(overlays.snapshot.approvalQueue.map(({ id }) => id)).toEqual(["remaining"]);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        reopen ? focused : view.find('[data-approval-id="remaining"] [data-issue-row-focus]'),
      ),
    );
  });

  it("opens provider recovery with the alert's agent, not the previous Settings agent", async () => {
    const request = respond({ "cron.list": cronResponse(), "models.authStatus": authStatus(1) });
    const { gateway } = createGatewayHarness(client(request));
    const settings = selection("research");
    settings.set = (id) => void (settings.state.selectedId = id);
    const view = mount({
      gateway,
      agentSelection: selection("writer"),
      settingsAgentSelection: settings,
    });
    const navigate = vi.fn(() => settings.state.selectedId);
    view.page.navigate.set(navigate);
    await view.open();
    const primary = () =>
      view
        .alert("modelAuthExpired")
        ?.querySelector<HTMLElement>(".sidebar-issues-panel__action--primary");
    await waitFor(() => expect(primary()).toBeTruthy());
    primary()!.click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("model-providers", undefined);
    expect(navigate).toHaveReturnedWith("writer");
  });

  it("opens top-mounted attention downward and offers account help", async () => {
    const harness = createGatewayHarness(
      client(respond({ "cron.list": cronResponse(), "models.authStatus": authStatus(1) })),
    );
    harness.update({
      selfUser: { id: "alice", name: "Alice" },
      hello: {
        ...harness.gateway.snapshot.hello!,
        auth: { role: "operator", scopes: ["operator.admin"] },
        features: { methods: ["openclaw.chat"] },
      },
    });
    vi.stubGlobal("localStorage", createStorageMock());
    const view = mount({ gateway: harness.gateway, agentSelection: selection("main") });
    vi.spyOn(view.trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 10, 32, 32));
    await view.open();
    await waitFor(() => expect(view.alert("modelAuthExpired")).not.toBeNull());
    const panel = view.issues("panel")!;
    expect(panel.style).toMatchObject({ top: "50px", bottom: "" });
    expect(panel.style.getPropertyValue("--sidebar-issues-panel-top")).toBe("50px");

    const { custodianAlertStore } = await import("@ui/pages/custodian/custodian-alert-store.ts");
    const opened = vi.fn();
    window.addEventListener(CUSTODIAN_PANEL_TOGGLE_EVENT, opened);
    cleanups.push(() => {
      window.removeEventListener(CUSTODIAN_PANEL_TOGGLE_EVENT, opened);
      custodianAlertStore.dismiss();
    });
    const ask = panel.querySelector<HTMLElement>(
      '[data-attention-kind="modelAuthExpired"] .sidebar-issues-panel__action:not(.sidebar-issues-panel__action--primary)',
    )!;
    expect(ask.textContent.trim()).toBe("Ask OpenClaw");
    ask.click();
    await waitFor(() => expect(opened).toHaveBeenCalledOnce());
    expect(opened.mock.calls[0]?.[0]).toMatchObject({ detail: { open: true } });
    expect(custodianAlertStore.alert?.id).toBe("modelAuthExpired:agent:main\nopenai");
    expect(view.issues("panel")).toBeNull();
  });

  it("reports a rejected import and lets the same trigger retry", async () => {
    let failure: Error | null = new Error("Inbox module unavailable. Try again.");
    const view = mount({ activate: () => (failure ? Promise.reject(failure) : undefined) });
    view.trigger.click();
    await waitFor(() =>
      expect(view.toasts()).toEqual([
        expect.objectContaining({
          message:
            "Couldn’t load this panel. Some interface files could not be downloaded. Check your connection, then reload.",
          severity: "error",
        }),
      ]),
    );
    expect(view.trigger.getAttribute("aria-expanded")).toBe("false");
    expect(view.issues("panel")).toBeNull();
    failure = null;
    await view.open();
    expect(view.trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("retires an import failure when its route changes", async () => {
    const pending = createDeferred<never>();
    const view = mount({ activate: () => pending.promise });
    view.trigger.click();
    view.page.route.set("config");
    TestBed.tick();
    pending.reject(new Error("Retired Inbox import"));
    await vi.dynamicImportSettled();
    TestBed.tick();
    expect(view.toasts()).toEqual([]);
    expect(view.trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("refreshes recovery even when the action of the owner fails", async () => {
    const view = mount({
      entries: [
        {
          type: "attention",
          kind: "openClawIdKeys",
          category: "system",
          severity: "error",
          icon: "key",
          label: "Recovery needed",
          detail: "Open recovery",
          signature: "recovery",
          dismissal: null,
          requiresAction: true,
          action: { kind: "openClawIdRecovery", label: "Recover" },
        },
      ],
      openOwnerInboxAction: () => Promise.reject(new Error("Owner action unavailable")),
    });
    const refresh = vi.spyOn(view.store, "refreshOpenClawId");
    await view.open();
    click(
      [...view.element.querySelectorAll("button")].find((button) =>
        button.textContent.includes("Recover"),
      ),
    );
    await waitFor(() =>
      expect(view.toasts()).toEqual([
        expect.objectContaining({ message: "Owner action unavailable", severity: "error" }),
      ]),
    );
    expect(refresh).toHaveBeenCalledOnce();
    expect(view.issues("panel")).toBeNull();
  });
});
