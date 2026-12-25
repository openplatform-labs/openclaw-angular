import { TestBed } from "@angular/core/testing";
import type { SessionParticipant } from "@openclaw/gateway-protocol/schema/session-participant";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import type { SessionCreatedActor } from "@ui/lib/session-owner.ts";
import { resolveSessionLeadingState, SessionLeadingIndicator } from "./session-leading-state";
import { sidebarSession } from "./testing/sidebar-session";

/** Port of the indicator cases of ui/src/components/app-sidebar-session-row-render.test.tsx. */

const session = (fields: Partial<SidebarRecentSession> = {}, icon?: string) =>
  sidebarSession({ icon, ...fields });
const ADA: SessionCreatedActor = {
  type: "human",
  id: "ada",
  label: "Ada",
  identity: { type: "profile", id: "ada" },
};
const participant = (id: string): SessionParticipant => ({
  identity: { type: "profile", id },
  label: id,
});

function mount(row: SidebarRecentSession, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(SessionLeadingIndicator);
  const host: HTMLElement = fixture.nativeElement;
  const show = (next: SidebarRecentSession) => {
    fixture.componentRef.setInput("session", next);
    fixture.detectChanges();
  };
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  show(row);
  return {
    host,
    show,
    fixture,
    ring: () => host.querySelector(".session-glyph__ring"),
    named: (label: string) => host.querySelectorAll(`[aria-label="${label}"]`),
  };
}

it("keeps a session with only background processes idle", () => {
  const row = session({ backgroundProcessCount: 1 }, "book");
  const view = mount(row);
  expect(view.ring()).toBeNull();
  view.show({ ...row, hasActiveRun: true, isRunVisuallyActive: true });
  expect(view.ring()?.getAttribute("aria-label")).toBe("Active run");
});

it("says that subagents work until the session itself does", () => {
  const row = session({ unread: true, runningChildCount: 1 }, "book");
  const view = mount(row);
  expect(view.ring()?.getAttribute("aria-label")).toBe("Subagents working");
  expect(view.named("Unread")).toHaveLength(0);
  view.show({ ...row, hasActiveRun: true, isRunVisuallyActive: true, status: "running" });
  expect(view.ring()?.getAttribute("aria-label")).toBe("Active run");
  view.show({ ...row, hasActiveRun: true, isRunVisuallyActive: true, status: "queued" });
  expect(view.ring()?.getAttribute("aria-label")).toBe("Subagents working");
  expect(view.ring()?.classList).not.toContain("session-glyph__ring--queued");
  view.show({ ...row, runningChildCount: 0, hasActiveRun: true, status: "queued" });
  expect(view.ring()?.getAttribute("aria-label")).toBe("Queued");
  expect(view.ring()?.classList).toContain("session-glyph__ring--queued");
});

it("adds a ring for accepted child waits, not just busy visible descendants", () => {
  const row = session(
    {
      unread: true,
      runningChildCount: 1,
      childSessionKeys: ["agent:main:child"],
      // SAFETY: the indicator reads only these two fields.
      subagentSummary: {
        runningChildCount: 0,
        attention: { kind: "none" },
      } as SidebarRecentSession["subagentSummary"],
    },
    "book",
  );
  const view = mount(row);
  expect(view.ring()).toBeNull();
  expect(view.named("Unread")).toHaveLength(1);

  view.show({ ...row, yieldWaitReasons: ["children", "background-command"] });
  expect(view.ring()?.getAttribute("aria-label")).toBe("Waiting for subagents");
  view.show({ ...row, yieldWaitReasons: ["background-command"] });
  expect(view.ring()?.getAttribute("aria-label")).toBe("Waiting for a background command");
  view.show({ ...row, yieldWaitReasons: ["message"] });
  expect(view.ring()).toBeNull();
  expect(view.named("Waiting for a message")).toHaveLength(1);
  view.show({ ...row, hasActiveRun: true, isRunVisuallyActive: true, status: "running" });
  expect(view.ring()?.getAttribute("aria-label")).toBe("Active run");
  expect(view.named("Waiting for a message")).toHaveLength(0);
});

it.each(["owner", "icon"] as const)("retains %s artwork when a row is published again", (kind) => {
  const row = session({}, kind === "icon" ? "book" : undefined);
  const view = mount(row, kind === "owner" ? { ownerActor: ADA } : {});
  const content = view.host.querySelector(".session-glyph__content")!;
  const artwork = content.querySelector(".session-owner-chip, .session-css-icon")!;
  const mask = (artwork as HTMLElement).style.maskImage;
  view.show({ ...row, updatedAt: 2 });
  expect(content.contains(artwork)).toBe(true);
  if (kind === "icon") {
    view.show({ ...row, icon: "bot" });
    expect(content.contains(artwork)).toBe(true);
    expect((artwork as HTMLElement).style.maskImage).not.toBe(mask);
  } else {
    view.fixture.componentRef.setInput("ownerActor", { ...ADA, label: "Ada renamed" });
    view.fixture.detectChanges();
    expect(content.contains(artwork)).toBe(true);
    expect(artwork.getAttribute("aria-label")).toContain("Ada renamed");
  }
});

it("runs around an owner chip with others as a pair and names whom it shows", () => {
  const participants = [participant("bob")];
  const row = session({ participants, hasActiveRun: true });
  const view = mount(row, { ownerActor: ADA });
  expect(view.host.querySelector(".session-glyph__trace")?.getAttribute("role")).toBe("img");
  expect(view.ring()).toBeNull();
  expect(resolveSessionLeadingState({ session: row, ownerActor: ADA })).toMatchObject({
    renderedIdentities: [ADA.identity, participants[0]!.identity],
    ring: "pair",
    circular: true,
  });
  const crowd = session({ participants, participantCount: 3 });
  expect(
    resolveSessionLeadingState({ session: crowd, ownerActor: ADA }).renderedIdentities,
  ).toEqual([ADA.identity]);
});

it("shows attention first and leaves it to the end of a row with trailing state", () => {
  const row = session(
    { attention: { kind: "error", reason: "Synthetic failure", sourceSessionKey: "x" } },
    "book",
  );
  const view = mount(row);
  expect(view.host.querySelector("[data-session-attention='error']")).not.toBeNull();
  expect(view.host.querySelector(".session-glyph__icon")).toBeNull();
  view.fixture.componentRef.setInput("trailingState", true);
  view.fixture.detectChanges();
  expect(view.host.querySelector("[data-session-attention]")).toBeNull();
  expect(view.host.querySelector(".session-glyph__icon")).not.toBeNull();
});

it("draws a dot, a bare ring or nothing for a session without artwork", () => {
  const view = mount(session({ unread: true }));
  expect(view.host.querySelector(".session-unread-dot")?.getAttribute("aria-label")).toBe("Unread");
  view.show(session({ hasActiveRun: true }));
  expect(view.host.querySelector(".session-glyph--bare .session-glyph__ring")).not.toBeNull();
  view.show(session());
  expect(view.host.querySelector(".session-glyph, .session-unread-dot")).toBeNull();
});
