import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { installSessionTitleRegistrar } from "@ui/components/session-progress-hovercard-target.ts";
import { vi } from "vitest";
import { SessionGitDiff } from "./session-git-diff";
import { SessionGlyph, type SessionRunVisibility } from "./session-glyph";
import { SessionLink } from "./session-link";
import { SessionTitlePlaceholder } from "./session-title-placeholder";
import { SidebarSessionSubtitle } from "./sidebar-session-subtitle";
import { TeamSessionSlots } from "./team-session-slots-view";
import { sidebarSession as row } from "./testing/sidebar-session";

function mount<T>(type: new () => T, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(type);
  const update = (next: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(next)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  };
  update(inputs);
  const root: HTMLElement = fixture.nativeElement;
  return { fixture, root, update };
}

describe("SessionGlyph", () => {
  it("keeps its content when a run starts, waits and gets a name", () => {
    @Component({
      imports: [SessionGlyph],
      template: `
        <app-session-glyph
          [running]="running()"
          [queued]="queued()"
          [runningLabel]="label()"
          [unread]="true"
        >
          <b>icon</b>
        </app-session-glyph>
      `,
    })
    class Host {
      readonly running = signal(false);
      readonly queued = signal(false);
      readonly label = signal<string | undefined>(undefined);
    }
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const icon = root.querySelector("b");
    const label = () => root.querySelector(".session-glyph__ring")?.getAttribute("aria-label");
    expect(label()).toBeUndefined();
    expect(root.querySelector(".session-glyph__badge--unread")?.getAttribute("aria-label")).toBe(
      "Unread",
    );
    fixture.componentInstance.running.set(true);
    fixture.detectChanges();
    expect(label()).toBe("Active run");
    fixture.componentInstance.queued.set(true);
    fixture.detectChanges();
    expect(label()).toBe("Queued");
    fixture.componentInstance.label.set("Waiting for subagents");
    fixture.detectChanges();
    expect(label()).toBe("Waiting for subagents");
    expect(root.querySelector(".session-glyph__content b")).toBe(icon);
  });

  it("stands still while its row is outside the view and stops looking when it goes", () => {
    let report: (hidden: boolean) => void = () => {};
    const observe = vi.fn();
    const visibility: SessionRunVisibility = (changed) => {
      report = changed;
      return observe;
    };
    const { fixture, root } = mount(SessionGlyph, {
      running: true,
      bare: true,
      runVisibility: visibility,
    });
    const ring = root.querySelector(".session-glyph__ring")!;
    expect(observe).toHaveBeenCalledExactlyOnceWith(ring);
    report(true);
    fixture.detectChanges();
    expect(ring.classList).toContain("session-run-indicator--offscreen");
    report(false);
    fixture.detectChanges();
    expect(ring.classList).not.toContain("session-run-indicator--offscreen");
  });
});

describe("TeamSessionSlots", () => {
  const named = (root: HTMLElement, label: string) => root.querySelector(`[aria-label="${label}"]`);

  it("counts children and unread sessions, and shows the most urgent state", () => {
    const running = row({ hasActiveRun: true, status: "running", unread: true });
    const { root, update } = mount(TeamSessionSlots, { rows: [running], childCount: 4 });
    expect(named(root, "Child sessions: 4")?.textContent.trim()).toBe("4");
    expect(root.querySelector(".session-unread-dot")).not.toBeNull();
    expect(root.querySelector(".session-glyph__ring")?.getAttribute("aria-label")).toBe(
      "Active run",
    );
    update({ rows: [running, row({ unread: true, status: "failed" })] });
    expect(root.querySelector(".sidebar-agent-roster__unread")?.textContent).toBe("2");
    expect(root.querySelector(".sidebar-session-team-state__failure")).not.toBeNull();
    expect(root.querySelector(".session-glyph__ring")).toBeNull();
    update({
      rows: [
        row({ attention: { kind: "error", reason: "Synthetic failure", sourceSessionKey: "x" } }),
      ],
    });
    expect(root.querySelector("[data-session-attention='error']")).not.toBeNull();
  });

  it("shows conflicts of the group and draws nothing for a quiet team", () => {
    const { root, update } = mount(TeamSessionSlots, { rows: [row({})], groupConflicts: 2 });
    expect(named(root, "Cloud worker children: 2 workspace conflicts")).not.toBeNull();
    update({ groupConflicts: 0 });
    expect(root.querySelector(".sidebar-session-team-state")).toBeNull();
    update({ statusOnly: true, childCount: 3, rows: [row({ hasActiveRun: true })] });
    expect(root.querySelector(".sidebar-session-team-state")).toBeNull();
  });
});

