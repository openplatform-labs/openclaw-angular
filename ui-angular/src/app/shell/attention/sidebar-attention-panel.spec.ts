/*
 * Port of ui/src/components/sidebar-attention-layout.browser.test.ts without the sizes, which need
 * a browser: see src/gallery/sections/attention.ts.
 */
import { inputBinding, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { MentionInboxItem } from "@openclaw/gateway-protocol";
import type { ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { createApplicationOverlays } from "@ui/app/overlays.ts";
import {
  buildSidebarInboxEntries,
  type SidebarAttentionItem,
  type SidebarInboxEntry,
} from "@ui/components/sidebar-attention-entries.ts";
import { inboxMention } from "@ui/components/sidebar-inbox.test-support.ts";
import { i18n } from "@ui/i18n/index.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { overlaySettled, prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { execApproval } from "../approvals/testing/approval-fixture";
import { SidebarAttentionPanel, type SidebarAttentionPanelProps } from "./sidebar-attention-panel";
import { AUTH_WARNING, createAttentionContext, createMentions } from "./testing/attention-fixture";
import { createAttentionGateway } from "./testing/attention-gateway";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const cleanups: (() => void)[] = [];

beforeEach(async () => {
  await i18n.setLocale("en");
});

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  cleanups.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const inboxEntries = (
  attention: readonly SidebarAttentionItem[],
  mentions: readonly MentionInboxItem[] = [],
) => buildSidebarInboxEntries({ approvals: [], attention, mentions, update: null });

const approvalEntries = (approvals: readonly ExecApprovalRequest[]) =>
  buildSidebarInboxEntries({ approvals, attention: [], mentions: [], update: null });

function mount(
  entries: readonly SidebarInboxEntry[],
  state: Parameters<typeof createMentions>[0] = {},
) {
  const harness = createAttentionGateway();
  const overlays = createApplicationOverlays(harness.gateway);
  cleanups.push(() => overlays.dispose());
  const mentions = createMentions({
    items: entries.flatMap((entry) => (entry.type === "mention" ? [entry.mention] : [])),
    ...state,
  });
  const onClose = vi.fn();
  const onDismiss = vi.fn();
  const onNavigate = vi.fn();
  const onOpen = vi.fn();
  const props = signal<SidebarAttentionPanelProps>({
    entries,
    mentionSource: mentions.capability,
    panelPosition: { left: 0, anchor: "top", top: 0 },
    onClose,
    onDismiss,
    onNavigate,
    onOpen,
  });
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useValue: createAttentionContext({ gateway: harness.gateway, overlays }),
      },
    ],
  });
  const fixture = TestBed.createComponent(SidebarAttentionPanel, {
    bindings: [inputBinding("props", props)],
  });
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  TestBed.tick();
  const part = <T extends HTMLElement>(name: string) =>
    host.querySelector<T>(`.sidebar-issues-panel__${name}`);
  return {
    host,
    harness,
    mentions,
    onClose,
    onDismiss,
    onNavigate,
    onOpen,
    part,
    selectTab(tab: string): void {
      host.querySelector<HTMLElement>(`#sidebar-issues-tab-${tab}`)!.click();
      TestBed.tick();
    },
    /** The items of the menu in the header, which opens for it. */
    async openMenu(): Promise<Map<string, HTMLElement>> {
      part("more")!.click();
      TestBed.tick();
      await overlaySettled();
      TestBed.tick();
      return new Map(
        [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((item) => [
          item.textContent.trim(),
          item,
        ]),
      );
    },
    publish(next: readonly SidebarInboxEntry[]): void {
      props.update((current) => ({ ...current, entries: next }));
      TestBed.tick();
    },
  };
}

