import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { Mock } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { installDialogDom, nativeDialog } from "../../shared/dialogs/testing/dialog-dom";
import { requireElementTag } from "../frame/shell-elements";
import { ExecApproval, type ExecApprovalProps } from "./exec-approval";
import type { ExecApprovalElement } from "./exec-approval.element";
import { createApprovalContext, execApproval } from "./testing/approval-fixture";

@Component({
  imports: [ExecApproval],
  template: `<openclaw-exec-approval [props]="props()" />`,
})
class Page {
  readonly props = signal<ExecApprovalProps | undefined>(undefined);
}

type Options = Partial<Omit<ExecApprovalProps, "queue" | "onDecision">> & {
  onDecision?: Mock<ExecApprovalProps["onDecision"]>;
};

let dom: ReturnType<typeof installDialogDom>;

function mount(queue: readonly ExecApprovalRequest[] = [execApproval()], options: Options = {}) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: createApprovalContext().context }],
  });
  const fixture = TestBed.createComponent(Page);
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  const onDecision = options.onDecision ?? vi.fn<ExecApprovalProps["onDecision"]>();
  const props: ExecApprovalProps = {
    busy: false,
    connected: true,
    canGrant: true,
    errors: new Map(),
    ...options,
    queue,
    onDecision,
  };
  fixture.componentInstance.props.set(props);
  TestBed.tick();
  const approval = host.querySelector<ExecApprovalElement>("openclaw-exec-approval")!;
  const modal = () => host.querySelector<HTMLElement>("openclaw-modal-dialog");
  return {
    fixture,
    host,
    approval,
    onDecision,
    modal,
    dialog: () => nativeDialog(modal()!),
    query: <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector)!,
    buttons: () => [...host.querySelectorAll<HTMLButtonElement>(".exec-approval-actions button")],
    activeId: () => host.querySelector<HTMLElement>(".exec-approval-card")?.dataset["approvalId"],
    show(origin?: Parameters<ExecApprovalElement["show"]>[0]): void {
      approval.show(origin);
      TestBed.tick();
    },
    update(patch: Partial<ExecApprovalProps>): void {
      fixture.componentInstance.props.update((current) => ({ ...props, ...current, ...patch }));
      TestBed.tick();
    },
    cancel(): Event {
      const event = new Event("cancel", { cancelable: true });
      nativeDialog(modal()!).dispatchEvent(event);
      TestBed.tick();
      return event;
    },
  };
}

function open(queue?: readonly ExecApprovalRequest[], options?: Options) {
  const view = mount(queue, options);
  view.show();
  return view;
}

const chord = (key: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, metaKey: true, bubbles: true, cancelable: true, ...init });

beforeEach(async () => {
  dom = installDialogDom();
  await i18n.setLocale("en");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  dom.restore();
});

