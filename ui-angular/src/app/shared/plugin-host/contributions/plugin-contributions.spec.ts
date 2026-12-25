import { signal } from "@angular/core";
import type { ControlUiReplacement } from "@openclaw-src/plugin-sdk/control-ui.ts";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { sessionsResult } from "@ui/lib/sessions/session-capability.test-support.ts";
import type { BindPluginActions, PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import {
  createInertViewHost,
  createViewRuntime,
} from "@ui/plugins/control-ui-view.test-support.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import {
  type ComposerTaskCard,
  createComposerTasks,
} from "../../../chat/questions-approvals/questions/tasks/composer-tasks";
import { mountActions, sessionKey } from "../testing/plugin-actions";
import { provideContext } from "../testing/plugin-host";
import { PluginContributions } from "./plugin-contributions";

afterEach(() => document.body.replaceChildren());

const alertText = (root: ParentNode) => root.querySelector("[role=alert]")?.textContent;

function composerHandle(overrides: Record<string, unknown> = {}) {
  return {
    draft: "",
    getDraft: () => "",
    hasAttachments: () => false,
    onDraftChange: vi.fn(),
    tasks: () => undefined,
    loadTasks: () => new Promise(() => {}),
    ...overrides,
  };
}

describe("actions of plugins for a message", () => {
  function mountMessage(options: Parameters<typeof mountActions>[0] = {}) {
    let items: () => readonly PluginActionItem[] = () => [];
    const stopped = vi.fn();
    const bindActionMenu: BindPluginActions = (next) => {
      items = next;
      return stopped;
    };
    const mounted = mountActions({
      placement: "message",
      ...options,
      inputs: { messageId: "older", bindActionMenu },
    });
    return { ...mounted, items: () => items(), stopped };
  }

  it("run on the message they were offered for and end when the row changes", async () => {
    const { items, set, run, resolve, unregister, button, stopped, unmount } = mountMessage({
      icon: "eye",
    });
    expect(button()).toBeNull();
    expect(items()).toMatchObject([
      { key: "fixture/review", pluginId: "fixture", label: "Review Ready", icon: "eye" },
    ]);
    items()[0]!.run();
    expect(run).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledWith(expect.objectContaining({ messageId: "older" }));
    const context = run.mock.calls[0]![0];
    expect(context).toMatchObject({ sessionKey, messageId: "older" });
    set({ messageId: "newer" });
    expect(context.signal.aborted).toBe(true);
    unregister();
    flush();
    expect(items()).toEqual([]);
    unmount();
    expect(stopped).toHaveBeenCalledOnce();
  });

  it("offers the actions of every plugin", () => {
    const { items, save, run, removeSecond } = mountMessage({ second: true });
    expect(items().map(({ label }) => label)).toEqual(["Review Ready", "Bookmark"]);
    items()[1]!.run();
    expect(save.mock.calls[0]?.[0]).toMatchObject({ messageId: "older", sessionKey });
    expect(run).not.toHaveBeenCalled();
    removeSecond();
    flush();
    expect(items()).toHaveLength(1);
  });
});

