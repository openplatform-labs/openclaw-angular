import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { expectDefined } from "@openclaw/normalization-core";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { SessionCreateOutcome } from "@ui/lib/sessions/create.ts";
import { writeSessionPlacementRecovery } from "@ui/lib/sessions/session-placement-recovery.ts";
import { toastOwnerFor } from "@ui/lib/toast.ts";
import { NewSessionDraftPersistence } from "@ui/pages/new-session/draft-persistence.ts";
import {
  createDraftFixture,
  resetSubmissionMocks,
} from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { PALETTE_PREFERENCE_KEY, PREFS_MIGRATION_KEY } from "@ui/pages/new-session/preferences.ts";
import { ToastHostElement } from "../../../core/toasts/toast-host.element";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountPaletteDraft, PaletteDraftHost } from "./testing/palette-draft-host";

/** From ui/src/pages/new-session/palette-session-draft.test.tsx. */
prepareJsdomForPopovers();
prepareJsdomForCarbon();

const BACKGROUND = { reconciliation: "background", signal: expect.any(AbortSignal) };
const hosts: PaletteDraftHost[] = [];

async function mount(...options: Parameters<typeof mountPaletteDraft>) {
  const fixture = await mountPaletteDraft(...options);
  hosts.push(fixture.host);
  return { ...fixture, create: vi.mocked(fixture.context.sessions.createResult) };
}

/** The notices, the newest last. */
function watchToasts() {
  const element = new ToastHostElement();
  document.body.append(element);
  const show = vi.spyOn(toastOwnerFor(element), "show").mockReturnValue();
  onTestFinished(() => element.remove());
  return show;
}

function reopen(host: PaletteDraftHost) {
  host.draft.close();
  host.draft.open();
}

async function submit(host: PaletteDraftHost, message: string) {
  host.draft.setMessage(message);
  await vi.waitFor(() => expect(host.draft.canSubmit).toBe(true));
  await host.draft.submit();
}

async function preservePrompt(host: PaletteDraftHost) {
  host.draft.setMessage("Keep this exact prompt");
  await host.updateComplete;
  const prompt = host.get<HTMLTextAreaElement>("textarea");
  prompt.focus();
  prompt.setSelectionRange(5, 9);
  return () => {
    expect(host.draft.message).toBe("Keep this exact prompt");
    expect(host.find("textarea")).toBe(prompt);
    expect([prompt.selectionStart, prompt.selectionEnd]).toEqual([5, 9]);
  };
}

afterEach(() => {
  hosts.splice(0).forEach((host) => host.remove());
  resetSubmissionMocks();
});