describe("ExecApproval", () => {
  it("is the element that the shell expects", () => {
    expect(() => requireElementTag("approvalOverlay", mount().approval)).not.toThrow();
  });

  it("gives the focus to the dialog, so that Enter decides nothing", () => {
    const view = open();
    expect(document.activeElement).toBe(view.dialog());
    expect(view.host.querySelector("[autofocus], [data-modal-primary-focus]")).toBeNull();
    for (const target of [view.dialog(), view.query(".exec-approval-heading")]) {
      target.dispatchEvent(chord("Enter", { metaKey: false }));
    }
    expect(view.onDecision).not.toHaveBeenCalled();
  });

  it("uses one pending presentation for keyboard and button decisions", async () => {
    const pending = Promise.withResolvers<void>();
    const onDecision = vi.fn<ExecApprovalProps["onDecision"]>(() => pending.promise);
    const view = open(undefined, { onDecision });
    view.dialog().dispatchEvent(chord("Enter"));
    view.update({ busy: true });
    expect(onDecision).toHaveBeenCalledOnce();
    expect(view.buttons()[0]?.disabled).toBe(true);
    expect(view.buttons().at(-1)?.getAttribute("aria-busy")).toBe("true");
    view.dialog().dispatchEvent(chord("Enter"));
    expect(onDecision).toHaveBeenCalledOnce();
    pending.resolve();
    view.update({ busy: false });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(view.buttons()[0]?.disabled).toBe(false);
      expect(view.buttons().at(-1)?.getAttribute("aria-busy")).toBeNull();
    });
  });

  it("does not show exec unavailable copy for restricted plugin approvals", () => {
    const view = open([
      execApproval({
        id: "plugin-approval-1",
        kind: "plugin",
        request: { command: "Plugin approval", allowedDecisions: ["allow-once", "deny"] },
        pluginTitle: "Plugin approval",
      }),
    ]);
    expect(view.buttons().map((button) => button.textContent?.trim())).toEqual([
      "Deny",
      "Allow once",
    ]);
    expect(view.query(".exec-approval-warning")).toBeNull();
  });

  it("keeps the visible and accessible expiry countdowns synchronized", () => {
    const intervals = vi.spyOn(globalThis, "setInterval");
    let nowMs = 0;
    vi.spyOn(Date, "now").mockImplementation(() => nowMs);
    const view = open([execApproval({ expiresAtMs: 90_500 })]);
    const countdown = view.query(".exec-approval-countdown");
    const card = view.query(".exec-approval-card");
    expect(countdown.textContent?.trim()).toBe("1:31");
    expect(view.dialog().getAttribute("aria-description")).toBe("expires in 1:31");

    nowMs = 1_000;
    const tick = intervals.mock.calls.find(([, delay]) => delay === 1_000)![0];
    (tick as () => void)();
    TestBed.tick();
    expect(countdown.textContent?.trim()).toBe("1:30");
    expect(view.dialog().getAttribute("aria-description")).toBe("expires in 1:30");
    expect(view.query(".exec-approval-card")).toBe(card);
  });

  it("releases the clock while a retained modal shows an expired approval", () => {
    const intervals = vi.spyOn(globalThis, "setInterval");
    const cleared = vi.spyOn(globalThis, "clearInterval");
    let nowMs = 0;
    vi.spyOn(Date, "now").mockImplementation(() => nowMs);
    const request = execApproval({ expiresAtMs: -1 });
    const view = open([request]);
    const card = view.query(".exec-approval-card");
    const clocks = () =>
      intervals.mock.calls.flatMap(([tick, delay], index) =>
        delay === 1_000
          ? [{ tick: tick as () => void, handle: intervals.mock.results[index]?.value }]
          : [],
      );
    expect(view.dialog().getAttribute("aria-description")).toBe("expired");
    expect(clocks()).toHaveLength(0);

    view.update({ queue: [{ ...request, expiresAtMs: 2_000 }] });
    expect(view.query(".exec-approval-card")).toBe(card);
    expect(view.dialog().getAttribute("aria-description")).toBe("expires in 0:02");
    expect(clocks()).toHaveLength(1);
    nowMs = 2_000;
    clocks()[0]!.tick();
    TestBed.tick();
    expect(view.query(".exec-approval-card")).toBe(card);
    expect(view.dialog().getAttribute("aria-description")).toBe("expired");
    expect(cleared).toHaveBeenCalledWith(clocks()[0]!.handle);
  });

  it("selects another queued request without changing queue order", () => {
    const queue = [
      execApproval({ id: "approval-oldest", createdAtMs: 1 }),
      execApproval({
        id: "approval-newer",
        createdAtMs: 2,
        request: { command: "pnpm test", agentId: "worker" },
      }),
    ];
    const view = open(queue);
    expect(view.activeId()).toBe("approval-oldest");
    view.query(".exec-approval-list__item").focus();
    view.query(".exec-approval-list__item").click();
    TestBed.tick();
    expect(view.activeId()).toBe("approval-newer");
    expect(document.activeElement).toBe(view.query(".exec-approval-heading"));
    expect(queue.map((entry) => entry.id)).toEqual(["approval-oldest", "approval-newer"]);
    view.query('.exec-approval-actions button[aria-label="Allow once"]').click();
    expect(view.onDecision).toHaveBeenCalledWith("approval-newer", "allow-once");
  });

  it("keeps focus on a queued request while the dialog receives updates", () => {
    const active = execApproval({ id: "approval-active" });
    const queued = execApproval({
      id: "approval-queued",
      request: { command: "pnpm test", agentId: "worker" },
    });
    const view = open([active, queued]);
    const row = view.query(".exec-approval-list__item");
    row.focus();
    const refreshed = { ...queued, request: { ...queued.request, command: "pnpm test ui" } };
    view.update({ queue: [execApproval({ id: "approval-added" }), active, refreshed] });
    expect(view.host.querySelectorAll(".exec-approval-list__item")).toHaveLength(2);
    expect(row.textContent).toContain("pnpm test ui");
    expect(document.activeElement).toBe(row);
  });

  it("keeps complete queued commands and agent names available when the row is compact", () => {
    const command = `${"a".repeat(60)}🙂 --with-extra-arguments\n  --output /workspace/report.txt`;
    const agentId = "release-review-worker";
    const view = open([
      execApproval({ id: "approval-active", createdAtMs: 1 }),
      execApproval({ id: "approval-queued", createdAtMs: 2, request: { command, agentId } }),
    ]);
    expect(view.query(".exec-approval-list__command").textContent).toBe(command);
    const row = view.query(".exec-approval-list__item");
    expect(row.getAttribute("aria-label")).toContain(command);
    expect(row.getAttribute("aria-label")).toContain(agentId);
    row.click();
    TestBed.tick();
    expect(view.query(".exec-approval-command").textContent).toBe(command);
  });

  it.each([
    [
      "approval chords",
      [
        ["Enter", {}, "allow-once"],
        ["Enter", { shiftKey: true }, "allow-always"],
        ["в", { code: "KeyD", metaKey: false, ctrlKey: true }, "deny"],
      ],
    ],
    [
      "bare keys and alt chords",
      [
        ["a", { metaKey: false }, null],
        ["Enter", { metaKey: false }, null],
        ["d", { metaKey: false }, null],
        ["Enter", { altKey: true }, null],
      ],
    ],
    [
      "auto-repeat",
      [
        ["Enter", { repeat: true }, null],
        ["Enter", { shiftKey: true, repeat: true }, null],
      ],
    ],
  ] as const)("handles %s without unintended decisions", async (_name, events) => {
    const view = open();
    for (const [key, init, decision] of events) {
      view.onDecision.mockClear();
      view.modal()!.dispatchEvent(chord(key, init));
      expect(view.onDecision.mock.calls).toEqual(decision ? [["approval-1", decision]] : []);
      // One decision after the other: the first has to end.
      await vi.waitFor(() => {
        TestBed.tick();
        expect(view.buttons()[0]?.disabled).toBe(false);
      });
    }
  });

  it.each([true, false])(
    "disables decisions with approval access unavailable, connected=%s",
    (connected) => {
      const view = open(undefined, { canGrant: false, connected });
      expect(view.buttons().every((button) => button.disabled)).toBe(true);
      view.buttons()[0]?.click();
      view.modal()!.dispatchEvent(chord("Enter"));
      view.modal()!.dispatchEvent(chord("d"));
      expect(view.onDecision).not.toHaveBeenCalled();
    },
  );

  it("allows the creator's exact request by keyboard without broad approvals", () => {
    const view = open([execApproval({ canDecide: true })], { canGrant: false });
    view.modal()!.dispatchEvent(chord("Enter"));
    expect(view.onDecision).toHaveBeenCalledWith("approval-1", "allow-once");
  });

  it("keeps the displayed approval pinned when an older request arrives", () => {
    const newer = execApproval({ id: "approval-newer", createdAtMs: 2_000 });
    const older = execApproval({ id: "approval-older", createdAtMs: 1_000 });
    const view = open([newer]);
    view.update({ queue: [older, newer] });
    expect(view.activeId()).toBe("approval-newer");
    view.update({ queue: [older] });
    expect(view.activeId()).toBe("approval-older");
  });

  it("guards shortcuts while busy, disallowed, or focused in text input", () => {
    const restricted = execApproval({
      request: { command: "echo hello", allowedDecisions: ["allow-once", "deny"] },
    });
    const view = open([restricted], { busy: true });
    view.modal()!.dispatchEvent(chord("Enter"));
    view.update({ busy: false });
    view.modal()!.dispatchEvent(chord("Enter", { shiftKey: true }));
    const input = document.createElement("input");
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    const editorChild = editor.appendChild(document.createElement("span"));
    view.modal()!.append(input, editor);
    input.dispatchEvent(chord("d", { composed: true }));
    editorChild.dispatchEvent(chord("Enter", { composed: true }));
    expect(view.onDecision).not.toHaveBeenCalled();
  });

  it("blocks dismissal while a decision is in flight", () => {
    const view = open(undefined, { busy: true });
    view.cancel();
    expect(view.approval.dialogOpen).toBe(true);
    expect(view.modal()).not.toBeNull();
    expect(view.onDecision).not.toHaveBeenCalled();
    view.update({ busy: false });
    view.cancel();
    expect(view.approval.dialogOpen).toBe(false);
  });

  it("records dialogOpen only while the dialog is explicitly open", () => {
    const view = mount();
    const opener = view.host.appendChild(document.createElement("button"));
    opener.focus();
    expect(view.approval.dialogOpen).toBe(false);
    expect(view.modal()).toBeNull();

    view.show();
    expect(view.approval.dialogOpen).toBe(true);
    expect(view.dialog().open).toBe(true);
    expect(view.dialog().contains(document.activeElement)).toBe(true);
    view.cancel();
    expect(view.approval.dialogOpen).toBe(false);
    expect(view.modal()).toBeNull();
    expect(document.activeElement).toBe(opener);

    view.show();
    expect(view.dialog().open).toBe(true);
    expect(view.approval.dialogOpen).toBe(true);
    expect(view.onDecision).not.toHaveBeenCalled();
  });

  it("closes and resets after the approval queue drains", () => {
    const view = open();
    expect(view.modal()).not.toBeNull();
    view.update({ queue: [] });
    expect(view.modal()).toBeNull();
    view.update({ queue: [execApproval()] });
    expect(view.modal()).toBeNull();
    expect(view.approval.dialogOpen).toBe(false);
  });

  it("returns focus to the supplied opener when focus moved before the dialog mounted", () => {
    const view = mount();
    const opener = view.host.appendChild(document.createElement("button"));
    view.host.appendChild(document.createElement("input")).focus();
    view.show({ opener, pane: null });
    view.cancel();
    expect(document.activeElement).toBe(opener);
  });

  it("returns focus to the message field when the opener is gone", () => {
    const view = mount();
    const pane = document.createElement("div");
    const opener = pane.appendChild(document.createElement("button"));
    const composerElement = pane.appendChild(document.createElement("textarea"));
    Object.assign(pane, { composerElement });
    view.host.append(pane);
    view.show({ opener, pane });
    opener.remove();
    // The last request was decided, so nobody closes the dialog.
    view.update({ queue: [] });
    expect(document.activeElement).toBe(composerElement);
  });

  it("looks up the name of a session that is not in the list", async () => {
    const row = { key: "agent:main:worker", label: "Nightly build" };
    const describeSourceSession = vi.fn<NonNullable<ExecApprovalProps["describeSourceSession"]>>(
      async () => row as never,
    );
    const queue = [
      execApproval({ request: { command: "pwd", agentId: "main", sessionKey: row.key } }),
    ];
    const view = mount(queue, { describeSourceSession });
    expect(describeSourceSession).not.toHaveBeenCalled();
    view.show();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(view.query(".exec-approval-title").textContent).toContain("Nightly build");
    });
    view.update({ busy: true });
    expect(describeSourceSession).toHaveBeenCalledExactlyOnceWith(row.key);
  });
});
