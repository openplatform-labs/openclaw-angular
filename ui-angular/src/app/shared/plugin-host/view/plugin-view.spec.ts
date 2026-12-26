import { signal } from "@angular/core";
import type {
  ControlUiReplacement,
  ControlUiSurfaceProps,
  ControlUiViewContext,
} from "@openclaw-src/plugin-sdk/control-ui.ts";
import {
  composerProps,
  createViewRuntime,
  recordReplacement,
  replacement,
} from "@ui/plugins/control-ui-view.test-support.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import { provideContext, turn } from "../testing/plugin-host";
import { PluginView } from "./plugin-view";

type WorkspaceContext = ControlUiViewContext<ControlUiSurfaceProps["workspace"]>;

afterEach(() => document.body.replaceChildren());

const session = { sessionKey: "main", agentId: "main", routeId: "chat" };

function mountPluginView(
  initial: ControlUiReplacement<"workspace" | "composer">,
  inputs: Record<string, unknown> = {},
) {
  const runtime = createViewRuntime(initial);
  provideContext(runtime.context);
  const mounted = mountView(PluginView, {
    kind: "replacements",
    contributionKey: "",
    surface: initial.surface,
    props: session,
    presented: true,
    mountDefaultView: undefined,
    ...inputs,
  });
  const view = mounted.host.querySelector("openclaw-plugin-view")!;
  return { ...runtime, ...mounted, view };
}

const retry = (view: Element) => view.querySelector<HTMLButtonElement>("[role=alert] button")!;