describe("PaletteSessionDraft", () => {
  it("carries one cold Send through required profile publication", async () => {
    const policy = createDeferred<unknown>();
    const submitted = createDeferred();
    const profile = { id: "dedicated", providerId: "device", executionModes: ["worker-turn"] };
    const { host, context, create } = await mount({
      methods: ["agents.list", "environments.list", "sessions.create", "sessions.send"],
      placementPolicy: () => policy.promise,
    });
    create.mockResolvedValue({
      key: "agent:main:dashboard:cold-required",
      initialRun: { status: "idle" },
    });
    vi.mocked(context.placementStartup.start).mockImplementation(() => submitted.resolve());
    vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader) {
      Object.defineProperty(this, "result", { value: "data:text/plain;base64,Y29sZA==" });
      this.dispatchEvent(new ProgressEvent("load"));
    });
    host.draft.setMessage("Carry my cold Send into the required worker");
    host.draft.adoptAttachmentFiles([
      new File(["cold attachment"], "cold.txt", { type: "text/plain" }),
    ]);
    await vi.waitFor(() =>
      expect(host.find('.chat-attachment-thumb[aria-busy="false"]')?.textContent).toContain(
        "cold.txt",
      ),
    );
    host.draft.submitCold();
    await host.updateComplete;
    expect(host.draft.messageLocked).toBe(true);
    expect(create).not.toHaveBeenCalled();
    policy.resolve({ sessionPlacement: { requiredProfile: profile } });
    await context.agents.refreshList();
    await vi.waitFor(() => expect(host.paletteOpen).toBe(false));
    expect(host.draft).toMatchObject({ submitting: false, messageLocked: false, error: null });
    await submitted.promise;
    expect(create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ message: "", worktree: true, worktreeSource: "empty" }),
      BACKGROUND,
    );
    expect(context.placementStartup.start).toHaveBeenCalledWith(
      expect.objectContaining({
        recovery: expect.objectContaining({
          message: "Carry my cold Send into the required worker",
          target: { kind: "profile", profileId: profile.id, required: true },
          attachments: [expect.objectContaining({ fileName: "cold.txt", mimeType: "text/plain" })],
        }),
      }),
    );
  });

  it("does not auto-submit after a synchronous attachment read failure", async () => {
    const { host, create } = await mount();
    vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(() => {
      throw new Error("Read failed");
    });
    host.draft.setMessage("Keep this prompt after the attachment fails.");
    host.draft.adoptAttachmentFiles(
      [new File(["payload"], "unreadable.txt", { type: "text/plain" })],
      true,
    );
    await vi.waitFor(() => expect(host.draft.messageLocked).toBe(false));
    expect(create).not.toHaveBeenCalled();
    expect(host.draft.message).toBe("Keep this prompt after the attachment fails.");
    await host.updateComplete;
    expect(host.find(".chat-attachment-thumb")).toBeNull();
    await vi.waitFor(() => expect(host.draft.canSubmit).toBe(true));
    await host.draft.submit();
    expect(create).toHaveBeenCalledOnce();
  });

  it("omits the worktree setting for a non-Git workspace", async () => {
    const { host } = await mount();
    await host.openProjects();
    await vi.waitFor(() => expect(host.part("choices")).not.toBeNull());
    expect(host.find('[role="switch"][aria-label="New worktree"]')).toBeNull();
  });

  it("loads identities for both visible agent choices and only the selection after closing", async () => {
    const { host, context } = await mount({
      agents: [
        { id: "main", workspace: "/workspace" },
        { id: "other", workspace: "/other" },
      ],
    });
    const ensure = vi.mocked(context.agentIdentity.ensure);
    const requestedIds = () =>
      [...new Set(ensure.mock.calls.flatMap(([ids]) => ids))].toSorted((a, b) =>
        (a ?? "").localeCompare(b ?? ""),
      );
    await vi.waitFor(() => expect(ensure).toHaveBeenLastCalledWith(["main"]));

    await host.openSettings();
    const trigger = host.get(".picker-select__trigger");
    const menu = host.get(".agent-select__menu");
    ensure.mockClear();
    trigger.click();
    await vi.waitFor(() => {
      expect(menu.matches(":popover-open")).toBe(true);
      expect(requestedIds()).toEqual(["main", "other"]);
    });

    await host.settle();
    ensure.mockClear();
    trigger.click();
    await vi.waitFor(() => {
      expect(menu.matches(":popover-open")).toBe(false);
      expect(requestedIds()).toEqual(["main"]);
    });
  });

  it("selects a hosted workspace in palette settings without cloning or dispatching a project", async () => {
    const model = {
      id: "gpt-5.6-luna",
      name: "Luna",
      provider: "openai",
      available: true,
      agentRuntime: { id: "openclaw", source: "model" },
      runtimeChoices: [
        {
          agentRuntime: {
            id: "agentsapi",
            source: "model",
            workspaceEnvironment: { kind: "provider-hosted", label: "OpenAI (Agents API)" },
          },
          available: true,
        },
      ],
    };
    const { host, create, request } = await mount({
      modelCatalog: async () => ({ models: [model] }),
      methods: ["agents.list", "environments.list", "sessions.create", "projects.list"],
      request: async (method) =>
        method === "projects.list"
          ? {
              projects: [
                {
                  id: "registered",
                  displayName: "Local project",
                  repoRoot: "/local/project",
                  source: "registered",
                },
              ],
            }
          : {},
    });
    const select = async (machine: string, project = "") => {
      const panel = await host.openProjects();
      const row = await vi.waitFor(() =>
        host.get<HTMLButtonElement>(`[data-machine="${machine}"][data-project="${project}"]`),
      );
      row.click();
      await vi.waitFor(() => expect(panel.matches(":popover-open")).toBe(false));
      await host.settle();
      expect(document.activeElement).toBe(host.part("workspace"));
    };
    const pressed = () =>
      [...host.element.querySelectorAll<HTMLElement>('[aria-pressed="true"]')].map((row) => [
        row.dataset["machine"],
        row.dataset["project"],
      ]);

    await select("local", "registered");
    await host.openProjects();
    expect(pressed()).toEqual([["local", "registered"]]);
    await select("runtime:agentsapi");
    expect(host.part("workspace")?.textContent).toContain("Hosted workspace");
    expect(host.part("workspace")?.getAttribute("aria-label")).toContain("OpenAI (Agents API)");
    expect(host.part("worktree")).toBeNull();
    await host.openProjects();
    expect(pressed()).toEqual([["runtime:agentsapi", ""]]);
    await select("local", "registered");
    expect(host.part("workspace")?.textContent).toContain("Local project");
    expect(host.part("workspace")?.textContent).not.toContain("Agents API");
    await select("runtime:agentsapi");
    create.mockResolvedValue({
      key: "agent:main:hosted-palette",
      initialRun: { status: "idle" },
    });
    await submit(host, "Analyze my attachment");
    const payload = create.mock.calls[0]?.[0];
    expect(payload).toMatchObject({
      model: "openai/gpt-5.6-luna",
      agentRuntime: "agentsapi",
      message: "Analyze my attachment",
    });
    for (const key of [
      "projectId",
      "projectGitUrl",
      "repository",
      "cwd",
      "worktree",
      "catalogId",
    ]) {
      expect(payload).not.toHaveProperty(key);
    }
    expect(
      request.mock.calls.some(
        ([method]) => method === "sessions.dispatch" || method === "projects.add",
      ),
    ).toBe(false);
  });

  it("frees the launcher for another start while one is pending and retries a failed start", async () => {
    const showToast = watchToasts();
    const { host, create } = await mount();
    const first = createDeferred<SessionCreateOutcome>();
    const second = createDeferred<SessionCreateOutcome>();
    create.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    host.draft.setMessage("Start this while I keep working");
    await vi.waitFor(() => expect(host.draft.canSubmit).toBe(true));
    const firstSubmission = host.draft.submit();
    await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(host.paletteOpen).toBe(false);
    expect(host.draft).toMatchObject({ message: "", submitting: false, messageLocked: false });

    host.paletteOpen = true;
    host.draft.open();
    host.draft.setMessage("A second task in parallel");
    await vi.waitFor(() => expect(host.draft.canSubmit).toBe(true));
    const secondSubmission = host.draft.submit();
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create.mock.calls.map(([params]) => params?.message)).toEqual([
      "Start this while I keep working",
      "A second task in parallel",
    ]);

    first.reject(new Error("Gateway refused the session"));
    await firstSubmission;
    const notice = showToast.mock.calls.at(-1)?.[0];
    expect(notice).toMatchObject({
      message: "Couldn’t start the session. Try again. Gateway refused the session",
      actionLabel: "Try again",
    });
    create.mockResolvedValueOnce({
      key: "agent:main:dashboard:retried",
      initialRun: { status: "started", runId: "retried-run" },
    });
    notice?.onAction?.();
    notice?.onAction?.();
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(3));
    expect(create.mock.calls[2]?.[0]?.message).toBe("Start this while I keep working");
    await vi.waitFor(() =>
      expect(showToast).toHaveBeenLastCalledWith(
        expect.objectContaining({ actionLabel: "Open session" }),
      ),
    );
    second.resolve({ key: "agent:main:dashboard:second", initialRun: { status: "idle" } });
    await secondSubmission;
    expect(create).toHaveBeenCalledTimes(3);
    expect(host.draft.message).toBe("");
  });

  it.each([
    { status: "started", message: "Session started" },
    { status: "idle", message: "Session created" },
  ] as const)("confirms $status session creation", async ({ status, message }) => {
    const showToast = watchToasts();
    const { host, create } = await mount();
    create.mockResolvedValue({
      key: "agent:main:dashboard:created",
      initialRun: { status },
    });
    await submit(host, "Start a new session");
    expect(showToast).toHaveBeenCalledExactlyOnceWith({
      message,
      dedupeKey: "session-create:main:agent:main:dashboard:created",
      severity: "success",
      actionLabel: "Open session",
      onAction: expect.any(Function),
    });
  });

  it.each(["unchanged", "connection", "account"] as const)(
    "settles one released creation when its owner is %s",
    async (change) => {
      const showToast = watchToasts();
      const { host, context, create, publish } = await mount();
      const accepted = createDeferred<SessionCreateOutcome>();
      create.mockReturnValueOnce(accepted.promise);
      host.draft.setMessage("Hold my creation");
      await vi.waitFor(() => expect(host.draft.canSubmit).toBe(true));
      const submission = host.draft.submit();
      await vi.waitFor(() => expect(create).toHaveBeenCalledOnce());
      try {
        if (change === "unchanged") {
          host.paletteOpen = true;
          host.draft.open();
          expect(host.draft).toMatchObject({ message: "", submitting: false });
        } else {
          if (change === "connection") {
            Object.assign(context.gateway, { connectionRevision: 2 });
          } else {
            const hello = expectDefined(context.gateway.snapshot.hello, "connected Gateway hello");
            Object.assign(context.gateway.snapshot, {
              selfUser: { id: "another-user" },
              hello: { ...hello, auth: { ...hello.auth, recoveryScope: "another-owner" } },
            });
            Object.assign(context.gateway.snapshot.client!, { recoveryScope: "another-owner" });
          }
          publish();
          await host.updateComplete;
          await host.updateComplete;
          host.paletteOpen = true;
          host.draft.open();
          expect(host.draft.message).toBe("");
        }
      } finally {
        accepted.resolve({ key: "agent:main:dashboard:held", initialRun: { status: "idle" } });
        await submission;
      }
      expect(create).toHaveBeenCalledOnce();
      expect(host.started).toHaveBeenCalledOnce();
      expect(host.paletteOpen).toBe(true);
      expect(context.navigateAndWait).not.toHaveBeenCalled();
      expect(showToast).toHaveBeenCalledTimes(change === "unchanged" ? 1 : 0);
    },
  );

  it.each(["same-owner", "gateway-object", "disconnected"])(
    "keeps a rejected session's notice bound to its owner after %s reconnect",
    async (reconnect) => {
      const showToast = watchToasts();
      const { host, context, create, publish } = await mount();
      create.mockResolvedValue({
        key: "agent:main:dashboard:rejected",
        initialRun: { status: "rejected", error: "Initial turn rejected" },
      });
      await submit(host, "Keep the rejected task recoverable");
      expect(host.draft.message).toBe("");
      const notice = showToast.mock.calls.at(-1)?.[0];
      expect(notice).toMatchObject({
        message: "OpenClaw created the session but couldn’t finish starting it.",
        dedupeKey: "session-create:main:agent:main:dashboard:rejected",
        severity: "error",
      });
      context.gateway.snapshot.phase = "reconnecting";
      publish();
      context.gateway.snapshot.client = createDraftFixture().context.gateway.snapshot.client;
      context.gateway.snapshot.phase = reconnect === "disconnected" ? "reconnecting" : "connected";
      if (reconnect === "gateway-object") {
        Object.assign(context, { gateway: { ...context.gateway } });
      }
      publish();
      await host.updateComplete;
      notice?.onAction?.();
      if (reconnect === "same-owner") {
        expect(context.gateway.setSessionKey).toHaveBeenCalledWith("agent:main:dashboard:rejected");
        expect(context.navigate).toHaveBeenCalledOnce();
      } else {
        expect(context.navigate).not.toHaveBeenCalled();
        expect(context.gateway.setSessionKey).not.toHaveBeenCalled();
      }
      expect(create).toHaveBeenCalledOnce();
    },
  );

  it("never binds full-page durable drafts or adopts their orphaned creating placement", async () => {
    const owner = vi.spyOn(NewSessionDraftPersistence.prototype, "setOwner");
    const route = vi.spyOn(NewSessionDraftPersistence.prototype, "activateRoute");
    expect(
      writeSessionPlacementRecovery({
        sessionKey: "agent:main:dashboard:page-owned",
        messageId: "page-message",
        message: "Full page draft",
        target: { kind: "device", deviceId: "runner" },
        agentId: "main",
        gatewayUrl: "ws://gateway.example",
        recoveryScope: "principal-a",
        phase: "creating",
        createParams: {
          key: "agent:main:dashboard:page-owned",
          agentId: "main",
          message: "",
          worktree: true,
        },
      }),
    ).toBe(true);
    const { host } = await mount();
    host.draft.setMessage("Launcher draft");
    await host.updateComplete;
    expect(host.draft.message).toBe("Launcher draft");
    expect(owner).not.toHaveBeenCalled();
    expect(route).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(1);
    const trigger = host.part("trigger");
    expect(trigger?.id).toMatch(/^palette-session-\d+-settings-trigger$/);
    expect(trigger?.getAttribute("aria-controls")).toBe(
      host.find(".oc-popover.palette-session-settings")?.id,
    );
  });
});

