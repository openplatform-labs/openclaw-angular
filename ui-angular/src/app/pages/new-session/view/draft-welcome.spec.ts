import { Component, computed, signal, type TemplateRef, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { sessionsResult } from "@ui/lib/sessions/session-capability.test-support.ts";
import type { NewSessionPageOwner } from "@ui/pages/new-session/new-session-page-owner.ts";
import { expect, it, onTestFinished } from "vitest";
import {
  prepareJsdomForComposer,
  provideComposerApplication,
} from "../../../chat/composer/shell/testing/composer-page";
import type { NewSessionDraftPageView } from "../submission/draft-page-view";
import { DraftWelcome } from "./draft-welcome";

prepareJsdomForComposer();

type Welcome = ReturnType<NewSessionDraftPageView["welcome"]>;

function row(id: string, label: string, time: number, agent = "main"): GatewaySessionRow {
  return { key: `agent:${agent}:dashboard:${id}`, kind: "direct", label, updatedAt: time };
}

function roster(rows: GatewaySessionRow[], revision = 1) {
  const listeners = new Set<() => void>();
  const listSnapshot = () => ({
    result: sessionsResult(rows, revision),
    loading: false,
    error: null,
    agentId: null,
  });
  return {
    listSnapshot,
    listeners,
    subscribeList(_scope: unknown, notify: (snapshot: ReturnType<typeof listSnapshot>) => void) {
      const update = () => notify(listSnapshot());
      listeners.add(update);
      return () => listeners.delete(update);
    },
    publish: () => listeners.forEach((notify) => notify()),
  };
}

@Component({
  imports: [DraftWelcome],
  template: `
    <ng-template #composer><textarea></textarea></ng-template>
    <app-draft-welcome [owner]="owner()" [view]="view" [composer]="template()" />
  `,
})
class Host {
  readonly sessions = signal(roster([]));
  readonly options = signal<Welcome>({
    assistantName: "Assistant",
    assistantAvatar: null,
    sessionKey: "agent:main:main",
    onDraftChange: () => undefined,
    onSend: () => undefined,
  });
  protected readonly owner = computed(
    // SAFETY: the welcome reads nothing else of its owner without an agent to choose.
    () => ({ context: { sessions: this.sessions() } }) as unknown as NewSessionPageOwner,
  );
  // SAFETY: the parts of the view that the welcome reads.
  protected readonly view = {
    welcome: this.options,
    composerOptions: () => ({ isCatalogTarget: false }),
    agentSelect: () => null,
    welcomeHint: () => undefined,
    visibility: { visibility: () => "normal" },
  } as unknown as NewSessionDraftPageView;
  protected readonly template = viewChild.required<TemplateRef<unknown>>("composer");
}

function mount(rows: GatewaySessionRow[], options: Partial<Welcome> = {}) {
  provideComposerApplication();
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  const sessions = roster(rows);
  host.sessions.set(sessions);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  const refresh = (patch: Partial<Welcome> = {}) => {
    host.options.update((current) => ({ ...current, ...patch }));
    TestBed.tick();
  };
  refresh(options);
  return {
    fixture,
    host,
    root,
    sessions,
    refresh,
    recentName: () => root.querySelector(".agent-chat__recent-name")?.textContent.trim(),
  };
}

it("reads recent sessions only while they are seen, and lets go of a former list", () => {
  let reads = 0;
  let oldestAt = 1;
  const oldest: GatewaySessionRow = {
    ...row("old", "Oldest", oldestAt),
    get updatedAt() {
      reads += 1;
      return oldestAt;
    },
  };
  const rows = Array.from({ length: 5 }, (_, i) => row(`recent-${i}`, `Recent ${i}`, 100 + i));
  const { fixture, host, recentName, refresh, root, sessions } = mount([...rows, oldest]);
  expect(recentName()).toBe("Recent 4");
  expect(sessions.listeners.size).toBe(1);
  expect(reads).toBeGreaterThan(0);

  reads = 0;
  refresh({ assistantName: "Assistant refreshed" });
  expect(root.querySelector("h2")?.textContent).toContain("Assistant refreshed");
  expect(reads).toBe(0);
  refresh({ fadeSecondaryContent: true });
  expect(sessions.listeners.size).toBe(0);
  reads = 0;
  oldest.label = "Moved newest";
  oldestAt = 1000;
  rows[4]!.label = "Changed while hidden";
  sessions.publish();
  for (const name of ["Typing a", "Typing ab", "Typing abc"]) {
    refresh({ assistantName: name });
  }
  expect([recentName(), reads, sessions.listeners.size]).toEqual(["Recent 4", 0, 0]);

  refresh({ fadeSecondaryContent: false });
  expect(recentName()).toBe("Moved newest");
  expect(root.textContent).toContain("Changed while hidden");
  oldest.label = "Visible newest";
  sessions.publish();
  TestBed.tick();
  expect(recentName()).toBe("Visible newest");

  const second = roster([row("recent", "Other agent", 1, "other")], 2);
  host.sessions.set(second);
  refresh({ sessionKey: "agent:other:main" });
  expect(recentName()).toBe("Other agent");
  expect([sessions.listeners.size, second.listeners.size]).toEqual([0, 1]);
  reads = 0;
  sessions.publish();
  TestBed.tick();
  expect([recentName(), reads]).toEqual(["Other agent", 0]);
  fixture.destroy();
  expect(second.listeners.size).toBe(0);
});

it("lists recent sessions instead of suggestions when there are any", () => {
  const opened: string[] = [];
  const { root } = mount(
    [
      row("current", "Current chat", 50),
      { ...row("older", "Older chat", 10), pinned: true, pinnedAt: 5 },
      { key: "agent:main:discord:group:g-1456", kind: "group", channel: "discord", updatedAt: 90 },
      row("newer", "Newer chat", 40),
    ],
    {
      sessionKey: "agent:main:dashboard:current",
      onOpenSession: (key: string) => opened.push(key),
    },
  );
  expect(root.textContent).toContain("Recent sessions");
  expect(root.querySelector(".agent-chat__suggestion")).toBeNull();
  const rows = [...root.querySelectorAll<HTMLButtonElement>(".agent-chat__recent")];
  expect(
    rows.map((entry) => entry.querySelector(".agent-chat__recent-name")?.textContent.trim()),
  ).toEqual(["Newer chat", "Older chat"]);
  rows[0]!.click();
  expect(opened).toEqual(["agent:main:dashboard:newer"]);
});

it("puts the suggestion that is shown into the draft", () => {
  const drafts: string[] = [];
  const { root } = mount([], {
    sessionKey: "agent:main:dashboard:current",
    operatorAuth: { role: "operator", scopes: ["operator.read"] },
    onDraftChange: (draft: string) => drafts.push(draft),
  });
  const tour = [...root.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
    button.textContent.includes("Tour OpenClaw’s code and docs"),
  );
  tour!.click();
  expect(drafts).toEqual(["Tour OpenClaw’s code and docs"]);
});
