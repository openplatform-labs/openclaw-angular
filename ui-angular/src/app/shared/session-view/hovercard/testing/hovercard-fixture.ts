import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ProgressCard } from "@openclaw/gateway-protocol";
import { SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD } from "@openclaw-src/gateway/control-ui-contract.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { SidebarSessionHovercardRow } from "@ui/components/app-sidebar-session-types.ts";
import { vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { SessionHovercard, type SessionHovercardInput } from "../session-hovercard";
import type { SessionHovercardSidebar } from "../session-progress-hovercard";
import {
  SessionProgressHovercardProvider,
  type SessionProgressHovercardElement,
} from "../session-progress-hovercard-provider";

@Component({
  imports: [SessionHovercard],
  template: `
    @let shown = value();
    <app-session-hovercard
      [row]="shown.row"
      [title]="shown.title"
      [selfUserId]="shown.selfUserId"
      [avatarAuth]="shown.avatarAuth"
      [personActivity]="shown.personActivity"
      [pullRequests]="shown.pullRequests"
      [progressCard]="shown.progressCard"
      [connected]="shown.connected"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CardHost {
  readonly value = signal<SessionHovercardInput>({});
}

const updates = new WeakMap<HTMLElement, (input: SessionHovercardInput) => void>();

/** The card by itself. With the element of an earlier call it updates that card. */
export function renderCard(input: SessionHovercardInput, container?: HTMLElement): HTMLElement {
  const update = container && updates.get(container);
  if (update) {
    update(input);
    return container;
  }
  const fixture = TestBed.createComponent(CardHost);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const show = (next: SessionHovercardInput) => {
    fixture.componentInstance.value.set(next);
    fixture.detectChanges();
  };
  updates.set(root, show);
  show(input);
  return root;
}

function subscriptions<T>() {
  const listeners = new Set<(value: T) => void>();
  return {
    subscribe(this: void, listener: (value: T) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit(value: T) {
      listeners.forEach((listener) => listener(value));
    },
  };
}

@Component({
  imports: [SessionProgressHovercardProvider],
  template: `
    @if (mounted()) {
      <openclaw-session-progress-hovercard-provider [sidebar]="sidebar()">
        <openclaw-app-sidebar></openclaw-app-sidebar>
      </openclaw-session-progress-hovercard-provider>
    }
  `,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProviderHost {
  readonly mounted = signal(true);
  readonly sidebar = signal<SessionHovercardSidebar | null>(null);
}

/** Port of ui/src/components/session-progress-hovercard.test-support.ts. */
export async function createHovercard({
  sessionKey = "global",
  card,
  holdProgress = false,
  rowDetails: initialRowDetails = {},
  triggerKind = "sidebar",
  sidebar = true,
  known = true,
  navigate = vi.fn(),
}: {
  sessionKey?: string;
  card?: ProgressCard | null;
  holdProgress?: boolean;
  rowDetails?: Partial<SidebarSessionHovercardRow>;
  triggerKind?: "sidebar" | "markdown";
  /** Whether the sidebar is in the document. */
  sidebar?: boolean;
  /** Whether the sidebar knows the session. */
  known?: boolean;
  navigate?: ReturnType<typeof vi.fn>;
} = {}) {
  let rowDetails = initialRowDetails;
  let selectedId = "research";
  let releaseProgress: (() => void) | undefined;
  const selection = subscriptions<ApplicationContext["agentSelection"]["state"]>();
  const sessions = subscriptions<void>();
  const snapshots = subscriptions<void>();
  const events =
    subscriptions<Parameters<Parameters<ApplicationGateway["subscribeEvents"]>[0]>[0]>();
  const emit = (event: string, payload: unknown) => events.emit({ type: "event", event, payload });
  const request = vi.fn(
    async (method: string, params: { sessionKey?: string; agentId?: string }) => {
      if (method === SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD) {
        return { sessions: {} };
      }
      if (method !== "progressCard.get") {
        throw new Error(`Unexpected request: ${method}`);
      }
      const owner = params.agentId ?? params.sessionKey?.split(":")[1];
      if (holdProgress && owner === "research") {
        await new Promise<void>((resolve) => {
          releaseProgress = resolve;
        });
      }
      if (card !== undefined) {
        return { card };
      }
      const key = params.sessionKey?.startsWith("agent:")
        ? params.sessionKey
        : `agent:${params.agentId}:${params.sessionKey}`;
      return {
        card: {
          sessionKey: key,
          revision: 1,
          updatedAt: 1,
          markdown: `${owner} progress`,
          steps: [{ step: `${owner} progress`, status: "in_progress" }],
        },
      };
    },
  );
  const agentsList = { agents: [{ id: "research" }], defaultId: "research", mainKey: "main" };
  // SAFETY: the hovercard and the titles of links only read these members.
  const gateway = {
    snapshot: {
      phase: "connected",
      assistantAgentId: "main",
      client: { request },
      hello: {
        auth: { role: "operator", scopes: ["operator.read"] },
        features: { methods: ["progressCard.get", SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD] },
      },
    },
    connection: { token: "", password: "" },
    subscribe: snapshots.subscribe,
    subscribeEvents: events.subscribe,
  } as unknown as ApplicationGateway;
  const context = {
    gateway,
    basePath: "",
    navigate,
    agents: { state: { agentsList } },
    sessions: {
      subscribe: sessions.subscribe,
      state: { result: { sessions: [{ key: sessionKey, displayName: "Listed session" }] } },
    },
    agentSelection: {
      get state() {
        return { selectedId, scopeId: selectedId };
      },
      subscribe: selection.subscribe,
    },
  } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const fixture = TestBed.createComponent(ProviderHost);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  fixture.componentInstance.sidebar.set({
    expandedAgentId: () => selectedId,
    findSidebarHovercardRowByKey: () =>
      known
        ? {
            label: `${selectedId} session`,
            hasAutomation: false,
            hasActiveRun: false,
            ...rowDetails,
          }
        : undefined,
  });
  fixture.autoDetectChanges();
  const provider = root.querySelector<SessionProgressHovercardElement>(
    "openclaw-session-progress-hovercard-provider",
  )!;
  const sidebarElement = provider.querySelector("openclaw-app-sidebar")!;
  const row = Object.assign(document.createElement("div"), {
    className: triggerKind === "markdown" ? "chat-thread" : "sidebar-recent-session",
  });
  const trigger = Object.assign(document.createElement("a"), {
    className:
      triggerKind === "markdown" ? "markdown-session-link" : "sidebar-recent-session__link",
    href: "#",
    textContent: "Session",
  });
  (triggerKind === "markdown" ? trigger : row).dataset["sessionKey"] = sessionKey;
  row.append(trigger);
  (sidebar && triggerKind === "sidebar" ? sidebarElement : provider).append(row);
  if (!sidebar) {
    sidebarElement.remove();
  }
  const emitPullRequests = (snapshot: unknown) =>
    emit("controlUi.sessionPullRequests.changed", { sessions: { [sessionKey]: snapshot } });
  const reads = (method: string) =>
    request.mock.calls.filter(([called]) => called === method).length;
  return {
    provider,
    gateway,
    row,
    trigger,
    request,
    navigate,
    getReads: () => reads("progressCard.get"),
    getPullRequestReads: () => reads(SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD),
    unmount() {
      fixture.componentInstance.mounted.set(false);
      fixture.detectChanges();
    },
    destroy: () => fixture.destroy(),
    focus() {
      trigger.blur();
      trigger.focus();
    },
    select(agentId: string) {
      selectedId = agentId;
      selection.emit(context.agentSelection.state);
    },
    updateRow(details: Partial<SidebarSessionHovercardRow>) {
      rowDetails = { ...rowDetails, ...details };
      sessions.emit();
    },
    emitPullRequestStatus: (status: "ready" | "rate-limited" | "unavailable") =>
      emitPullRequests({ status, rateLimited: status === "rate-limited", pullRequests: [] }),
    emitPullRequests: (pullRequests: readonly unknown[]) =>
      emitPullRequests({ status: "ready", rateLimited: false, pullRequests }),
    emitProgressChange: (revision = 2) => emit("progressCard.changed", { sessionKey, revision }),
    async releaseProgress() {
      releaseProgress?.();
      await Promise.all(request.mock.results.map((result) => result.value));
    },
  };
}
