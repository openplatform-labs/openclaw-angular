import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ChatItem } from "@ui/lib/chat/chat-types.ts";
import { createViewRuntime, recordReplacement } from "@ui/plugins/control-ui-view.test-support.ts";
import { afterEach, expect, it, vi } from "vitest";
import { waitFor } from "../../../chat/tools/cards/testing/settle";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { provideContext } from "../testing/plugin-host";
import { PluginNotice } from "./plugin-notice";
import { RunFailureFeedback } from "./run-failure-feedback";

@Component({
  imports: [PluginNotice],
  template: `
    <ng-template #plain><span class="plain">Checkpoint saved</span></ng-template>
    <app-plugin-notice
      [item]="item"
      agentId="main"
      [sessionKey]="sessionKey()"
      [presented]="presented()"
      [fallback]="plain"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly sessionKey = input<string>();
  readonly presented = input<boolean>();
  readonly item: Extract<ChatItem, { kind: "notice" }> = {
    kind: "notice",
    key: "receipt",
    text: "Checkpoint saved",
    timestamp: 1,
    pluginNotice: {
      pluginId: "review",
      type: "checkpoint",
      version: 1,
      messageId: "notice-42",
      data: { recordId: "42", agentId: "not-the-viewed-agent" },
    },
  };
}

afterEach(() => document.body.replaceChildren());

it("opens the view of a notice on demand and ends it on closing or lost admission", async () => {
  const detail = recordReplacement("workspace", "Checkpoint detail");
  const { context, invalidate } = createViewRuntime(detail.view, { key: "review/checkpoint@1" });
  const registration = context.plugins.selectedReplacement("workspace");
  let admitted = true;
  Object.assign(context.plugins, {
    registrations: (kind: string) => (admitted && kind === "noticeViews" ? [registration] : []),
  });
  provideContext(context);
  const { host, set } = mountView(Host, {
    sessionKey: "agent:main:release",
    presented: undefined,
  });
  const details = () => host.querySelector("details")!;
  const toggle = (open: boolean) => {
    details().open = open;
    details().dispatchEvent(new Event("toggle"));
  };
  expect(details().dataset).toMatchObject({ chatRowKey: "receipt", ts: "1" });
  expect(detail.mount).not.toHaveBeenCalled();
  toggle(true);
  await waitFor(() => expect(host.textContent).toContain("Checkpoint detail"));
  expect(detail.contexts[0]?.props).toEqual({
    agentId: "main",
    sessionKey: "agent:main:release",
    messageId: "notice-42",
    noticeType: "checkpoint",
    data: { recordId: "42", agentId: "not-the-viewed-agent" },
  });
  toggle(false);
  await waitFor(() => expect(detail.dispose).toHaveBeenCalledTimes(1));
  expect(detail.contexts[0]?.signal.aborted).toBe(true);
  toggle(true);
  await waitFor(() => expect(detail.mount).toHaveBeenCalledTimes(2));

  const opened = details();
  set({ sessionKey: "agent:main:next" });
  await waitFor(() => expect(detail.dispose).toHaveBeenCalledTimes(2));
  expect(details()).not.toBe(opened);
  expect(details().open).toBe(false);
  toggle(true);
  await waitFor(() => expect(detail.mount).toHaveBeenCalledTimes(3));

  admitted = false;
  invalidate();
  await waitFor(() => expect(detail.dispose).toHaveBeenCalledTimes(3));
  expect(detail.contexts[2]?.signal.aborted).toBe(true);
  expect(host.querySelector("details")).toBeNull();
  expect(host.querySelector(".plain")).not.toBeNull();
  admitted = true;
  invalidate();
  await waitFor(() => expect(host.querySelector("details")).not.toBeNull());
  set({ presented: false });
  expect(host.querySelector("details")).toBeNull();
});

it("shows what a plugin asks below a failed run", async () => {
  const mount = vi.fn((container: HTMLElement) => {
    container.textContent = "Did this help?";
  });
  const { context, select } = createViewRuntime();
  provideContext(context);
  const feedback = { sessionKey: "agent:main:main", agentId: "main", runId: "run-1" };
  const { host } = mountView(RunFailureFeedback, { feedback });
  expect(host.textContent?.trim()).toBe("");
  select({ id: "f", label: "Feedback", surface: "run-failure-feedback", mount });
  await waitFor(() => expect(host.textContent).toContain("Did this help?"));
  expect(mount.mock.calls[0]).toMatchObject([{}, { props: feedback }]);
});
