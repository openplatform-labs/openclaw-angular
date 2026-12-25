import { signal } from "@angular/core";
import type { PluginInlineViewBlock } from "@openclaw-src/shared/plugin-inline-view.ts";
import { createViewRuntime, recordReplacement } from "@ui/plugins/control-ui-view.test-support.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { TranscriptRowContext } from "../../../chat/transcript/engine/transcript-row-context";
import { stubObservers } from "../testing/observers";
import { provideContext } from "../testing/plugin-host";
import { PluginInlineView } from "./plugin-inline-view";

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const incident: PluginInlineViewBlock = {
  type: "plugin_view",
  pluginId: "review",
  viewId: "incident",
  version: 1,
  toolName: "show_incident",
  toolCallId: "incident-call",
  payload: { incidentId: "INC-42" },
  summary: "Incident summary",
};

function mountInline(block = incident, inputs: Record<string, unknown> = {}) {
  const observers = stubObservers();
  const detail = recordReplacement("workspace", "Incident details");
  const runtime = createViewRuntime(detail.view, { key: "review/incident@1" });
  const registration = runtime.context.plugins.selectedReplacement("workspace");
  Object.assign(runtime.context.plugins, {
    registrations: (kind: string) => (kind === "inlineViews" ? [registration] : []),
    isLoading: () => false,
    inlineViewLabel: (key: string) => (key === "review/incident@1" ? "Incident" : undefined),
    errors: [],
  });
  provideContext(runtime.context);
  const contentPresented = signal(true);
  const view = mountView(
    PluginInlineView,
    {
      block,
      sessionKey: "agent:main:incident",
      agentId: undefined,
      presented: undefined,
      ...inputs,
    },
    { providers: [{ provide: TranscriptRowContext, useValue: { presented: contentPresented } }] },
  );
  const element = view.host.querySelector<HTMLElement>(".chat-plugin-inline-view")!;
  return { ...view, ...detail, ...runtime, observers, contentPresented, element };
}

describe("a plugin view inside a message", () => {
  it("offers a retry beside the summary, and says why a view is missing", async () => {
    const { element, observers, contexts, context, invalidate } = mountInline();
    observers.near(element, true);
    await waitFor(() => expect(element.textContent).toContain("Incident details"));
    contexts[0]!.reportError?.(new Error("Missing incident title"));
    await waitFor(() =>
      expect(element.querySelector("[role=alert]")?.textContent).toContain(
        "Missing incident title",
      ),
    );
    expect(element.textContent).toContain("Incident summary");
    expect(element.textContent).not.toMatch(/This view is unavailable/u);
    button(element, "Retry plugin view").click();
    await waitFor(() => expect(element.textContent).toContain("Incident details"));
    expect(element.textContent).not.toContain("Incident summary");
    for (const loading of [true, false]) {
      Object.assign(context.plugins, { isLoading: () => loading, registrations: () => [] });
      invalidate();
      await waitFor(() =>
        expect(element.querySelector("[role=status]")?.textContent).toMatch(
          loading ? /Loading plugin view/u : /This view is unavailable/u,
        ),
      );
      expect(element.querySelector("[role=status]")?.textContent).toContain("Incident summary");
      expect(element.querySelector("strong")?.textContent).toBe("Incident");
    }
  });

  it("says that the gateway does not allow the interface of this plugin", () => {
    const { element, observers, context, invalidate } = mountInline();
    Object.assign(context.plugins, {
      registrations: () => [],
      errors: [{ pluginId: "review", message: "Off", code: "custom-plugin-ui-disabled" }],
    });
    invalidate();
    observers.near(element, true);
    expect(element.querySelector("app-plugin-ui-disabled")?.textContent).toContain(
      "Disabled by the Gateway configuration",
    );
  });

  it("exists only near the screen and keeps its height", async () => {
    const { element, observers, contexts, dispose, request, unmount } = mountInline();
    expect(element.getAttribute("aria-label")).toBe("Incident summary");
    expect(element.dataset["pluginInlineView"]).toBe("incident-call");
    expect(element.style.minHeight).toBe("160px");
    expect(contexts).toHaveLength(0);
    observers.near(element, false, true);
    await waitFor(() => expect(contexts).toHaveLength(1));
    expect(contexts[0]!.props).toEqual({
      payload: { incidentId: "INC-42" },
      toolCallId: "incident-call",
      toolName: "show_incident",
      sessionKey: "agent:main:incident",
      agentId: undefined,
    });
    expect(element.style.minHeight).toBe("");
    observers.height(element, 320);
    observers.near(element, false);
    await waitFor(() => expect(dispose).toHaveBeenCalledOnce());
    expect(element.style.minHeight).toBe("320px");
    expect(element.querySelector("openclaw-plugin-view")).toBeNull();
    await expect(contexts[0]!.host.request("fixture.hidden")).rejects.toThrow("view has ended");
    expect(request).not.toHaveBeenCalled();
    observers.height(element, 40);
    expect(element.style.minHeight).toBe("320px");
    observers.near(element, true);
    await waitFor(() => expect(contexts).toHaveLength(2));
    await expect(contexts[1]!.host.request("fixture.successor")).resolves.toEqual({ ok: true });
    unmount();
    await waitFor(() => expect(dispose).toHaveBeenCalledTimes(2));
    expect(observers.observed(element)).toBe(false);
  });

  it.each(["pane", "row"])("ends while the %s is hidden and starts again", async (hidden) => {
    const { element, observers, contexts, dispose, set, contentPresented } = mountInline();
    const present = (value: boolean) => {
      if (hidden === "pane") {
        set({ presented: value });
      } else {
        contentPresented.set(value);
        flush();
      }
    };
    observers.near(element, true);
    await waitFor(() => expect(contexts).toHaveLength(1));
    present(false);
    await waitFor(() => expect(dispose).toHaveBeenCalledOnce());
    expect(contexts[0]!.signal.aborted).toBe(true);
    present(true);
    await waitFor(() => expect(contexts).toHaveLength(2));
    expect(contexts[1]!.props).toEqual(contexts[0]!.props);
  });

  it("shows the review of a template without a plugin", async () => {
    await import("../../../pages/templates/creator/views/creator-placements");
    const { element, observers, mount, context } = mountInline({
      ...incident,
      pluginId: "openclaw",
      viewId: "template-review",
      toolName: "screen",
      payload: "not a review",
    });
    Object.assign(context, {
      gateway: createApplicationGateway().gateway,
      runtimeConfig: { state: {}, subscribe: () => () => {} },
    });
    observers.near(element, true);
    await waitFor(() =>
      expect(element.querySelector("app-template-creator-inline-review")).not.toBeNull(),
    );
    expect(mount).not.toHaveBeenCalled();
    expect(element.querySelector("openclaw-plugin-view")).toBeNull();
  });
});
