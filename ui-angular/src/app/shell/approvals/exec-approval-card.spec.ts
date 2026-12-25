import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  resolveApprovalRequest,
  type ExecApprovalDecision,
  type ExecApprovalRequest,
} from "@ui/app/exec-approval.ts";
import { i18n } from "@ui/i18n/index.ts";
import { projectSessionApprovalReplay } from "@ui/pages/chat/session-approval-projection.ts";
import type { Mock } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { installDialogDom } from "../../shared/dialogs/testing/dialog-dom";
import { ExecApprovalCard, type ExecApprovalCardProps } from "./exec-approval-card";
import { SidebarApprovalRow } from "./sidebar-approval-row";
import {
  createApprovalContext,
  execApproval,
  pluginApproval,
  receivedApproval,
} from "./testing/approval-fixture";

type Surface = "inline" | "modal" | "mobile" | "sidebar";
type State = Pick<ExecApprovalCardProps, "busy" | "connected" | "canGrant" | "error"> & {
  approval: ExecApprovalRequest;
  surface: Surface;
  sessionHref?: string;
};

@Component({
  imports: [ExecApprovalCard, SidebarApprovalRow],
  template: `
    @let state = view();
    @if (state.surface === "sidebar") {
      <openclaw-sidebar-approval-row
        [approval]="state.approval"
        [busy]="state.busy"
        [connected]="state.connected"
        [canGrant]="state.canGrant"
        [error]="state.error"
        [openSessionHref]="state.sessionHref"
        (openSession)="openSession($event)"
        (decision)="onDecision($event.approvalId, $event.decision)"
      />
    } @else {
      <openclaw-exec-approval-card [props]="card()" />
    }
  `,
})
class Page {
  readonly view = signal<State>({
    approval: pluginApproval(),
    busy: false,
    connected: true,
    canGrant: true,
    error: null,
    surface: "inline",
  });
  onDecision: ExecApprovalCardProps["onDecision"] = () => undefined;
  openSession: (event: MouseEvent) => void = () => undefined;

  protected card(): ExecApprovalCardProps {
    const { surface, ...state } = this.view();
    return {
      ...state,
      variant: surface === "modal" ? "modal" : "inline",
      presentation: surface === "mobile" ? "mobile" : undefined,
      onDecision: this.onDecision,
    };
  }
}

let dom: ReturnType<typeof installDialogDom>;

function mount(
  approval: ExecApprovalRequest,
  surface: Surface = "inline",
  options: Partial<State> & {
    onDecision?: ExecApprovalCardProps["onDecision"];
    openSession?: (event: MouseEvent) => void;
    context?: ReturnType<typeof createApprovalContext>["context"];
  } = {},
) {
  const { onDecision = vi.fn(), openSession, context, ...state } = options;
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context ?? createApprovalContext().context },
    ],
  });
  const fixture = TestBed.createComponent(Page);
  const page = fixture.componentInstance;
  page.onDecision = onDecision;
  page.openSession = openSession ?? (() => undefined);
  const update = (patch: Partial<State>) => {
    page.view.update((view) => ({ ...view, ...patch }));
    TestBed.tick();
  };
  const host: HTMLElement = fixture.nativeElement;
  document.body.replaceChildren(host);
  update({ approval, surface, ...state });
  return {
    fixture,
    host,
    update,
    onDecision,
    text: (selector: string) => host.querySelector(selector)?.textContent,
    find: <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector)!,
    all: (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)],
    /** The decisions, without the buttons that only show more. */
    decisions: () => [
      ...host.querySelectorAll<HTMLButtonElement>(
        ".exec-approval-actions button, .sidebar-approval-row__actions button",
      ),
    ],
    button(label: string) {
      const found = [...host.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
        candidate.textContent?.includes(label),
      );
      if (!found) {
        throw new Error(`There is no button "${label}".`);
      }
      return found;
    },
  };
}

const labels = (buttons: readonly HTMLElement[]) =>
  buttons
    .map((button) => button.querySelector("span span")?.textContent ?? button.textContent)
    .map((label) => label.trim());

beforeEach(async () => {
  dom = installDialogDom();
  await i18n.setLocale("en");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  dom.restore();
});

