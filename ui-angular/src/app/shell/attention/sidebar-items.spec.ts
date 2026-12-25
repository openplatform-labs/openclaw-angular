/*
 * Port of ui/src/components/sidebar-issue-item.test.tsx and sidebar-outbox-item.test.tsx.
 */
import { inputBinding, outputBinding, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { NATIVE_UPDATE_AVAILABILITY_CHANGED_EVENT } from "@ui/app/native-link-routing.ts";
import {
  client,
  createGatewayHarness,
  type RequestFn,
} from "@ui/app/overlays-access.test-support.ts";
import { createApplicationOverlays } from "@ui/app/overlays.ts";
import { updateRunHarness } from "@ui/app/update-run.test-support.ts";
import type { SidebarAttentionItem } from "@ui/components/sidebar-attention-entries.ts";
import { resolveSidebarUpdateAttention } from "@ui/components/sidebar-attention-update.ts";
import { inboxMention } from "@ui/components/sidebar-inbox.test-support.ts";
import { i18n } from "@ui/i18n/index.ts";
import { getRenderedModalDialog, installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { createUpdateRunFixture } from "@ui/test-helpers/update-run.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { provideUpdateConfirmation } from "../updates/update-confirmation";
import { SidebarIssueItem } from "./sidebar-issue-item";
import { SidebarMentionItem } from "./sidebar-mention-item";
import { SidebarOutboxItem, type SidebarOutboxEntry } from "./sidebar-outbox-item";
import { SidebarUpdateSurface } from "./sidebar-update-surface";
import { createAttentionContext } from "./testing/attention-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

let restoreDialog: () => void;
const cleanups: (() => void)[] = [];

beforeEach(async () => {
  restoreDialog = installDialogPolyfill();
  await i18n.setLocale("en");
});

afterEach(() => {
  cleanups.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  restoreDialog();
});

function mount(
  component: Type<unknown>,
  context: ApplicationContext,
  inputs: Record<string, unknown>,
  outputs: Record<string, (value: never) => void> = {},
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideUpdateConfirmation(), { provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const fixture = TestBed.createComponent(component, {
    bindings: [
      ...Object.entries(inputs).map(([name, value]) => inputBinding(name, () => value)),
      ...Object.entries(outputs).map(([name, listener]) => outputBinding(name, listener)),
    ],
  });
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  TestBed.tick();
  return {
    host,
    destroy: () => fixture.destroy(),
    find: <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector),
    click(selector: string): void {
      host.querySelector<HTMLElement>(selector)!.click();
      TestBed.tick();
    },
  };
}

describe("SidebarIssueItem", () => {
  const item: SidebarAttentionItem = {
    type: "attention",
    category: "system",
    dismissal: null,
    requiresAction: true,
    kind: "modelAuthExpired",
    severity: "error",
    icon: "plug",
    label: "OpenAI",
    detail: "Sign-in required",
    action: { kind: "navigate", routeId: "model-providers" },
    signature: "openai",
  };

  it("renders a dismiss control only when the producer supplies the action", () => {
    const dismiss = vi.fn();
    const inputs = { item, navigate: vi.fn() };
    const context = createAttentionContext();
    expect(mount(SidebarIssueItem, context, inputs).find(".sidebar-issues-panel__dismiss")).toBe(
      null,
    );
    const view = mount(SidebarIssueItem, context, { ...inputs, dismissible: true }, { dismiss });
    const button = view.find(".sidebar-issues-panel__dismiss")!;
    expect(button.getAttribute("aria-label")).toBe("Dismiss OpenAI");
    expect(button.hasAttribute("title")).toBe(false);
    button.click();
    expect(dismiss).toHaveBeenCalledOnce();
    expect(inputs.navigate).not.toHaveBeenCalled();
  });

  it("leaves a click that opens another tab to the browser", () => {
    const navigate = vi.fn();
    const view = mount(SidebarIssueItem, createAttentionContext(), { item, navigate });
    const link = view.find<HTMLAnchorElement>("a")!;
    expect(link.getAttribute("href")).toBe("/settings/model-providers");
    const prevented = vi.fn((event: MouseEvent) => {
      const { defaultPrevented } = event;
      event.preventDefault();
      return defaultPrevented;
    });
    view.host.addEventListener("click", prevented);
    link.dispatchEvent(new MouseEvent("click", { metaKey: true, bubbles: true, cancelable: true }));
    expect(prevented).toHaveLastReturnedWith(false);
    expect(navigate).not.toHaveBeenCalled();
    link.click();
    expect(prevented).toHaveLastReturnedWith(true);
    expect(navigate).toHaveBeenCalledOnce();
  });
});

describe("SidebarMentionItem", () => {
  const mention = inboxMention("mention-riley");
  const pathname = "/team/chat/writer/chat/12345678-90ab-cdef-1234-567890abcdef";
  const navigation = { pathname, search: undefined };

  function mountMention(inputs: Record<string, unknown> = {}) {
    const navigate = vi.fn();
    const dismiss = vi.fn();
    const context = createAttentionContext({
      basePath: "/team",
      gateway: updateRunHarness(async () => ({})).gateway,
    });
    const view = mount(
      SidebarMentionItem,
      context,
      { mention, canDismiss: true, navigate, ...inputs },
      { dismiss },
    );
    return { ...view, navigate, dismiss };
  }

  it("opens the plugin page carried by the notification", () => {
    const pluginPage = { pluginId: "notes", id: "detail", params: { record: "garden & pond" } };
    const view = mountMention({ mention: { ...mention, pluginPage } });
    view.click("summary");
    const link = view.find("a[href]")!;
    const search = "?plugin=notes&id=detail&p.record=garden+%26+pond";
    expect(link.getAttribute("href")).toBe(`/team/plugin${search}`);
    link.click();
    expect(view.navigate).toHaveBeenCalledWith(
      "plugin",
      expect.objectContaining({ pathname: "/team/plugin", search }),
    );
  });

  it("expands the thread-titled mention and delegates opening and manual dismissal separately", () => {
    vi.useFakeTimers({ now: mention.createdAt + 5 * 60_000, toFake: ["Date"] });
    const excerpt = '<img src="about:blank" onerror="alert(1)"> & **release notes**';
    const view = mountMention({ mention: { ...mention, excerpt } });
    const text = view.find(".sidebar-mention-row__excerpt")!;
    expect(text).toMatchObject({ textContent: excerpt, childElementCount: 0 });
    expect(text.closest(".sidebar-issues-panel__body")).not.toBeNull();
    const details = view.find<HTMLDetailsElement>("details")!;
    const summary = details.querySelector("summary")!;
    const title = summary.querySelector(".sidebar-issues-panel__entity")!;
    expect(title.textContent).toBe("Release notes");
    expect(title.nextElementSibling?.textContent?.trim()).toBe("5m ago");
    expect(summary.querySelector(".sidebar-issues-panel__state")?.textContent).toBe(
      "Riley mentioned you",
    );
    expect(view.host.querySelectorAll("[data-issue-row-focus]")).toHaveLength(1);
    expect(summary.hasAttribute("data-issue-row-focus")).toBe(true);
    expect(details.open).toBe(false);
    summary.click();
    expect(details.open).toBe(true);
    const open = view.find("a[href]")!;
    expect(open.getAttribute("href")).toBe(pathname);
    expect(open.closest(".sidebar-issues-panel__body")).not.toBeNull();
    const nativeClick = vi.fn((event: MouseEvent) => {
      const preserved = !event.defaultPrevented;
      event.preventDefault();
      return preserved;
    });
    open.addEventListener("click", nativeClick, { once: true });
    open.dispatchEvent(new MouseEvent("click", { metaKey: true, cancelable: true }));
    expect(nativeClick).toHaveReturnedWith(true);
    expect(view.navigate).not.toHaveBeenCalled();
    open.click();
    expect(view.navigate).toHaveBeenCalledExactlyOnceWith("chat", navigation);
    expect(view.dismiss).not.toHaveBeenCalled();
    summary.click();
    const dismiss = summary.querySelector<HTMLButtonElement>("button")!;
    expect(dismiss.getAttribute("aria-label")).toBe("Dismiss Release notes");
    dismiss.click();
    expect(details.open).toBe(false);
    expect(view.dismiss).toHaveBeenCalledOnce();
    expect(view.navigate).toHaveBeenCalledOnce();
  });

  it.each([{ dismissing: true }, { canDismiss: false }])(
    "disables unavailable dismissal while leaving the session link usable (%j)",
    (state) => {
      const view = mountMention(state);
      const dismiss = view.find<HTMLButtonElement>("[data-mention-id] button")!;
      expect(dismiss.disabled).toBe(true);
      dismiss.click();
      expect(view.dismiss).not.toHaveBeenCalled();
      view.click("summary");
      view.click("a[href]");
      expect(view.navigate).toHaveBeenCalledExactlyOnceWith("chat", navigation);
    },
  );
});

describe("SidebarOutboxItem", () => {
  it.each([
    ["reconnecting", false, true, "Your message needs review", "Edited title"],
    ["connected", false, false, "Couldn’t send your message.", "Generated title"],
    ["connected", true, true, "Your message needs review", "Display title"],
    ["connected", true, false, "Couldn’t complete your command.", "Conversation"],
  ] as const)("reviews %s command=%s held=%s: %s", (phase, command, held, title, conversation) => {
    const request = vi.fn<RequestFn>(async () => ({}));
    const harness = createGatewayHarness(client(request));
    harness.update({ phase });
    // The harness is a plain object, whose revision a test may count up.
    const gateway: { connectionRevision: number } = harness.gateway;
    const entry: SidebarOutboxEntry = {
      type: "outbox",
      category: "system",
      id: "pending-1",
      sessionKey: "agent:writer:review",
      agentId: "writer",
      held,
      command,
      severity: held ? "warning" : "error",
      requiresAction: true,
      dismissal: { kind: "outbox", signature: "pending-1" },
    };
    let entries: readonly SidebarOutboxEntry[] = [entry];
    const base = createAttentionContext();
    const dismiss = vi.fn();
    const row = {
      key: entry.sessionKey,
      label: phase === "reconnecting" ? "Edited title" : undefined,
      displayName: held ? "Display title" : entry.sessionKey,
      derivedTitle: command && !held ? undefined : "Generated title",
    };
    const context = createAttentionContext({
      basePath: "/team",
      gateway: harness.gateway,
      // SAFETY: the item reads only these members of a session list.
      sessions: {
        ...base.sessions,
        state: { result: { sessions: [row] } },
      } as unknown as ApplicationContext["sessions"],
      sidebarAttention: Object.defineProperty({ ...base.sidebarAttention, dismiss }, "entries", {
        get: () => entries,
      }),
    });
    const navigate = vi.fn();
    const view = mount(SidebarOutboxItem, context, { entry, navigate });
    const link = view.find<HTMLAnchorElement>("a")!;
    expect(link.textContent.trim()).toBe("Review");
    expect(link.getAttribute("aria-label")).toBe("Review in chat");
    expect(link.getAttribute("href")).toBe("/team/chat/writer/review");
    expect(view.find(".sidebar-issues-panel__entity")?.textContent).toBe(title);
    expect(view.find(".sidebar-issues-panel__state")?.textContent).toBe(conversation);
    expect(link.getAttribute("aria-description")).toBe(
      "Open the conversation to review it before trying again." +
        (phase === "reconnecting" ? " Reconnect to the Gateway before trying again." : ""),
    );
    expect(view.find("p, .sidebar-issues-panel__actions, button")).toBeNull();
    expect(view.find(".sidebar-outbox-row__offline")?.textContent ?? null).toBe(
      phase === "reconnecting" ? "· Disconnected" : null,
    );
    link.click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("chat", {
      pathname: "/team/chat/writer/review",
      search: "?__openclawComposerFocus=1",
    });
    expect(request).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledExactlyOnceWith(entry.dismissal);
    entries = [];
    link.click();
    expect(navigate).toHaveBeenCalledOnce();
    entries = [entry];
    gateway.connectionRevision += 1;
    link.click();
    expect(navigate).toHaveBeenCalledOnce();
  });
});

describe("SidebarUpdateSurface", () => {
  const freshStatusCall = [
    "update.status",
    { refreshCheckout: true },
    { timeoutMs: null },
  ] as const;

  function updateFixture(
    request: RequestFn,
    hello: Partial<NonNullable<ApplicationContext["gateway"]["snapshot"]["hello"]>> = {},
  ) {
    const harness = updateRunHarness(request);
    harness.update({
      hello: {
        ...harness.gateway.snapshot.hello!,
        features: { methods: ["update.run", "update.status"] },
        ...hello,
      },
    });
    const overlays = createApplicationOverlays(harness.gateway);
    cleanups.push(() => overlays.dispose());
    return {
      ...harness,
      overlays,
      context: createAttentionContext({ gateway: harness.gateway, overlays }),
    };
  }

  function mountUpdate(context: ApplicationContext, dismiss?: () => void) {
    return mount(
      SidebarUpdateSurface,
      context,
      { dismissible: dismiss !== undefined },
      dismiss ? { dismiss } : {},
    );
  }

  beforeEach(() => {
    vi.stubGlobal("sessionStorage", createStorageMock());
    vi.stubGlobal("localStorage", createStorageMock());
  });

  it.each([false, true])(
    "prepares retry from live application state after the card unmounts with access revoked=%s",
    async (revokeAccess) => {
      const entered = createDeferred();
      const response = createDeferred<unknown>();
      const run = createUpdateRunFixture({
        status: "failed",
        phase: "finished",
        reason: "build-failed",
        finishedAtMs: Date.now(),
      });
      const request = vi
        .fn<RequestFn>(async () => {
          entered.resolve();
          return response.promise;
        })
        .mockResolvedValueOnce({ lastRun: run });
      const harness = updateFixture(request);
      const fresh = {
        channel: "dev",
        currentVersion: "1.0.0",
        latestVersion: "1.0.0",
        currentSha: "a".repeat(40),
        upstreamSha: "c".repeat(40),
        upstreamRef: "origin/main",
        commitsBehind: 9,
      };
      try {
        await vi.waitFor(() => expect(harness.overlays.snapshot.updateRun?.runId).toBe(run.runId));
        const view = mountUpdate(harness.context);
        view.click("summary");
        view.click(".sidebar-issues-panel__action");
        await vi.dynamicImportSettled();
        TestBed.tick();
        const { modal } = await getRenderedModalDialog(document.body);
        view.host.remove();
        const retry = [...modal.querySelectorAll("button")].find(
          (button) => button.textContent?.trim() === "Retry update",
        );
        expect(retry).toBeDefined();
        retry!.click();
        await entered.promise;
        if (revokeAccess) {
          harness.update({
            hello: {
              ...harness.gateway.snapshot.hello!,
              auth: { role: "operator", scopes: ["operator.read"] },
            },
          });
        }
        response.resolve({ updateAvailable: fresh });
        await vi.waitFor(() => {
          TestBed.tick();
          expect(modal.textContent).toContain(
            revokeAccess
              ? "Couldn’t refresh update status. Check your connection and try again."
              : "9 commits behind",
          );
        });
        if (!revokeAccess) {
          expect(modal.textContent).toContain("cccccccc");
        }
        expect(request).toHaveBeenCalledWith(...freshStatusCall);
        expect(request).not.toHaveBeenCalledWith(
          "update.run",
          expect.anything(),
          expect.anything(),
        );
      } finally {
        response.resolve({ updateAvailable: fresh });
        await vi.dynamicImportSettled();
        document
          .querySelector("openclaw-modal-dialog")
          ?.dispatchEvent(new CustomEvent("modal-cancel"));
        TestBed.tick();
      }
    },
  );

  it.each([
    ["operator.read", "update.status", false, false],
    ["operator.admin", "update.status", true, false],
    ["operator.admin", "update.run", false, true],
  ] as const)(
    "gates discovery and fresh confirmation for %s with %s",
    async (scope, method, canCheck, canNativeUpdate) => {
      const request = vi.fn<RequestFn>(async () => ({}));
      const harness = updateFixture(request, {
        auth: { role: "operator", scopes: [scope] },
        features: { methods: [method] },
      });
      const view = mountUpdate(harness.context, vi.fn());
      const unavailable = () =>
        view.find(".sidebar-update-card__action")?.getAttribute("aria-disabled");
      const announce = (webkit: unknown) => {
        vi.stubGlobal("webkit", webkit);
        window.dispatchEvent(new Event(NATIVE_UPDATE_AVAILABILITY_CHANGED_EVENT));
        TestBed.tick();
      };
      announce({ messageHandlers: { openclawUpdate: { postMessage: vi.fn() } } });
      expect(unavailable()).toBe(canNativeUpdate ? null : "true");
      announce(undefined);
      expect(unavailable()).toBe("true");
      const details = view.find<HTMLDetailsElement>("details")!;
      const expanded = new Promise((resolve) =>
        details.addEventListener("toggle", resolve, { once: true }),
      );
      details.open = true;
      await expanded;
      TestBed.tick();
      if (canCheck) {
        expect(request).toHaveBeenCalledWith(...freshStatusCall);
      } else {
        expect(request).not.toHaveBeenCalledWith(
          "update.status",
          { refreshCheckout: true },
          expect.anything(),
        );
        expect(view.host.textContent).not.toContain("Could not check");
      }
    },
  );

  it.each(["acknowledged", "visible"] as const)(
    "dismisses the producer's current notice beside a %s terminal run",
    async (state) => {
      const run = createUpdateRunFixture({
        status: "succeeded",
        phase: "finished",
        finishedAtMs: Date.now(),
      });
      const { overlays, context } = updateFixture(
        async () => ({
          lastRun: run,
          updateAvailable: { currentVersion: "2.0.0", latestVersion: "3.0.0", channel: "stable" },
        }),
        { server: { version: "2.0.0", bootId: "fixture-boot" } },
      );
      await overlays.refreshUpdateStatus();
      if (state === "acknowledged") {
        overlays.acknowledgeUpdateRun();
      }
      const dismissal = resolveSidebarUpdateAttention(context)?.dismissal;
      const dismiss = vi.fn();
      const view = mountUpdate(context, () => dismiss(dismissal));
      expect(view.host.textContent).toContain(state === "visible" ? "OpenClaw updated" : "3.0.0");
      view.click(".sidebar-issues-panel__dismiss");
      expect(dismiss).toHaveBeenCalledExactlyOnceWith({
        kind: "updateAvailable",
        signature: JSON.stringify(
          state === "visible" ? ["run", run.runId] : ["3.0.0", "fixture-boot"],
        ),
      });
      expect(overlays.snapshot.updateRunAcknowledged).toBe(state === "acknowledged");
    },
  );

  it("leads with the restart that finishes the plugin updates its last run owes", async () => {
    const now = Date.parse("2026-11-18T12:00:00Z");
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const lastRun = createUpdateRunFixture({
      status: "succeeded",
      phase: "finished",
      trigger: "cli",
      after: { version: "2026.9.2" },
      steps: [
        { step: "finished", status: "completed" },
        { step: "finalize:owed:plugin-convergence", status: "skipped", detail: "unreachable" },
      ],
      finishedAtMs: now - 5 * 60_000,
    });
    const schedule = {
      channel: "stable",
      autoEnabled: true,
      install: { kind: "package" },
      campaign: {
        id: "campaign-owed",
        state: "countdown",
        announcedAtMs: now - 15_000,
        applyAtMs: now + 45_000,
        forceAtMs: now + 15 * 60_000,
        updatedAtMs: now - 15_000,
      },
    };
    const { overlays, context } = updateFixture(
      async () => ({
        sentinel: null,
        lastRun,
        updateAvailable: null,
        effectiveChannel: "stable",
        schedule,
      }),
      {
        server: { version: "2026.9.2", bootId: "fixture-boot" },
        features: { methods: ["update.run", "update.status", "update.hold"] },
      },
    );
    await overlays.refreshUpdateStatus();
    expect(overlays.snapshot.updateRun?.runId).toBe(lastRun.runId);
    expect(resolveSidebarUpdateAttention(context)?.dismissal).toBeNull();
    const view = mountUpdate(context);
    const text = (selector: string) => view.find(selector)?.textContent?.trim();
    expect(text(".sidebar-issues-panel__entity")).toBe("Finishing update");
    expect(text(".sidebar-issues-panel__state")).toBe(
      "Restarting in 0:45 to finish plugin updates",
    );
    expect(text(".sidebar-update-card__hold")).toBe("Hold 1 h");
    expect(text(".sidebar-update-card__title")).toBe("✅ OpenClaw updated to 2026.9.2.");
  });
});