describe("actions of plugins for a session", () => {
  it("shows the failure of an action after a later one succeeded", async () => {
    const { host, run, button } = mountActions();
    const failed = createDeferred();
    const succeeded = createDeferred();
    const shown = button()!;
    run.mockReturnValueOnce(failed.promise).mockReturnValueOnce(succeeded.promise);
    shown.click();
    shown.click();
    succeeded.resolve();
    await succeeded.promise;
    failed.reject(new Error("Synthetic concurrent action failure"));
    await waitFor(() => expect(alertText(host)).toBe("Synthetic concurrent action failure"));
    expect(button()).toBe(shown);
  });

  it("clears a failure on retry and keeps its controls", async () => {
    const { host, run, button } = mountActions();
    const failed = createDeferred();
    const retry = createDeferred();
    const shown = button()!;
    run.mockReturnValueOnce(failed.promise);
    shown.click();
    failed.reject(new Error("Synthetic action failure"));
    await waitFor(() => expect(alertText(host)).toBe("Synthetic action failure"));
    run.mockReturnValueOnce(retry.promise);
    shown.click();
    flush();
    expect(host.querySelector("[role=alert]")).toBeNull();
    retry.resolve();
    await retry.promise;
    flush();
    expect(host.querySelector("[role=alert]")).toBeNull();
    expect(button()).toBe(shown);
  });

  it("follows its place and the session behind it", () => {
    const { set, sessions, button } = mountActions();
    const label = () => button()?.textContent?.trim();
    expect(label()).toBe("Review Ready");
    set({ kind: "composer" });
    expect(button()).toBeNull();
    sessions.patchRowLocal(sessionKey, { label: "Updated while hidden" });
    set({ kind: "header" });
    expect(label()).toBe("Review Updated while hidden");
    sessions.patchRowLocal(sessionKey, { label: "Live again" });
    flush();
    expect(label()).toBe("Review Live again");
  });

  it("keeps metadata scoped to the agent of its pane when the global key is shared", async () => {
    const { button, sessions, run, resolve, request } = mountActions({
      agentId: "writer",
      session: { key: "global", kind: "global", agentId: "main", updatedAt: 1, label: "Main" },
    });
    expect(button()?.textContent?.trim()).toBe("Review unavailable");
    button()?.click();
    expect(run.mock.calls[0]?.[0].session).toBeUndefined();
    expect(resolve).toHaveBeenLastCalledWith({
      sessionKey: "global",
      agentId: "writer",
      session: undefined,
    });
    expect(run.mock.calls[0]?.[0]).toMatchObject({ sessionKey: "global", agentId: "writer" });
    request.mockResolvedValueOnce(
      sessionsResult(
        [{ key: "global", kind: "global", agentId: "writer", updatedAt: 2, label: "Writer" }],
        2,
      ),
    );
    await sessions.refresh({ agentId: "writer", force: true });
    flush();
    expect(button()?.textContent?.trim()).toBe("Review Writer");
    button()?.click();
    expect(run.mock.calls[1]?.[0].session).toMatchObject({ agentId: "writer", label: "Writer" });
  });

  it("ends an action of the composer when only the agent of its pane changes", async () => {
    const { button, set, run, request } = mountActions({
      placement: "composer",
      agentId: "main",
      session: { key: "global", kind: "global", agentId: "main", updatedAt: 1, label: "Main" },
    });
    button()?.click();
    const invocation = run.mock.calls[0]![0];
    expect(invocation.session).toMatchObject({ key: "global", agentId: "main" });
    await invocation.host.request("fixture.current-owner");
    set({ agentId: "writer" });
    expect(invocation.signal.aborted).toBe(true);
    await expect(invocation.host.request("fixture.retired-owner")).rejects.toThrow(
      "view has ended",
    );
    expect(request.mock.calls.filter(([method]) => method === "fixture.retired-owner")).toEqual([]);
  });

  it("gives actions the live draft of their pane until the pane changes", async () => {
    let draft = "fix the bug";
    let hasAttachments = false;
    const setDraft = vi.fn((text: string) => {
      draft = text;
    });
    const { button, set, run } = mountActions({
      placement: "composer",
      inputs: {
        composer: composerHandle({
          draft: "stale render",
          getDraft: () => draft,
          hasAttachments: () => hasAttachments,
          onDraftChange: setDraft,
          loadTasks: async () => ({}) as never,
        }),
      },
    });
    button()?.click();
    await waitFor(() => expect(run).toHaveBeenCalledOnce());
    const composer = run.mock.calls[0]?.[0].composer;
    if (!composer) {
      throw new Error("Expected the composer action to receive the draft of its pane");
    }
    draft = "fix the login bug";
    expect(composer.draft).toBe("fix the login bug");
    composer.setDraft(composer.draft.toUpperCase());
    expect(draft).toBe("FIX THE LOGIN BUG");
    expect(composer.hasAttachments).toBe(false);
    hasAttachments = true;
    expect(composer.hasAttachments).toBe(true);
    set({ sessionKey: "agent:main:other" });
    expect(() => composer.draft).toThrow("view has ended");
    expect(() => composer.hasAttachments).toThrow("view has ended");
    expect(() => composer.setDraft("stale")).toThrow("view has ended");
    expect(setDraft).toHaveBeenCalledOnce();
  });

  it("ends a running action when its place hides, and starts none while it is hidden", async () => {
    const { button, set, host, run, navigate, setSessionKey } = mountActions();
    const destination = { sessionKey: "agent:writer:resumed", agentId: "writer" };
    const release = createDeferred();
    run.mockImplementationOnce(async ({ host: owner }) => {
      await release.promise;
      owner.sessions.open(destination);
    });
    const retained = button()!;
    retained.click();
    const invocation = run.mock.calls[0]![0];
    const pending = Promise.resolve(run.mock.results[0]?.value);
    set({ presented: false });
    retained.click();
    set({ presented: true });
    release.resolve();
    await expect(pending).rejects.toThrow("This plugin UI view has ended.");
    expect(navigate).not.toHaveBeenCalled();
    expect(setSessionKey).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledOnce();
    expect(invocation.signal.aborted).toBe(true);
    expect(() => invocation.host.sessions.open(destination)).toThrow("view has ended");
    flush();
    expect(host.querySelector("[role=alert]")).toBeNull();

    run.mockImplementationOnce(({ host: owner }) => owner.sessions.open(destination));
    button()!.click();
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[1]?.[0].signal.aborted).toBe(false);
    expect(setSessionKey).toHaveBeenCalledExactlyOnceWith(destination.sessionKey);
    expect(navigate.mock.calls[0]?.[0]).toBe("chat");
  });

  it("does not start an action that was removed, before or while it answers", () => {
    const first = mountActions();
    const retained = first.button()!;
    first.unregister();
    retained.click();
    expect(first.run).not.toHaveBeenCalled();
    flush();
    expect(first.button()).toBeNull();
  });

  it("does not start an action that withdraws itself while it answers", () => {
    const { button, run, resolve, unregister } = mountActions();
    resolve.mockImplementationOnce(() => {
      unregister();
      return {};
    });
    button()!.click();
    expect(run).not.toHaveBeenCalled();
    flush();
    expect(button()).toBeNull();
  });

  it.each([
    { kind: "composer", composerToolbar: true, shown: undefined },
    { kind: "composer", composerToolbar: false, shown: "Review Ready" },
    { kind: "composer-toolbar", composerToolbar: true, shown: "Review Ready" },
  ])("shows an action with an icon once: $kind, $composerToolbar", ({ shown, ...inputs }) => {
    const { button } = mountActions({ placement: "composer", icon: "pencilSparkles", inputs });
    const label = button()?.getAttribute("aria-label") ?? button()?.textContent?.trim();
    expect(label).toBe(shown);
  });

  it("follows the session and ends the actions that it hides", async () => {
    const { button, element, sessions, run, navigate, setSessionKey, listeners, unmount } =
      mountActions({ placement: "composer" });
    expect(button()?.disabled).toBe(false);
    const pending = createDeferred();
    run.mockImplementationOnce(async ({ host }) => {
      await pending.promise;
      host.sessions.open({ sessionKey: "agent:writer:resumed", agentId: "writer" });
    });
    button()?.click();
    const invocation = run.mock.calls[0]![0];
    const completion = Promise.resolve(run.mock.results[0]?.value);
    sessions.patchRowLocal(sessionKey, { label: "Busy", hasActiveRun: true });
    flush();
    expect(button()?.textContent?.trim()).toBe("Review Busy");
    expect(button()?.disabled).toBe(true);
    expect(invocation.signal.aborted).toBe(false);

    sessions.patchRowLocal(sessionKey, { archived: true });
    expect(invocation.signal.aborted).toBe(true);
    pending.resolve();
    await expect(completion).rejects.toThrow("This plugin UI view has ended.");
    expect(navigate).not.toHaveBeenCalled();
    expect(setSessionKey).not.toHaveBeenCalled();
    flush();
    expect(button()).toBeNull();

    sessions.patchRowLocal(sessionKey, { label: "Resumed", archived: false, hasActiveRun: false });
    flush();
    const retained = button()!;
    expect(retained.textContent?.trim()).toBe("Review Resumed");
    element.remove();
    retained.click();
    expect(run).toHaveBeenCalledOnce();
    unmount();
    expect(listeners.size).toBe(0);
  });

  it("asks again before it starts and passes the current session", async () => {
    const { button, unmount, sessions, run, request } = mountActions();
    sessions.patchRowLocal(sessionKey, { hasActiveRun: true });
    button()!.click();
    expect(run).not.toHaveBeenCalled();
    flush();
    sessions.patchRowLocal(sessionKey, { hasActiveRun: false });
    flush();
    sessions.patchRowLocal(sessionKey, { archived: true });
    button()!.click();
    expect(run).not.toHaveBeenCalled();
    flush();
    sessions.patchRowLocal(sessionKey, { archived: false });
    flush();
    sessions.patchRowLocal(sessionKey, { label: "Latest" });
    button()!.click();
    const invocation = run.mock.calls[0]![0];
    expect(invocation.session).toMatchObject({
      key: sessionKey,
      label: "Latest",
      hasActiveRun: false,
      archived: false,
    });
    await invocation.host.request("fixture.current-action");
    expect(request).toHaveBeenCalledWith("fixture.current-action", {});
    unmount();
    await expect(invocation.host.request("fixture.retired-action")).rejects.toThrow(
      "view has ended",
    );
    expect(request.mock.calls.filter(([method]) => method === "fixture.retired-action")).toEqual(
      [],
    );
  });
});