describe("ExecApprovalCard", () => {
  it.each(["inline", "modal", "mobile"] as const)(
    "keeps override names inside request details on the %s surface",
    (surface) => {
      const view = mount(
        receivedApproval("exec", {
          command: "git ls-remote origin",
          envKeys: ["GIT_SSH_COMMAND", "NODE_OPTIONS"],
        }),
        surface,
      );
      if (surface !== "mobile") {
        expect(view.host.textContent).not.toContain("GIT_SSH_COMMAND");
        view.find(".exec-approval-info").click();
        TestBed.tick();
      }
      const details = surface === "mobile" ? "details .exec-approval-meta" : ".oc-popover";
      expect(view.text(details)).toContain("GIT_SSH_COMMAND, NODE_OPTIONS");
      expect(view.host.textContent?.match(/GIT_SSH_COMMAND/g)).toHaveLength(1);
    },
  );

  it("omits the info button when there are no details", () => {
    const view = mount(execApproval({ request: { command: "pwd", envKeys: [] } }));
    expect(view.find(".exec-approval-info")).toBeNull();
  });

  it.each(["inline", "modal", "sidebar"] as const)(
    "routes the %s system-agent grant to complete review and keeps denial local",
    (surface) => {
      const approval = pluginApproval({
        id: "system-agent:complete",
        kind: "system-agent",
        urlPath: "/control/approve/system-agent%3Acomplete",
        proposalHash: "a".repeat(64),
        request: { command: "Change config", allowedDecisions: ["allow-once", "deny"] },
      });
      const view = mount(approval, surface);
      const review = view.find<HTMLAnchorElement>(
        'a[href="/control/approve/system-agent%3Acomplete"]',
      );
      expect(review.textContent).toContain("Review change");
      expect(view.decisions().some((button) => button.textContent?.includes("Allow"))).toBe(false);
      view.button("Deny").click();
      expect(view.onDecision).toHaveBeenCalledExactlyOnceWith(approval.id, "deny");
    },
  );

  it.each(["inline", "sidebar"] as const)(
    "does not follow the review link of the %s surface while it is blocked",
    (surface) => {
      const approval = pluginApproval({
        kind: "system-agent",
        request: { command: "Change config", allowedDecisions: ["allow-once", "deny"] },
      });
      const view = mount(approval, surface, { connected: false });
      const review = view.find<HTMLAnchorElement>('a[data-kind="primary"]');
      const click = new MouseEvent("click", { bubbles: true, cancelable: true });
      review.dispatchEvent(click);
      expect(review.getAttribute("aria-disabled")).toBe("true");
      expect(click.defaultPrevented).toBe(true);
    },
  );

  it.each(["inline", "modal", "sidebar"] as const)(
    "uses exact eligibility, not turn attribution, for the %s creator controls",
    (surface) => {
      const approval = execApproval({
        canDecide: true,
        request: {
          command: "pwd",
          turnActor: { id: "participant", label: "Pat <script>" },
          allowedDecisions: ["allow-once", "deny"],
        },
      });
      const view = mount(approval, surface, { canGrant: false });
      expect(view.host.textContent).toContain("For Pat <script>’s turn");
      expect(view.find("script")).toBeNull();
      expect(view.decisions()).toHaveLength(2);
      expect(view.button("Allow").disabled).toBe(false);
      view.button("Allow").click();
      expect(view.onDecision).toHaveBeenCalledWith(approval.id, "allow-once");

      const denied = mount({ ...approval, canDecide: undefined }, surface, { canGrant: false });
      expect(denied.decisions().every((button) => button.disabled)).toBe(true);
      denied.decisions().forEach((button) => button.click());
      expect(denied.onDecision).not.toHaveBeenCalled();
    },
  );

  it.each(["Win32", "Linux x86_64", "MacIntel"])(
    "uses compact non-Mac approval hints on %s",
    (platform) => {
      vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
      const view = mount(pluginApproval(), "modal");
      const shortcuts =
        platform === "MacIntel"
          ? ["Ctrl/Cmd+Enter", "Ctrl/Cmd+Shift+Enter", "Ctrl/Cmd+D"]
          : ["CtrlEnter", "Ctrl⇧Enter", "CtrlD"];
      for (const shortcut of shortcuts) {
        expect(view.find(`button[title$="(${shortcut})"]`)).not.toBeNull();
      }
    },
  );

  it("shows one decision at a time as on its way", async () => {
    const pending = Promise.withResolvers<void>();
    const onDecision = vi.fn(() => pending.promise);
    const view = mount(execApproval(), "inline", { onDecision });
    const allow = view.button("Allow once");
    allow.focus();
    allow.click();
    // The gateway owner says that it is busy as soon as it has the decision.
    view.update({ busy: true });
    expect(allow.getAttribute("aria-busy")).toBe("true");
    // Not disabled, which would lose the focus. It refuses clicks.
    expect(document.activeElement).toBe(allow);
    expect(view.button("Deny").disabled).toBe(true);
    allow.click();
    view.button("Deny").click();
    expect(onDecision).toHaveBeenCalledExactlyOnceWith("approval-1", "allow-once");
    view.update({ busy: false });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(allow.getAttribute("aria-busy")).toBeNull();
    });
    expect(view.button("Deny").disabled).toBe(false);
    pending.resolve();
  });

  it("retires a held decision when the displayed approval changes", async () => {
    const pending = Promise.withResolvers<void>();
    const approval = pluginApproval();
    const view = mount(approval, "inline", { onDecision: () => pending.promise });
    view.button("Allow once").click();
    view.update({ busy: true });
    expect(view.button("Allow once").getAttribute("aria-busy")).toBe("true");
    view.update({ approval: { ...approval, id: "replacement" }, busy: false });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(view.find(".exec-approval-card").dataset["approvalId"]).toBe("replacement");
      expect(view.button("Allow once").getAttribute("aria-busy")).toBeNull();
      expect(view.button("Allow once").disabled).toBe(false);
    });
    pending.resolve();
  });

  it.each(["inline", "modal"] as const)(
    "moves the focus from a button to the %s heading when another request takes its place",
    (surface) => {
      const approval = execApproval();
      const view = mount(approval, surface);
      const allow = view.button("Allow once");
      allow.focus();
      view.update({
        approval: { ...approval, id: "approval-2", request: { command: "rm -rf build" } },
      });
      expect(allow.isConnected).toBe(false);
      expect(document.activeElement).toBe(view.find(".exec-approval-heading"));
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      expect(view.onDecision).not.toHaveBeenCalled();
    },
  );

  it("maps plugin error severity to the danger accent", () => {
    const view = mount(pluginApproval({ pluginSeverity: "error" }), "modal");
    expect(view.find(".exec-approval-card--severity-danger")).not.toBeNull();
  });

  it.each(["add", "update"] as const)(
    "presents a native %s watcher proposal without hiding execution details",
    (operation) => {
      const view = mount(
        receivedApproval("exec", {
          command: "tail -F app.log",
          agentId: "release",
          host: "sandbox",
          ask: "always",
          warningText: "Runs after this turn and restarts automatically until stopped.",
          streamProposal: { jobId: "watcher-1", name: "Watch application errors", operation },
        }),
        "modal",
      );
      expect(view.text(".exec-approval-title")).toContain("Watch application errors");
      expect(view.text(".exec-approval-command")).toBe("tail -F app.log");
      expect(view.host.textContent).toContain(
        "Runs after this turn and restarts automatically until stopped.",
      );
      expect(labels(view.decisions())).toEqual([
        "Cancel",
        operation === "add" ? "Start watching" : "Save watcher change",
      ]);
      expect(view.host.textContent).not.toContain("Approved by you");
    },
  );

  it.each(["live exec event", "session replay"])(
    "shows the full exec warning before decisions from %s",
    (transport) => {
      const warningText =
        'Create persistent stream "Log watcher"? It keeps running after this conversation ends. ' +
        "Approve once authorizes this saved watcher and its automatic restarts until disabled or deleted. " +
        'Each output starts the task "Summarize <script>logs</script>".';
      const command = "/usr/bin/python3 /workspace/watch-logs.py";
      const sessionKey = "agent:main:session-1";
      const allowedDecisions = ["allow-once", "deny"] as const;
      const approval =
        transport === "live exec event"
          ? receivedApproval("exec", { command, sessionKey, warningText, allowedDecisions })
          : projectSessionApprovalReplay(
              {
                sessionKey,
                updatedAtMs: 2,
                truncated: false,
                approvals: [
                  {
                    id: "cron-stream:warning",
                    createdAtMs: 1,
                    expiresAtMs: Date.now() + 60_000,
                    status: "pending",
                    urlPath: "/approve/cron-stream%3Awarning",
                    presentation: {
                      kind: "exec",
                      commandText: command,
                      warningText,
                      allowedDecisions: [...allowedDecisions],
                    },
                  },
                ],
              },
              sessionKey,
            )[0]!;
      for (const surface of ["inline", "sidebar"] as const) {
        const view = mount(approval, surface);
        const note = view
          .all('[role="note"]')
          .find((element) => element.textContent?.trim() === warningText)!;
        const actions = view.decisions();
        expect(note.closest("details")).toBeNull();
        expect(view.find("script")).toBeNull();
        expect(labels(actions).toSorted()).toEqual(["Allow once", "Deny"]);
        expect(
          note.compareDocumentPosition(actions[0]!) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      }
    },
  );

  it("preserves command text while highlighting ordered, non-overlapping valid spans", () => {
    const command = "echo hello | cat";
    const view = mount(
      execApproval({
        request: {
          command,
          commandSpans: [
            { startIndex: 13, endIndex: 16 },
            { startIndex: 0, endIndex: 2 },
            { startIndex: 0, endIndex: 4 },
            { startIndex: 3, endIndex: 7 },
            { startIndex: 5, endIndex: 10 },
            { startIndex: -1, endIndex: 1 },
            { startIndex: 11, endIndex: 11 },
            { startIndex: 12, endIndex: 99 },
          ],
        },
      }),
      "modal",
    );
    expect(view.text(".exec-approval-command")).toBe(command);
    expect(view.all("mark").map((mark) => mark.textContent)).toEqual(["echo", "hello", "cat"]);
  });

  it.each(["inline", "modal", "mobile"] as const)(
    "shows the command character by character on the %s surface",
    (surface) => {
      const command = "  printf '<b>%s</b>'  \\\n\t\"$HOME\"   # done  ";
      expect(
        mount(execApproval({ request: { command } }), surface).text(".exec-approval-command"),
      ).toBe(command);
    },
  );

  it.each(["modal", "sidebar"] as const)(
    "uses plugin decision action labels and resolves their original decisions in the %s surface",
    async (surface) => {
      const approval = receivedApproval("plugin", {
        title: "Allow parts.search?",
        allowedDecisions: ["allow-once", "allow-always", "deny"],
        actions: [
          { kind: "decision", decision: "allow-once", label: "Allow once", command: "" },
          {
            kind: "decision",
            decision: "allow-always",
            label: "Allow while this App is open",
            command: "",
          },
          { kind: "command", decision: "deny", label: "Run a command", command: "status" },
          { kind: "decision", decision: "deny", label: "Deny", command: "" },
        ],
      });
      const expected = [
        ["Allow once", "allow-once"],
        ["Allow while this App is open", "allow-always"],
        ["Deny", "deny"],
      ] as const;
      const order = surface === "modal" ? expected.toReversed() : expected;
      for (const [index, [, decision]] of order.entries()) {
        const client = { request: vi.fn(async () => ({})) };
        const onDecision = vi.fn((_id: string, chosen: ExecApprovalDecision) =>
          resolveApprovalRequest(client, approval, chosen),
        );
        const view = mount(approval, surface, { onDecision });
        expect(labels(view.decisions())).toEqual(order.map(([label]) => label));
        view.decisions()[index]!.click();
        await Promise.all(onDecision.mock.results.map((result) => result.value));
        expect(client.request.mock.calls).toEqual([
          ["approval.resolve", { id: approval.id, kind: "plugin", decision }],
        ]);
      }
    },
  );

  it("shows the full plugin request detail as plain text in the modal card", () => {
    const detail = `  Command: pnpm test\n${"review context\n".repeat(700)}<script>blocked()</script>`;
    const view = mount(
      receivedApproval("plugin", {
        title: "Review command",
        description: "Run the test suite",
        detail,
      }),
      "modal",
    );
    const previews = view.all("pre");
    expect(previews.map((preview) => preview.textContent)).toEqual(["Run the test suite", detail]);
    expect(previews[1]?.closest("details")).toBeNull();
    expect(view.find("script")).toBeNull();
  });

  it.each([
    ["a truncated participant request with full arguments", true, true],
    ["a complete participant request", false, true],
    ["a truncated request without full arguments", true, false],
  ] as const)(
    "shows %s verbatim with Allow once on the card and in the inbox",
    (_label, truncated, hasReviewEvidence) => {
      const detail = truncated
        ? `{\n  "content": "a  b${"x".repeat(40)}…[truncated]`
        : '{\n  "content": "a  b"\n}';
      for (const surface of ["inline", "sidebar"] as const) {
        const view = mount(
          pluginApproval({
            id: "plugin:long",
            pluginDetail: detail,
            pluginHasReviewEvidence: hasReviewEvidence,
          }),
          surface,
        );
        expect(view.text("[data-approval-arguments]")).toBe(detail);
        expect(view.find("[data-approval-arguments-show-all]") !== null).toBe(
          truncated && hasReviewEvidence,
        );
        expect(view.text("a[href*='plugin%3Along']")).toBe("Details");
        expect(view.button("Allow")).toBeTruthy();
        expect(view.button("Deny")).toBeTruthy();
      }
    },
  );

  describe("with truncated arguments", () => {
    const full = JSON.stringify(
      { path: "notes.txt", content: `a  b${"x".repeat(20_000)}\u2066c\u202Ed` },
      null,
      2,
    );
    const approval = () =>
      receivedApproval(
        "plugin",
        {
          title: "Allow Carol to use write?",
          detail: `${full.slice(0, 64)}…[truncated]`,
          hasReviewEvidence: true,
          severity: "warning",
          toolName: "write",
        },
        "plugin:participant-write",
      );
    const answer = (request: ExecApprovalRequest) => ({
      approval: {
        id: request.id,
        urlPath: `/approve/${encodeURIComponent(request.id)}`,
        status: "pending",
        createdAtMs: request.createdAtMs,
        expiresAtMs: request.expiresAtMs,
        presentation: {
          kind: "plugin",
          title: "Allow Carol to use write?",
          description: "Carol is a participant in this session.",
          severity: "warning",
          allowedDecisions: ["allow-once", "deny"],
        },
      },
      reviewEvidence: full,
    });

    it.each(["inline", "modal", "sidebar"] as const)(
      "expands them in place on the %s surface",
      async (surface) => {
        const requested = approval();
        const request = vi.fn(async () => answer(requested));
        const { context } = createApprovalContext({ request });
        const view = mount(requested, surface, { context });
        const showAll = view.find("[data-approval-arguments-show-all]");
        showAll.focus();
        showAll.click();
        await vi.waitFor(() => {
          TestBed.tick();
          expect(view.text("[data-approval-arguments]")).toBe(
            full.replace("\u2066c\u202Ed", "\\u{2066}c\\u{202E}d"),
          );
        });
        expect(request).toHaveBeenCalledExactlyOnceWith("approval.get", {
          id: requested.id,
          includeReviewEvidence: true,
        });
        expect(view.find("[data-approval-arguments-show-all]")).toBeNull();
        expect(document.activeElement).toBe(view.find("[data-approval-arguments]"));
        view.button("Allow once").click();
        expect(view.onDecision).toHaveBeenCalledExactlyOnceWith(requested.id, "allow-once");
      },
    );

    it.each([
      ["the request fails", () => Promise.reject(new Error("offline"))],
      [
        "the gateway answers for another request",
        async () => {
          const other = answer(approval());
          return { ...other, approval: { ...other.approval, id: "plugin:other" } };
        },
      ],
    ])("keeps the shortened ones and says so when %s", async (_label, request) => {
      const { context } = createApprovalContext({ request });
      const view = mount(approval(), "inline", { context });
      view.find("[data-approval-arguments-show-all]").click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(view.text('[role="alert"]')?.trim()).toBeTruthy();
      });
      expect(view.text("[data-approval-arguments]")).toContain("…[truncated]");
      expect(view.find("[data-approval-arguments-show-all]").getAttribute("aria-busy")).toBeNull();
    });
  });

  it("labels an approval projected from a child session", () => {
    const view = mount(pluginApproval({ sourceSessionKey: "agent:main:cloud-child" }));
    expect(view.host.textContent).toContain("Approval requested by session cloud-child");
  });

  it("retains command context without exposing the internal session key", () => {
    const view = mount(
      execApproval({
        request: {
          command: "pnpm test",
          host: "gateway",
          cwd: "/workspace",
          resolvedPath: "/usr/bin/pnpm",
          security: "allowlist",
          ask: "on-request",
          agentId: "main",
          sessionKey: "agent:main:session-1",
        },
      }),
    );
    view.find(".exec-approval-info").click();
    TestBed.tick();
    for (const text of [
      "This computer",
      "/workspace",
      "/usr/bin/pnpm",
      "allowlist",
      "on-request",
    ]) {
      expect(view.host.textContent).toContain(text);
    }
    expect(view.host.textContent).not.toContain("agent:main:session-1");
  });

  it("discloses mobile requests without deciding, retains updates and resets for the next request", () => {
    const command = "printf '%s\\n' 'a long command that must remain completely readable'";
    const approval = execApproval({
      request: {
        command,
        host: "gateway",
        cwd: "/workspace/project",
        scope: {
          kind: "standing-grant",
          automation: "Repository status",
          command,
          expiresInDays: 7,
        },
      },
    });
    const view = mount(approval, "mobile");
    const disclosure = view.find<HTMLDetailsElement>("details");
    expect(disclosure.open).toBe(false);
    expect(view.find('[role="timer"]').getAttribute("aria-label")).toContain("expires in");
    disclosure.querySelector("summary")!.click();
    expect(disclosure.open).toBe(true);
    expect(view.text(".exec-approval-command")).toBe(command);
    expect(view.text(".exec-approval-meta")).toContain("Directory");
    expect(view.text(".exec-approval-meta")).toContain("/workspace/project");
    expect(view.onDecision).not.toHaveBeenCalled();

    view.update({ approval: { ...approval }, busy: true });
    expect(view.find("details")).toBe(disclosure);
    expect(disclosure.open).toBe(true);
    expect(view.button("Allow once").disabled).toBe(true);
    view.button("Allow once").click();
    expect(view.onDecision).not.toHaveBeenCalled();

    view.update({ busy: false, error: "Approval failed: connection lost" });
    expect(view.text('[role="alert"]')?.trim()).toBeTruthy();
    expect(view.text(".exec-approval-mobile-metadata")).toContain(
      "Approval failed: connection lost",
    );
    view.button("Always allow (7 days)").click();
    expect(view.onDecision).toHaveBeenCalledExactlyOnceWith("approval-1", "allow-always");

    view.update({ approval: { ...approval, id: "approval-2" }, canGrant: false });
    expect(view.find<HTMLDetailsElement>("details").open).toBe(false);
    expect(view.decisions()).toHaveLength(0);
    expect(view.text('[role="status"]')).toContain("View only");
  });

  it("cancels an active pointer-triggered mobile disclosure animation on destroy", () => {
    const view = mount(
      execApproval({ request: { command: "echo review", host: "gateway", cwd: "/workspace" } }),
      "mobile",
    );
    const disclosure = view.find<HTMLDetailsElement>("details");
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel, onfinish: null }));
    Object.defineProperty(disclosure, "animate", { configurable: true, value: animate });
    disclosure
      .querySelector("summary")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    expect(disclosure.open).toBe(true);
    expect(animate).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
    view.fixture.destroy();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("labels a participant session grant as Allow for this session on live and replayed cards", () => {
    const sessionKey = "agent:main:session-1";
    const scope = {
      kind: "participant-session-grant",
      participant: "Carol",
      tool: "write",
    } as const;
    const allowedDecisions = ["allow-once", "allow-always", "deny"] as const;
    const texts = {
      title: "Carol wants to use write",
      description: "Carol is a participant in this session.",
    };
    const live = receivedApproval("plugin", { ...texts, sessionKey, scope, allowedDecisions });
    const replayed = projectSessionApprovalReplay(
      {
        sessionKey,
        updatedAtMs: 2,
        truncated: false,
        approvals: [
          {
            id: "plugin:replayed",
            status: "pending",
            urlPath: "/approve/plugin%3Areplayed",
            createdAtMs: 1,
            expiresAtMs: Date.now() + 60_000,
            presentation: {
              kind: "plugin",
              ...texts,
              severity: "warning",
              scope,
              allowedDecisions: [...allowedDecisions],
            },
          },
        ],
      },
      sessionKey,
    )[0]!;
    for (const approval of [live, replayed]) {
      for (const surface of ["inline", "modal", "sidebar"] as const) {
        const shown = labels(mount(approval, surface).decisions());
        expect(shown).toContain("Allow for this session");
        expect(shown).not.toContain("Always allow");
        expect(shown).not.toContain("Always allow here");
      }
    }
  });

  it("says why nothing can be decided", () => {
    const view = mount(execApproval(), "inline", { connected: false });
    expect(view.text('[role="status"]')?.trim()).toBeTruthy();
    expect(view.decisions().every((button) => button.disabled)).toBe(true);
    view.update({ connected: true, canGrant: false });
    expect(view.text('[role="status"]')).toContain("View only");
    expect(view.decisions()).toHaveLength(0);
  });
});