describe("SidebarSessionSubtitle", () => {
  it("names the tool and marks a narration", () => {
    const { root, update } = mount(SidebarSessionSubtitle, {
      subtitle: "Running focused tests",
      toolName: "exec",
    });
    const text = () => root.querySelector(".sidebar-recent-session__subtitle");
    expect(root.querySelector(".sidebar-session-tool")?.getAttribute("aria-label")).toBe(
      "Tool: exec",
    );
    expect(text()?.textContent).toBe("Running focused tests");
    update({ narration: "Running focused tests", toolName: undefined });
    expect(text()?.classList).toContain("sidebar-recent-session__subtitle--narration");
    expect(root.querySelector(".sidebar-session-tool")).toBeNull();
    update({ subtitle: undefined });
    expect(text()).toBeNull();
  });
});

describe("SessionGitDiff", () => {
  it("shows what it knows, and is a button when the difference can be opened", () => {
    const open = vi.fn();
    const { root, update } = mount(SessionGitDiff, {
      item: { additions: 1234, deletions: 5 },
      classPrefix: "chat-pr",
      locale: "en-US",
    });
    expect(root.querySelector("span.chat-pr__diff")?.textContent.replace(/\s/g, "")).toBe(
      "+1,234−5",
    );
    update({ open, item: { additions: 0 } });
    const button = root.querySelector("button")!;
    expect(button.textContent.trim()).toBe("+0");
    expect(button.getAttribute("aria-label")).not.toBe("chat.sessionDiff.show");
    button.click();
    expect(open).toHaveBeenCalledExactlyOnceWith(button);
    update({ item: {} });
    expect(root.querySelector(".chat-pr__diff")).toBeNull();
  });
});

describe("SessionLink", () => {
  it("registers its label for the title and opens inside the page", async () => {
    const release = vi.fn();
    const register = vi.fn(() => release);
    installSessionTitleRegistrar(register);
    const open = vi.fn();
    const { fixture, root } = mount(SessionLink, {
      sessionKey: "agent:main:other",
      label: "Other session",
      href: "/chat/main/other",
      open,
    });
    await fixture.whenStable();
    const link = root.querySelector("a")!;
    const label = root.querySelector<HTMLElement>(".session-label")!;
    expect(label.textContent).toBe("Other session");
    await vi.waitFor(() => expect(register).toHaveBeenCalledWith(link, label));

    const press = (event: MouseEvent | KeyboardEvent) => {
      link.addEventListener("click", (click) => click.preventDefault(), { once: true });
      link.dispatchEvent(event);
      return open.mock.calls.splice(0).length;
    };
    expect(press(new MouseEvent("click", { cancelable: true }))).toBe(1);
    expect(press(new MouseEvent("click", { cancelable: true, metaKey: true }))).toBe(0);
    expect(press(new KeyboardEvent("keydown", { key: " ", cancelable: true }))).toBe(1);
    expect(press(new KeyboardEvent("keydown", { key: " ", ctrlKey: true }))).toBe(0);
    fixture.destroy();
    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
  });
});

it("holds the place of a title that is not known yet", () => {
  const { root } = mount(SessionTitlePlaceholder, {});
  expect(root.firstElementChild).not.toBeNull();
});