describe("the toolbar of the composer", () => {
  it("shows a running action as pressed and stops it, and reports failures as a card", async () => {
    const card = signal<ComposerTaskCard | null>(null);
    const cancel = vi.fn();
    const report = vi.fn(() => true);
    const tasks = {
      get card() {
        return card();
      },
      cancel,
      report,
    };
    const { button, host, run } = mountActions({
      placement: "composer",
      icon: "pencilSparkles",
      inputs: {
        kind: "composer-toolbar",
        composer: composerHandle({ tasks: () => tasks, loadTasks: async () => tasks }),
      },
    });
    run.mockRejectedValueOnce(new Error("No model"));
    button()!.click();
    await waitFor(() => expect(report).toHaveBeenCalledExactlyOnceWith("Review Ready", "No model"));
    expect(host.querySelector("[role=alert]")).toBeNull();
    card.set({
      kind: "working",
      title: "Reviewing",
      startedAt: 0,
      steps: [],
      summary: null,
      actionKey: "fixture/review",
    });
    flush();
    expect(button()?.getAttribute("aria-pressed")).toBe("true");
    button()!.click();
    expect(cancel).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledOnce();
  });

  it("lets a plugin offer a new text in the card of the composer", async () => {
    let draft = "hello";
    const tasks = createComposerTasks({
      taskPresenters: 1,
      composerComposing: false,
      composerTextarea: null,
      sendDraft: null,
    } as never);
    const { button, run } = mountActions({
      placement: "composer",
      icon: "pencilSparkles",
      inputs: {
        kind: "composer-toolbar",
        composer: composerHandle({
          getDraft: () => draft,
          onDraftChange: (text: string) => (draft = text),
          tasks: () => tasks,
          loadTasks: async () => tasks,
        }),
      },
    });
    run.mockImplementationOnce(async ({ composer }) => {
      await composer!.propose("Hello there", { title: "Better words" });
    });
    button()!.click();
    await waitFor(() => expect(tasks.card?.kind).toBe("proposal"));
    tasks.dismiss();
    await waitFor(() => expect(tasks.card).toBeNull());
    expect(draft).toBe("hello");
  });
});

it("draws the views of plugins in the header of a session", async () => {
  const runtime = createViewRuntime();
  const { signal: alive } = new AbortController();
  const mount = vi.fn((container: HTMLElement) => {
    container.textContent = "Accessory";
  });
  const value = { id: "badge", label: "Badge", placement: "session-header", mount };
  Object.assign(runtime.context.plugins, {
    registrations: (kind: string) =>
      kind === "accessories"
        ? [
            {
              key: "fixture/badge",
              pluginId: "fixture",
              value: value as unknown as ControlUiReplacement,
              host: createInertViewHost(alive),
              signal: alive,
            },
          ]
        : [],
  });
  provideContext(runtime.context);
  const { host } = mountView(PluginContributions, {
    kind: "session-header",
    sessionKey,
    agentId: "main",
  });
  await waitFor(() => expect(host.textContent).toContain("Accessory"));
  expect(mount.mock.calls[0]).toMatchObject([
    {},
    { props: { sessionKey, agentId: "main" }, presented: true },
  ]);
  expect(host.querySelector("button")).toBeNull();
});