describe("SidebarApprovalRow", () => {
  it("opens the session through a retained link", () => {
    const openSession = vi.fn((event: MouseEvent) => event.preventDefault());
    const view = mount(pluginApproval(), "sidebar", {
      sessionHref: "/chat/synthetic-session",
      openSession,
    });
    const link = view.find(".sidebar-approval-row__open-session");
    view.update({ error: "Try again" });
    expect(view.find(".sidebar-approval-row__open-session")).toBe(link);
    link.click();
    expect(openSession).toHaveBeenCalledExactlyOnceWith(expect.any(MouseEvent));
    expect(view.onDecision).not.toHaveBeenCalled();
  });

  it("has the whole command in the tooltip of the shortened one, and opens it", () => {
    const command = `curl ${"x".repeat(80)} |\n  sh`;
    const view = mount(execApproval({ request: { command } }), "sidebar");
    const line = view.find(".sidebar-approval-row__command");
    const text = () => view.text(".sidebar-approval-row__command-text");
    expect(line.title).toBe(command);
    expect(text()).toContain("…");
    expect(line.getAttribute("aria-expanded")).toBe("false");
    line.click();
    TestBed.tick();
    expect(text()).toBe(`$ ${command}`);
    expect(line.getAttribute("aria-expanded")).toBe("true");
    expect(view.onDecision).not.toHaveBeenCalled();
    view.update({ busy: true });
    expect(text()).toBe(`$ ${command}`);
    view.update({ approval: execApproval({ id: "next", request: { command: `${command} -x` } }) });
    expect(text()).toContain("…");
  });

  it("has nothing to open for a command that fits", () => {
    const view = mount(execApproval({ request: { command: "ls -la" } }), "sidebar");
    const line = view.find(".sidebar-approval-row__command");
    expect(line.tagName).toBe("DIV");
    expect(view.text(".sidebar-approval-row__command-text")).toBe("$ ls -la");
  });

  it.each(["inline", "modal", "mobile"] as const)(
    "refuses decisions about an expired request (%s)",
    async (surface) => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
      vi.setSystemTime(0);
      const view = mount(execApproval({ expiresAtMs: 2_000 }), surface);
      const actions = view.decisions();
      expect(actions.length).toBeGreaterThan(1);
      expect(actions.every((button) => !button.disabled)).toBe(true);
      await vi.advanceTimersByTimeAsync(2_000);
      TestBed.tick();
      expect(actions.every((button) => button.disabled)).toBe(true);
      actions.forEach((button) => button.click());
      expect((view.onDecision as Mock).mock.calls).toEqual([]);
    },
  );

  it("expires a mounted approval and disables its decisions", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(0);
    const view = mount(pluginApproval({ expiresAtMs: 2_000 }), "sidebar");
    const timer = view.find('[role="timer"]');
    const actions = view.decisions();
    expect(actions).toHaveLength(3);
    expect(timer.getAttribute("aria-label")).toBe("expires in 0:02");
    expect(actions.every((button) => !button.disabled)).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(2_000);
    TestBed.tick();
    expect(timer).toMatchObject({ textContent: "0:00", title: "expired" });
    expect(timer.getAttribute("aria-label")).toBe("expired");
    expect(actions.every((button) => button.disabled)).toBe(true);
    actions.forEach((button) => button.click());
    expect((view.onDecision as Mock).mock.calls).toEqual([]);
    view.fixture.destroy();
    TestBed.tick();
    expect(vi.getTimerCount()).toBe(0);
  });
});
