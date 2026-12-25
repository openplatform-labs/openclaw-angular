import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { createComposerProgressCard, type ProgressCardProps } from "./progress-card";

const row = (key: string, overrides: Partial<GatewaySessionRow> = {}): GatewaySessionRow => ({
  key,
  kind: "direct",
  updatedAt: 1,
  ...overrides,
});
const card = { sessionKey: "agent:main:main", revision: 1, updatedAt: 1, markdown: "Progress" };

function mount(overrides: Partial<ProgressCardProps> = {}) {
  const props = signal<ProgressCardProps>({
    sessionKey: "agent:main:main",
    connected: true,
    canSend: true,
    queue: [],
    readingHistory: false,
    ...overrides,
  });
  const view = TestBed.runInInjectionContext(() => createComposerProgressCard(props));
  const shown = () => {
    const current = view();
    if (!current || current === "loading") {
      throw new Error("No card");
    }
    return current;
  };
  return { view, props, shown };
}

describe("progress above the composer", () => {
  it("keeps its place while the card loads, and only then", () => {
    const { view, props } = mount();
    expect(view()).toBeNull();
    props.update((chat) => ({ ...chat, progressCardInitialLoading: true }));
    expect(view()).toBe("loading");
    props.update((chat) => ({ ...chat, progressCard: card }));
    expect(view()).toMatchObject({ card, hasActiveRun: false, startsCollapsed: false });
  });

  it("offers a refresh only with a connection and the right to send", () => {
    const refresh = { onRefresh: vi.fn() };
    const { props, shown } = mount({ progressCard: card, progressCardRefresh: refresh });
    expect(shown().refresh).toBe(refresh);
    props.update((chat) => ({ ...chat, canSend: false }));
    expect(shown().refresh).toBeUndefined();
    props.update((chat) => ({ ...chat, canSend: true, connected: false }));
    expect(shown().refresh).toBeUndefined();
    expect(shown().runtime.connected).toBe(false);
  });

  it("tells how the run and its helpers stand", () => {
    const { shown } = mount({
      progressCard: card,
      runActive: true,
      selectedSession: row("agent:main:main", { status: "running", startedAt: 5 }),
      subagentParentKey: "agent:main:main",
      subagentSessionsHydrated: true,
      subagentSessions: [
        row("agent:main:main"),
        row("agent:main:subagent:one", {
          spawnedBy: "agent:main:main",
          status: "running",
          hasActiveRun: true,
        }),
      ],
    });
    expect(shown()).toMatchObject({
      sessionStatus: "running",
      startedAt: 5,
      hasActiveRun: true,
      runtime: { known: true, hasActiveSubagentRun: true, children: { running: 1 } },
    });
  });
});