describe("a view of a plugin", () => {
  it("coalesces property updates for the mounted plugin", async () => {
    const updates: WorkspaceContext[] = [];
    const mount = vi.fn((container: HTMLElement) => {
      container.textContent = "Synthetic workspace";
      return { update: (context: WorkspaceContext) => updates.push(context) };
    });
    const { set, view } = mountPluginView(replacement("workspace", mount));
    await turn();
    expect(view.querySelector("[data-plugin-view-root]")?.textContent).toBe("Synthetic workspace");
    updates.length = 0;
    set({ props: { ...session, routeId: "activity" }, presented: false });
    set({ props: { ...session }, presented: true });
    await turn();
    expect(updates).toMatchObject([{ props: { routeId: "chat" }, presented: true }]);
    expect(mount).toHaveBeenCalledOnce();
  });

  it("gives delegated mounts independent lifetimes and restores the fallback after failure", async () => {
    const mounted: HTMLElement[] = [];
    const disposed: HTMLElement[] = [];
    let failUpdate = false;
    const mountDefaultView = (target: HTMLElement) => {
      const button = document.createElement("button");
      button.textContent = "Renderer-owned default";
      target.append(button);
      mounted.push(button);
      return () => {
        disposed.push(button);
        button.remove();
      };
    };
    const { view, select, invalidate, unmount } = mountPluginView(
      replacement("workspace", (container, context) => {
        const first = document.createElement("div");
        const second = document.createElement("div");
        container.append(first, second);
        const retireFirstMount = context.mountDefault(first);
        context.mountDefault(first);
        retireFirstMount();
        context.mountDefault(second);
        return {
          update() {
            if (failUpdate) {
              throw new Error("Replacement failed");
            }
          },
        };
      }),
      { mountDefaultView },
    );
    await turn();
    expect(mounted).toHaveLength(3);
    expect(view.querySelectorAll("button")).toHaveLength(2);
    expect(disposed).toEqual(mounted.slice(0, 1));
    failUpdate = true;
    invalidate();
    await turn();
    expect(disposed).toEqual(mounted.slice(0, 3));
    expect(mounted).toHaveLength(4);
    expect(view.textContent).toContain("Renderer-owned default");
    select();
    await turn();
    unmount();
    await Promise.resolve();
    expect(disposed).toEqual(mounted);
  });

  it.each([
    { label: "another agent", changes: [{ props: composerProps({ agentId: "writer" }) }] },
    {
      label: "the original agent after a switch in the same turn",
      changes: [
        { props: composerProps({ agentId: "writer" }) },
        { props: composerProps({ agentId: "main" }) },
      ],
    },
    {
      label: "the same surface after a selector change",
      changes: [{ surface: "workspace" }, { surface: "composer" }],
    },
    {
      label: "the same kind after a selector change",
      changes: [{ kind: "panels" }, { kind: "replacements" }],
    },
    {
      label: "the same key after a selector change",
      changes: [{ contributionKey: "review/other" }, { contributionKey: "" }],
    },
    { label: "the same replacement after it was deselected", changes: [] },
  ])("retires composer callbacks before it renders $label", async ({ changes }) => {
    const record = recordReplacement("composer", (context) => context.props.agentId ?? "");
    const { contexts, roots, dispose } = record;
    let draft = "";
    const setDraft = (text: string) => {
      draft = text;
    };
    const { set, request, select, context } = mountPluginView(record.view, {
      props: composerProps({ setDraft }),
    });
    Object.assign(context.plugins, { registrations: () => [] });
    await turn();
    expect(contexts).toHaveLength(1);
    const current = contexts[0]!;
    current.props.setDraft("Current draft");
    expect(draft).toBe("Current draft");

    for (const change of changes) {
      set("props" in change ? { props: { ...change.props, setDraft } } : change);
    }
    if (changes.length === 0) {
      select();
      select(record.view);
    }
    expect(dispose).not.toHaveBeenCalled();
    expect(() => current.props.setDraft("Stale draft")).toThrow("view has ended");
    expect(current.signal.aborted).toBe(true);
    expect(draft).toBe("Current draft");
    await expect(current.host.request("fixture.retired-view")).rejects.toThrow("view has ended");
    expect(request).not.toHaveBeenCalled();

    await turn();
    expect(dispose).toHaveBeenCalledOnce();
    expect(contexts).toHaveLength(2);
    expect(roots[1]).not.toBe(roots[0]);
    const successor = contexts[1]!;
    const last = changes.at(-1);
    expect(successor.props.agentId).toBe(last && "props" in last ? last.props.agentId : "main");
    successor.props.setDraft("Successor draft");
    expect(draft).toBe("Successor draft");
  });

  it.each([false, true])(
    "retires operations of a hidden composer (shown again in the same turn: %s)",
    async (sameTurnReturn) => {
      const record = recordReplacement("composer", "Retained local view state", true);
      const { contexts, roots, dispose } = record;
      const setDraft = vi.fn();
      const abort = vi.fn();
      let finishSend = (_sent: boolean) => {};
      const send = vi
        .fn<() => Promise<boolean>>()
        .mockImplementationOnce(() => new Promise((resolve) => (finishSend = resolve)))
        .mockResolvedValue(true);
      const { set, view, request } = mountPluginView(record.view, {
        props: composerProps({ setDraft, abort, send }),
      });
      await turn();
      expect(roots).toHaveLength(1);
      const current = contexts.at(-1)!;
      const pending = expect(current.props.send()).rejects.toThrow("view has ended");

      set({ presented: false });
      expect(() => current.props.setDraft("Stale draft")).toThrow("view has ended");
      expect(() => current.props.abort?.()).toThrow("view has ended");
      const hiddenSend = expect(current.props.send()).rejects.toThrow("view has ended");
      expect(current.signal.aborted).toBe(false);
      expect(send).toHaveBeenCalledOnce();
      expect(abort).not.toHaveBeenCalled();

      if (sameTurnReturn) {
        set({ presented: true });
      }
      await hiddenSend;
      if (!sameTurnReturn) {
        await turn();
        const hidden = contexts.at(-1);
        expect(hidden?.presented).toBe(false);
        expect(() => hidden?.props.setDraft("Hidden draft")).toThrow("view has ended");
      }
      set({ presented: true });
      expect(() => current.props.setDraft("Revived draft")).toThrow("view has ended");
      finishSend(true);
      await pending;
      await turn();

      expect(roots).toHaveLength(1);
      expect(view.querySelector("[data-plugin-view-root]")).toBe(roots[0]);
      expect(roots[0]?.textContent).toBe("Retained local view state");
      expect(dispose).not.toHaveBeenCalled();
      await expect(current.host.request("fixture.retained-view")).resolves.toEqual({ ok: true });
      expect(request).toHaveBeenCalledOnce();
      const successor = contexts.at(-1)!;
      expect(successor).not.toBe(current);
      expect(successor.presented).toBe(true);
      expect(successor.signal).toBe(current.signal);
      successor.props.setDraft("Successor draft");
      expect(setDraft).toHaveBeenCalledExactlyOnceWith("Successor draft");
      await expect(successor.props.send()).resolves.toBe(true);
      successor.props.abort?.();
      expect(abort).toHaveBeenCalledOnce();
      expect(() => current.props.setDraft("Still retired")).toThrow("view has ended");
    },
  );

  it("reports fatal errors only for the current mount and disposes synchronous failures", async () => {
    const contexts: WorkspaceContext[] = [];
    const dispose = vi.fn();
    let failSynchronously = true;
    const { view, reportError } = mountPluginView({
      id: "fatal",
      label: "Fatal",
      surface: "workspace",
      mount(container, context) {
        contexts.push(context);
        container.textContent = "Current plugin content";
        if (failSynchronously) {
          context.reportError?.(new Error("Initial load failed"));
        }
        return { dispose };
      },
    });
    await turn();
    expect(view.querySelector("[role=alert]")?.textContent).toContain("Initial load failed");
    expect(view.textContent).not.toContain("Current plugin content");
    expect(dispose).toHaveBeenCalledOnce();
    expect(contexts[0]?.signal.aborted).toBe(true);
    failSynchronously = false;
    retry(view).click();
    await turn();
    expect(contexts).toHaveLength(2);
    contexts[0]?.reportError?.(new Error("Late retired error"));
    await turn();
    expect(view.querySelector("[role=alert]")).toBeNull();
    contexts[1]?.reportError?.(new Error("Current request failed"));
    await turn();
    expect(view.querySelector("[role=alert]")?.textContent).toContain("Current request failed");
    expect(contexts[1]?.signal.aborted).toBe(true);
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenCalledTimes(2);
  });

  it("removes a retired view with its plugin, before a drawing that the plugin has queued", async () => {
    const draw = vi.fn();
    let redraw = () => {};
    const { context, invalidate } = mountPluginView(
      replacement("workspace", (_container, { host }) => {
        let disposed = false;
        redraw = () =>
          queueMicrotask(() => {
            if (!disposed) {
              draw();
              // Fails once the view has ended.
              void host.connection;
            }
          });
        return {
          dispose: () => {
            disposed = true;
          },
        };
      }),
    );
    const plugin = new AbortController();
    const entry = context.plugins.selectedReplacement("workspace")!;
    const registered = vi
      .spyOn(context.plugins, "selectedReplacement")
      .mockReturnValue({ ...entry, signal: plugin.signal });
    invalidate();
    await turn();
    redraw();
    await turn();
    expect(draw).toHaveBeenCalledOnce();
    // A lost connection: the plugin hears of it, all plugins go, and then this one ends.
    redraw();
    registered.mockReturnValue(undefined);
    invalidate();
    plugin.abort();
    await turn();
    expect(draw).toHaveBeenCalledOnce();
  });

  it("aborts an invalidated view that fails during update and remounts it on retry", async () => {
    const roots: HTMLElement[] = [];
    const signals: AbortSignal[] = [];
    const dispose = vi.fn();
    const failure = new Error("Deferred page unavailable");
    let failUpdate = false;
    let invalidate = () => {};
    const { view, reportError, listeners } = mountPluginView(
      replacement("workspace", (container, context) => {
        roots.push(container);
        signals.push(context.signal);
        invalidate = context.host.ui.invalidate;
        container.innerHTML = "<input aria-label='Search'>Page content";
        return {
          update() {
            if (failUpdate) {
              throw failure;
            }
          },
          dispose,
        };
      }),
    );
    await turn();
    failUpdate = true;
    invalidate();
    await turn();
    expect(signals[0]?.aborted).toBe(true);
    expect(dispose).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledExactlyOnceWith("review", failure);
    expect(view.querySelector("[role=alert]")?.textContent).toContain(failure.message);
    for (const notify of listeners) {
      notify();
    }
    await turn();
    expect(roots).toHaveLength(1);
    expect(reportError).toHaveBeenCalledOnce();
    failUpdate = false;
    retry(view).focus();
    retry(view).click();
    // The button is about to go.
    expect(document.activeElement).toBe(view.querySelector("input"));
    await turn();
    expect(roots).toHaveLength(2);
    expect(roots[1]).not.toBe(roots[0]);
    expect(signals[1]?.aborted).toBe(false);
    expect(view.textContent?.trim()).toBe("Page content");
  });

  it("gives fresh roots after a replacement, a session change and a time off the page", async () => {
    const roots: HTMLElement[] = [];
    const contexts: WorkspaceContext[] = [];
    const appendOnly = replacement("workspace", (container, context) => {
      roots.push(container);
      contexts.push(context);
      container.append(document.createTextNode("Plugin content"));
    });
    const navigation = document.createElement("nav");
    const { host, view, listeners, select, request, set } = mountPluginView(appendOnly, {
      mountDefaultView: (target: HTMLElement) => {
        target.append(navigation);
        return () => navigation.remove();
      },
    });
    const text = () => view.textContent?.trim();
    await turn();
    expect(roots).toHaveLength(1);
    select({ ...appendOnly });
    await turn();
    expect(roots).toHaveLength(2);
    expect(roots[1]).not.toBe(roots[0]);
    expect(contexts[0]?.signal.aborted).toBe(true);
    expect(text()).toBe("Plugin content");

    set({ props: { ...session, sessionKey: "other-session" } });
    await turn();
    expect(roots).toHaveLength(3);
    expect(contexts[1]?.signal.aborted).toBe(true);
    expect(text()).toBe("Plugin content");

    const defaultTarget = document.createElement("div");
    view.remove();
    expect(() => contexts[2]!.mountDefault(defaultTarget)).toThrow("view has ended");
    expect(defaultTarget.childNodes).toHaveLength(0);
    const detachedRequest = contexts[2]!.host.request("fixture.detached-view");
    expect(request).not.toHaveBeenCalled();
    await expect(detachedRequest).rejects.toThrow("view has ended");
    await Promise.resolve();
    expect(contexts[2]?.signal.aborted).toBe(true);
    expect(listeners.size).toBe(0);
    set({ presented: false });
    await turn();
    expect(roots).toHaveLength(3);
    host.append(view);
    await turn();
    expect(roots).toHaveLength(4);
    expect(roots[3]).not.toBe(roots[2]);
    expect(contexts[3]?.signal.aborted).toBe(false);
    expect(contexts[3]?.presented).toBe(false);
    expect(text()).toBe("Plugin content");
  });

  it("keeps a view that only moves in the page", async () => {
    const record = recordReplacement("workspace", "Plugin content");
    const { view, host } = mountPluginView(record.view);
    await turn();
    host.append(document.createElement("aside"), view);
    await turn();
    expect(record.mount).toHaveBeenCalledOnce();
    expect(record.dispose).not.toHaveBeenCalled();
  });

  it("gives the focus to what the plugin says, or to its first field", async () => {
    const focus = vi.fn();
    const own = signal(true);
    const { view, invalidate, select } = mountPluginView(
      replacement("workspace", (container) => {
        container.innerHTML = "<button>First</button><textarea></textarea>";
        return own() ? { focus } : undefined;
      }),
    );
    await turn();
    view.focus();
    expect(focus).toHaveBeenCalledOnce();
    own.set(false);
    select();
    select(
      replacement("workspace", (container) => {
        container.innerHTML = "<button>First</button><textarea></textarea>";
      }),
    );
    invalidate();
    await turn();
    view.focus();
    expect(document.activeElement).toBe(view.querySelector("textarea"));
  });

  it("copies the props and draws nothing for a contribution that nobody registered", async () => {
    const record = recordReplacement("workspace", "Plugin content");
    const { view, set } = mountPluginView(record.view);
    await turn();
    expect(record.contexts[0]?.props).toEqual(session);
    expect(record.contexts[0]?.props).not.toBe(session);
    set({ props: { ...session, routeId: "usage" } });
    await waitFor(() => expect(record.mount).toHaveBeenCalledOnce());
    flush();
    expect(view.querySelectorAll("[data-plugin-view-root]")).toHaveLength(1);
    expect(document.head.firstElementChild?.hasAttribute("data-plugin-styles")).toBe(true);
  });
});