async function mountPreferences(initial: Record<string, unknown> = {}) {
  const entries: Record<string, unknown> = { [PREFS_MIGRATION_KEY]: true, ...initial };
  const writes: Record<string, unknown>[] = [];
  let reject = false;
  let beforeSave = async (_patch: Record<string, unknown>) => {};
  const fixture = await mount({
    selfUser: { id: "alice" },
    agents: ["main", "other"].map((id) => ({
      id,
      workspace: id === "main" ? "/workspace" : "/other",
      workspaceGit: true,
      model: { primary: "example/" + id },
    })),
    methods: [
      "sessions.create",
      "users.prefs.get",
      "users.prefs.set",
      "worktrees.branches",
      "projects.list",
    ],
    request: async (method, params) => {
      if (method === "users.prefs.get") {
        return { status: "ok", entries: structuredClone(entries) };
      }
      if (method === "users.prefs.set") {
        if (!isRecord(params) || !isRecord(params["entries"])) {
          throw new Error("Expected preference entries");
        }
        const patch = params["entries"];
        writes.push(patch);
        if (reject) {
          throw new Error("Preference save failed");
        }
        await beforeSave(patch);
        for (const [key, value] of Object.entries(patch)) {
          if (value === null) {
            delete entries[key];
          } else {
            entries[key] = value;
          }
        }
        return { status: "ok" };
      }
      if (method === "worktrees.branches") {
        return {
          repositoryStatus: "git",
          repoRoot: isRecord(params) ? params["repoRoot"] : "/workspace",
          branches: [{ name: "main", kind: "local" }],
          headBranch: "main",
        };
      }
      if (method === "projects.list") {
        return { projects: [] };
      }
      if (method === "fs.listDir") {
        return { path: isRecord(params) ? params["path"] : "/workspace", entries: [] };
      }
      return {};
    },
  });
  const { host } = fixture;
  const remember = () => rememberBox(host);
  const footer = () => expectDefined(host.part("footer"), "preference status");
  const worktree = () => host.get<HTMLButtonElement>('[role="switch"]');
  await openPanels(host);
  await vi.waitFor(() => {
    expect(remember().disabled).toBe(false);
    expect(worktree().disabled).toBe(false);
  });
  return {
    ...fixture,
    entries,
    writes,
    remember,
    toggleRemember: () => remember().shadowRoot!.querySelector("input")!.click(),
    footer,
    worktree,
    choose: (id: string) => host.chooseAgent(id),
    busy: async (value: boolean) => {
      await vi.waitFor(() => {
        expect(footer().getAttribute("aria-busy")).toBe(String(value));
        expect(remember().disabled).toBe(false);
      });
    },
    error: () => host.find('.palette-session-settings__error[role="alert"]'),
    retry: () => host.get(".palette-session-settings__error button").click(),
    reconnect: async () => {
      fixture.context.gateway.snapshot.phase = "reconnecting";
      fixture.publish();
      await host.updateComplete;
      fixture.context.gateway.snapshot.phase = "connected";
      fixture.context.gateway.snapshot.hello = {
        ...expectDefined(fixture.context.gateway.snapshot.hello, "hello"),
      };
      fixture.publish();
      await host.updateComplete;
    },
    setReject: (value: boolean) => {
      reject = value;
    },
    setBeforeSave: (callback: (patch: Record<string, unknown>) => Promise<void>) => {
      beforeSave = callback;
    },
  };
}