describe("SidebarAttentionPanel", () => {
  it("is a named dialog in the top layer, whose list has the focus", () => {
    const { host, part } = mount([AUTH_WARNING]);
    const dialog = host.querySelector("[role=dialog]")!;
    expect(dialog.closest("openclaw-menu-surface")).not.toBeNull();
    expect(host.querySelector(`#${dialog.getAttribute("aria-labelledby")}`)?.textContent).toBe(
      "Notifications",
    );
    const list = part("list")!;
    expect(document.activeElement).toBe(list);
    expect(list.getAttribute("aria-labelledby")).toBe("sidebar-issues-tab-all");
    expect(host.querySelector("#sidebar-issues-tab-all")).not.toBeNull();
  });

  it("offers only what the selected tab can dismiss", async () => {
    const view = mount([AUTH_WARNING]);
    view.selectTab("approvals");
    expect(view.part("empty")?.textContent?.trim()).toBe("No requests or alerts yet.");
    const items = await view.openMenu();
    expect([...items.keys()]).toEqual(["Notification settings"]);
    items.get("Notification settings")!.click();
    expect(view.onNavigate).toHaveBeenCalledExactlyOnceWith("notifications");
  });

  it.each(["system", "mentions", "all"] as const)(
    "dismisses only the selected %s tab without mixing mentions and local snoozes",
    async (selectedTab) => {
      const secondWarning: SidebarAttentionItem = {
        ...AUTH_WARNING,
        label: "Anthropic",
        dismissal: { kind: "modelAuthExpired", signature: "anthropic" },
        signature: "anthropic",
      };
      const view = mount(
        inboxEntries(
          [AUTH_WARNING, secondWarning],
          [inboxMention("mention-a"), inboxMention("mention-b")],
        ),
        { dismissing: ["mention-b"] },
      );
      view.selectTab(selectedTab);
      expect(
        [...view.host.querySelectorAll<HTMLElement>("[data-mention-id]")].map(
          (row) => row.dataset["mentionId"],
        ),
      ).toEqual(selectedTab === "system" ? [] : ["mention-a", "mention-b"]);
      (await view.openMenu()).get("Dismiss shown")!.click();
      expect(view.mentions.dismissed).toEqual(selectedTab === "system" ? [] : [["mention-a"]]);
      expect(view.onDismiss.mock.calls).toEqual(
        selectedTab === "mentions" ? [] : [[AUTH_WARNING.dismissal], [secondWarning.dismissal]],
      );
    },
  );

  it("shows mention loading only after a delay and only while the list has nothing to show", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const view = mount(inboxEntries([AUTH_WARNING]), { phase: "loading" });
    const states = () => ["loading", "mentions-note", "empty"].map((name) => view.part(name));
    vi.advanceTimersByTime(1_000);
    TestBed.tick();
    expect(states()).toEqual([null, null, null]);
    view.selectTab("mentions");
    expect([view.part("loading"), view.part("empty")]).toEqual([null, null]);
    vi.advanceTimersByTime(300);
    TestBed.tick();
    expect(view.part("loading")?.textContent?.trim()).toBe("Loading mentions…");
    view.mentions.publish({ phase: "ready" });
    TestBed.tick();
    expect(view.part("loading")).toBeNull();
    expect(view.part("empty")).not.toBeNull();
  });

  it("keeps existing mentions visible with a refresh action after a request fails", () => {
    const view = mount(inboxEntries([], [inboxMention("mention-a")]), {
      phase: "error",
      error: "Connection interrupted",
    });
    view.selectTab("mentions");
    expect(view.host.querySelector('[data-mention-id="mention-a"]')).not.toBeNull();
    expect(view.part("empty")).toBeNull();
    const error = view.host.querySelector('.sidebar-issues-panel__mentions-note[role="status"]')!;
    expect(error.textContent).toContain("Connection interrupted");
    const refresh = error.querySelector("button")!;
    expect(refresh.textContent.trim()).toBe("Refresh mentions");
    refresh.click();
    expect(view.mentions.refreshes()).toBe(1);
  });

  it("does not offer to dismiss mentions without the right of the gateway", async () => {
    const view = mount(inboxEntries([], [inboxMention("mention-a")]));
    const { hello } = view.harness.gateway.snapshot;
    view.harness.update({ hello: { ...hello!, features: { methods: [] } } });
    TestBed.tick();
    const dismiss = view.part<HTMLButtonElement>("dismiss")!;
    expect(dismiss.disabled).toBe(true);
    expect([...(await view.openMenu()).keys()]).toEqual(["Notification settings"]);
    expect(view.mentions.dismissed).toEqual([]);
  });

  it("moves the focus to the next row when a mention is dismissed", () => {
    const view = mount(inboxEntries([], [inboxMention("a"), inboxMention("b")]));
    const [first, second] = view.host.querySelectorAll<HTMLElement>("summary");
    const dismiss = first!.querySelector("button")!;
    dismiss.focus();
    dismiss.click();
    expect(view.mentions.dismissed).toEqual([["a"]]);
    expect(document.activeElement).toBe(second);
  });

  it("keeps a row and its focus when another one arrives", () => {
    const view = mount(inboxEntries([], [inboxMention("a")]));
    const summary = view.host.querySelector("summary")!;
    summary.click();
    summary.focus();
    view.publish(inboxEntries([AUTH_WARNING], [inboxMention("a"), inboxMention("b")]));
    expect(view.host.querySelectorAll("[data-issue-row-focus]")).toHaveLength(3);
    expect(document.activeElement).toBe(summary);
    expect(summary.closest("details")!.open).toBe(true);
  });

  it("keeps the focus in the list when someone else decides about the request", () => {
    const requests = [execApproval({ id: "a" }), execApproval({ id: "b" })];
    const view = mount(approvalEntries(requests));
    const row = (id: string) => view.host.querySelector<HTMLElement>(`[data-approval-id="${id}"]`);
    row("a")!.querySelector<HTMLElement>("[data-issue-row-focus]")!.focus();
    view.publish(approvalEntries(requests.slice(1)));
    expect(row("a")).toBeNull();
    expect(document.activeElement).toBe(row("b")!.querySelector("[data-issue-row-focus]"));
    view.publish([]);
    expect(document.activeElement).toBe(view.part("list"));
  });

  it("does not take the focus from elsewhere when a request goes", () => {
    const view = mount(approvalEntries([execApproval({ id: "a" })]));
    view.host.querySelector<HTMLElement>("[data-issue-row-focus]")!.focus();
    const elsewhere = view.part("more")!;
    elsewhere.focus();
    view.publish([]);
    expect(document.activeElement).toBe(elsewhere);
  });

  it("closes with Escape and from the backdrop", async () => {
    const view = mount([]);
    view
      .part("list")!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    expect(view.onClose).toHaveBeenCalledOnce();
    view.part("backdrop")!.click();
    view.part("backdrop")!.click();
    await Promise.resolve();
    expect(view.onClose).toHaveBeenCalledTimes(2);
  });
});