const rememberBox = (host: PaletteDraftHost) =>
  host.get<HTMLElementTagNameMap["cds-checkbox"]>(
    ".palette-session-settings__remember cds-checkbox",
  );

/** A panel keeps its content after it was open once. The settings stay open. */
async function openPanels(host: PaletteDraftHost) {
  await host.settle();
  await host.openProjects();
  await host.openSettings();
}

function holdPaletteSave(fixture: Awaited<ReturnType<typeof mountPreferences>>) {
  const saving = createDeferred();
  const held = createDeferred();
  let heldOnce = false;
  fixture.setBeforeSave(async (patch) => {
    if (Object.hasOwn(patch, PALETTE_PREFERENCE_KEY) && !heldOnce) {
      heldOnce = true;
      saving.resolve();
      await held.promise;
    }
  });
  return { saving: saving.promise, release: () => held.resolve() };
}

describe("palette-only remembered settings", () => {
  it("never borrows or consumes the foreground draft's one-use worktree name", async () => {
    const ordinary = { folder: "/workspace", worktree: true, worktreeName: "foreground-task" };
    const fixture = await mountPreferences({
      "new-session.v1:main": ordinary,
      [PALETTE_PREFERENCE_KEY]: {
        agentId: "main",
        selection: { folder: "/workspace", worktree: true, worktreeName: "old-palette-name" },
      },
    });
    await vi.waitFor(() => expect(fixture.place.worktreeName).toBe("foreground-task"));
    await submit(fixture.host, "A separate background worktree task");
    const params = fixture.create.mock.calls[0]?.[0];
    expect(params).toMatchObject({
      worktree: true,
      message: "A separate background worktree task",
    });
    expect(params).not.toHaveProperty("worktreeName");
    expect(fixture.place.worktreeName).toBe("foreground-task");
    expect(fixture.entries["new-session.v1:main"]).toEqual(ordinary);
    expect(fixture.writes).toEqual([]);
  });

  it.each([false, true])(
    "refreshes confirmed remount settings without overriding edited choices (edited=%s)",
    async (edited) => {
      const fixture = await mountPreferences();
      const { saving, release } = holdPaletteSave(fixture);
      await fixture.choose("main");
      fixture.toggleRemember();
      let replacement: PaletteDraftHost | undefined;
      try {
        await saving;
        await fixture.busy(true);
        await fixture.choose("other");
        fixture.host.remove();
        const current = new PaletteDraftHost(fixture.context);
        replacement = current;
        current.draft.open();
        await openPanels(current);
        await vi.waitFor(() => expect(rememberBox(current).disabled).toBe(false));
        expect(current.part("footer")?.getAttribute("aria-busy")).toBe("false");
        if (edited) {
          await current.chooseAgent("other");
          await current.chooseAgent("main");
        }
        release();
        await vi.waitFor(() =>
          expect(fixture.entries[PALETTE_PREFERENCE_KEY]).toMatchObject({ agentId: "other" }),
        );
        await vi.waitFor(() => expect(rememberBox(current).checked).toBe(!edited));
        expect(current.agentId).toBe(edited ? "main" : "other");
      } finally {
        release();
        replacement?.remove();
      }
    },
  );

  it.each(["selection", "deletion"] as const)(
    "surfaces an unconfirmed queued %s after reconnect and retries the latest intent",
    async (intent) => {
      const fixture = await mountPreferences();
      const { saving, release } = holdPaletteSave(fixture);
      const checkPrompt = await preservePrompt(fixture.host);
      await fixture.choose("other");
      fixture.toggleRemember();
      try {
        await saving;
        await fixture.busy(true);
        if (intent === "selection") {
          await fixture.choose("main");
        } else {
          fixture.toggleRemember();
        }
        await fixture.host.updateComplete;
        await fixture.reconnect();
        await fixture.busy(false);
        expect(fixture.error()).not.toBeNull();
        expect(fixture.remember().checked).toBe(false);
        expect(fixture.host.agentId).toBe("main");
        checkPrompt();
        release();
        await vi.waitFor(() =>
          expect(fixture.entries[PALETTE_PREFERENCE_KEY]).toMatchObject({ agentId: "other" }),
        );
        const retry = holdPaletteSave(fixture);
        fixture.retry();
        try {
          await retry.saving;
          await fixture.busy(true);
        } finally {
          retry.release();
        }
        await vi.waitFor(() => {
          if (intent === "selection") {
            expect(fixture.entries[PALETTE_PREFERENCE_KEY]).toMatchObject({ agentId: "main" });
          } else {
            expect(fixture.entries[PALETTE_PREFERENCE_KEY]).toBeUndefined();
          }
          expect(fixture.error()).toBeNull();
        });
        expect(fixture.remember().checked).toBe(intent === "selection");
        expect(fixture.footer().getAttribute("aria-busy")).toBe("false");
      } finally {
        release();
      }
    },
  );

  it("remembers only opted-in palette settings and restores defaults without touching prompt/caret", async () => {
    const ordinary = { folder: "/workspace", worktree: true };
    const fixture = await mountPreferences({ "new-session.v1:main": ordinary });
    const { host, entries, writes, remember, toggleRemember, gateway, place } = fixture;
    await vi.waitFor(() => expect(fixture.worktree().getAttribute("aria-checked")).toBe("true"));
    await fixture.choose("other");
    expect(host.agentId).toBe("other");
    expect(writes).toEqual([]);
    reopen(host);
    await vi.waitFor(() => expect(host.agentId).toBe("main"));
    expect(entries["new-session.v1:main"]).toEqual(ordinary);
    expect(entries[PALETTE_PREFERENCE_KEY]).toBeUndefined();
    await fixture.choose("other");
    toggleRemember();
    await vi.waitFor(() =>
      expect(entries[PALETTE_PREFERENCE_KEY]).toMatchObject({
        agentId: "other",
        selection: { folder: "/other" },
      }),
    );
    expect(Object.keys(writes[0] ?? {})).toEqual([PALETTE_PREFERENCE_KEY]);
    reopen(host);
    await vi.waitFor(() => expect(host.agentId).toBe("other"));
    expect(remember().checked).toBe(true);
    place.applyFolder("/updated-default");
    await vi.waitFor(() => expect(gateway.readPreference("main")?.folder).toBe("/updated-default"));
    expect(entries[PALETTE_PREFERENCE_KEY]).toMatchObject({ agentId: "other" });
    const checkPrompt = await preservePrompt(host);
    toggleRemember();
    await host.updateComplete;
    expect(host.agentId).toBe("main");
    expect(host.part("workspace")?.textContent).toContain("updated-default");
    checkPrompt();
    await vi.waitFor(() => expect(entries[PALETTE_PREFERENCE_KEY]).toBeUndefined());
    expect(entries["new-session.v1:main"]).toMatchObject({ folder: "/updated-default" });
    expect(writes.at(-1)).toEqual({ [PALETTE_PREFERENCE_KEY]: null });
  });

  it.each([false, true])("retries failed preference writes (deletion=%s)", async (deleting) => {
    const saved = { agentId: "other", selection: { folder: "/other", worktree: false } };
    const fixture = await mountPreferences(deleting ? { [PALETTE_PREFERENCE_KEY]: saved } : {});
    const { host, entries, remember, toggleRemember, setReject } = fixture;
    if (deleting) {
      await vi.waitFor(() => expect(host.agentId).toBe("other"));
      host.draft.setMessage("Keep this task");
    } else {
      await fixture.choose("other");
    }
    setReject(true);
    toggleRemember();
    await host.updateComplete;
    if (deleting) {
      expect(host.agentId).toBe("main");
      expect(host.draft.message).toBe("Keep this task");
    }
    await vi.waitFor(() => expect(fixture.error()).not.toBeNull());
    if (deleting) {
      expect(entries[PALETTE_PREFERENCE_KEY]).toMatchObject({ agentId: "other" });
    } else {
      expect(entries[PALETTE_PREFERENCE_KEY]).toBeUndefined();
    }
    expect(remember().checked).toBe(false);
    expect(host.agentId).toBe(deleting ? "main" : "other");
    if (!deleting) {
      reopen(host);
      await host.updateComplete;
      expect(fixture.error()).not.toBeNull();
    }
    setReject(false);
    const retry = holdPaletteSave(fixture);
    fixture.retry();
    try {
      await retry.saving;
      await fixture.busy(true);
      reopen(host);
      await fixture.busy(false);
      expect(host.agentId).toBe(deleting ? "main" : "other");
      expect(host.draft.message).toBe("");
    } finally {
      retry.release();
    }
    await vi.waitFor(() => {
      if (deleting) {
        expect(entries[PALETTE_PREFERENCE_KEY]).toBeUndefined();
      } else {
        expect(entries[PALETTE_PREFERENCE_KEY]).toMatchObject({ agentId: "other" });
      }
    });
    if (deleting) {
      expect(host.agentId).toBe("main");
    } else {
      await vi.waitFor(() => expect(remember().checked).toBe(true));
    }
  });

  it("moves the focus from the retry button to the box when the retry worked", async () => {
    const fixture = await mountPreferences();
    await fixture.choose("other");
    fixture.setReject(true);
    fixture.toggleRemember();
    await vi.waitFor(() => expect(fixture.error()).not.toBeNull());
    fixture.setReject(false);
    fixture.host.get(".palette-session-settings__error button").focus();
    fixture.retry();
    await vi.waitFor(() => expect(fixture.error()).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(fixture.remember()));
    expect(fixture.remember().checked).toBe(true);
  });

  it("keeps local selections through same-user reconnect but never adopts another owner's override", async () => {
    const fixture = await mountPreferences({
      [PALETTE_PREFERENCE_KEY]: {
        agentId: "other",
        selection: { folder: "/other", worktree: false },
      },
    });
    const { context, host, publish, entries, remember, toggleRemember } = fixture;
    await vi.waitFor(() => expect(host.agentId).toBe("other"));
    toggleRemember();
    await vi.waitFor(() => expect(entries[PALETTE_PREFERENCE_KEY]).toBeUndefined());
    await fixture.choose("other");
    await fixture.reconnect();
    await vi.waitFor(() => expect(remember().disabled).toBe(false));
    expect(host.agentId).toBe("other");
    const hello = expectDefined(context.gateway.snapshot.hello, "Gateway hello");
    context.gateway.snapshot.hello = {
      ...hello,
      auth: {
        ...expectDefined(hello.auth, "Gateway authentication"),
        recoveryScope: "principal-b",
      },
    };
    Object.assign(context.gateway.snapshot, { selfUser: { id: "bob" } });
    Object.assign(context.gateway.snapshot.client!, { recoveryScope: "principal-b" });
    publish();
    await vi.waitFor(() => expect(host.agentId).toBe("main"));
    expect(remember().checked).toBe(false);
  });

  it.each([{ isComposing: true }, { keyCode: 229 }])(
    "leaves workspace-search composition keys untouched: %j",
    async (composition) => {
      const { host } = await mountPreferences();
      await host.openProjects();
      const search = host.get<HTMLInputElement>(".palette-session-settings__search");
      search.focus();
      for (const key of ["Escape", "ArrowDown", "ArrowUp"]) {
        const event = new KeyboardEvent("keydown", {
          key,
          ...composition,
          bubbles: true,
          cancelable: true,
        });
        search.dispatchEvent(event);
        await host.updateComplete;
        expect(event.defaultPrevented).toBe(false);
        expect(host.part("search")).toBe(search);
        expect(document.activeElement).toBe(search);
      }
    },
  );
});
