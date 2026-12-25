import type { SessionsProcessesListResult } from "@openclaw/gateway-protocol/schema/session-processes";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { flush } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { ChatDetailsSession } from "../shell/chat-details-session";
import { detailsProps } from "../shell/testing/details-fixture";
import { ChatProcessesPanel } from "./chat-processes-panel";
import { advance, connectBackground, recordOf } from "./testing/background-fixture";

/** Port of ui/src/pages/chat/components/chat-processes-panel.test.ts. */
type Process = SessionsProcessesListResult["processes"][number];

const PARENT = "agent:main:parent";
const mainRead = ["sessions.processes.list", { key: PARENT, agentId: "main" }];
const workerRead = ["sessions.processes.list", { key: "global", agentId: "worker" }];
const completeList = { sessionId: "parent-session", truncated: false };
const deferred = <T>() => Promise.withResolvers<T>();

const process = (overrides: Partial<Process> = {}): Process => ({
  processId: "build",
  instanceId: "build-instance",
  name: "Build app",
  status: "running",
  startedAt: 1,
  tail: "Compiling",
  truncated: false,
  canStop: false,
  ...overrides,
});

function mountProcesses(
  request: GatewayRequestHandler,
  methods = ["sessions.processes.list", "sessions.processes.stop"],
) {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  const connection = connectBackground(request, methods);
  return {
    connection,
    changed: (sessionKey = PARENT) =>
      connection.publishEvent("sessions.processes.changed", { sessionKey, agentId: "main" }),
    mountPanel(inputs: { sessionKey?: string; mobile?: boolean } = {}) {
      const view = mountView(ChatProcessesPanel, {
        sessionKey: PARENT,
        agentId: "main",
        presented: true,
        mobile: false,
        ...inputs,
      });
      return {
        ...view,
        panel: view.host,
        find: <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
          view.host.querySelector<T>(selector),
      };
    },
    mountDetails(sessionKey = PARENT, desktop = true) {
      const props = (patch: object = {}) =>
        detailsProps({
          sessionKey,
          selectedSession: undefined,
          onOpenProcesses: () => undefined,
          ...patch,
        });
      const view = mountView(ChatDetailsSession, { props: props(), desktop, presented: true });
      return { ...view, props, details: view.host };
    },
  };
}

const click = (element: HTMLElement | null) => {
  expect(element).not.toBeNull();
  element!.click();
  flush();
};
const labeled = (root: ParentNode, label: string) =>
  root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

it.each([false, true])("distinguishes retired vs unlisted (truncated: %s)", async (truncated) => {
  let result: SessionsProcessesListResult = { ...completeList, processes: [process()] };
  const refresh = deferred<SessionsProcessesListResult>();
  let holdRefresh = false;
  const { changed, mountPanel } = mountProcesses(() => (holdRefresh ? refresh.promise : result));
  onTestFinished(() => refresh.resolve(result));
  const { panel, find } = mountPanel();
  await advance();
  click(find(".chat-processes__open"));
  expect(panel.textContent).toContain("Compiling");
  result = { ...result, processes: [{ ...result.processes[0]!, tail: "" }] };
  changed();
  await advance();
  expect(find(".chat-processes__output-empty")?.textContent).toContain("No output yet");
  expect(find(".chat-processes__output-empty svg")).not.toBeNull();
  result = { ...completeList, processes: [], truncated };
  changed();
  await advance();
  expect(panel.textContent).toContain(truncated ? "current list" : "no longer retained");
  if (truncated) {
    expect(panel.textContent).not.toContain("no longer retained");
  }
  const empty = find(".chat-processes__detail .chat-processes__empty");
  expect(empty).not.toBeNull();
  holdRefresh = true;
  changed();
  await advance();
  expect(find(".chat-processes__detail .chat-processes__empty")).toBe(empty);
  expect(find('[aria-label="Loading…"]')).toBeNull();
  refresh.resolve(result);
  await advance();
  click(labeled(panel, "Back to processes"));
  expect(find(".chat-processes__list")?.textContent).toContain("No processes");
  expect(find(".chat-processes__list app-panel-empty-state svg")).not.toBeNull();
});

it.each([false, true])(
  "retains an accepted empty process list during event refresh (mobile: %s)",
  async (mobile) => {
    const initial = deferred<SessionsProcessesListResult>();
    const refreshed = deferred<SessionsProcessesListResult>();
    const replacement = deferred<SessionsProcessesListResult>();
    const result = { ...completeList, processes: [] };
    const request = vi
      .fn<GatewayRequestHandler>()
      .mockReturnValueOnce(initial.promise)
      .mockReturnValueOnce(refreshed.promise)
      .mockReturnValueOnce(replacement.promise);
    const { changed, mountPanel } = mountProcesses(request);
    const { find, set } = mountPanel({ mobile });
    onTestFinished(() => {
      initial.resolve(result);
      refreshed.resolve(result);
      replacement.resolve(result);
    });
    await advance();
    expect(find('[aria-label="Loading…"]')).not.toBeNull();
    expect(find("app-panel-empty-state")).toBeNull();
    initial.resolve(result);
    await advance();
    const empty = find("app-panel-empty-state");
    expect(empty).not.toBeNull();
    changed();
    await advance();
    expect(request.mock.calls).toEqual([mainRead, mainRead]);
    expect(find('[aria-busy="true"]')).not.toBeNull();
    expect(find("app-panel-empty-state")).toBe(empty);
    expect(find('[aria-label="Loading…"]')).toBeNull();
    refreshed.resolve(result);
    await advance();
    expect(find("app-panel-empty-state")).toBe(empty);
    set({ sessionKey: "agent:main:replacement" });
    await advance();
    expect(find("app-panel-empty-state")).toBeNull();
    expect(find('[aria-label="Loading…"]')).not.toBeNull();
  },
);

it("keeps Stop separate from opening output and restores list focus after returning", async () => {
  const stopped = deferred<{ requested: boolean }>();
  let result: SessionsProcessesListResult = {
    ...completeList,
    processes: [process({ tail: "Compiling\nReady", canStop: true })],
  };
  const request = vi.fn((method: string) =>
    method === "sessions.processes.stop" ? stopped.promise : result,
  );
  const { changed, mountPanel } = mountProcesses(request);
  const { panel, find } = mountPanel({ mobile: true });
  await advance();
  const list = find<HTMLDivElement>(".chat-processes__list")!;
  list.scrollTop = 55;
  const opener = labeled(panel, "Build app")!;
  const stop = labeled(panel, "Stop Build app")!;
  click(stop);
  expect(request).toHaveBeenCalledWith("sessions.processes.stop", {
    key: PARENT,
    agentId: "main",
    sessionId: "parent-session",
    processId: "build",
    instanceId: "build-instance",
  });
  expect(stop.disabled).toBe(true);
  expect(list.hidden).toBe(false);
  await advance();
  expect(opener.isConnected).toBe(true);
  expect(labeled(panel, "Build app")).toBe(opener);
  click(opener);
  expect(find("pre")?.textContent).toBe("Compiling\nReady");
  const detailStop = labeled(find(".chat-processes__detail")!, "Stop Build app")!;
  expect(detailStop.disabled).toBe(true);
  stopped.resolve({ requested: true });
  await advance();
  expect(detailStop.disabled).toBe(true);
  result = {
    ...result,
    processes: [{ ...result.processes[0]!, status: "killed", endedAt: 5000, canStop: false }],
  };
  changed();
  await advance();
  expect(labeled(find(".chat-processes__detail")!, "Stop Build app")).toBeNull();
  click(labeled(panel, "Back to processes"));
  expect(list.hidden).toBe(false);
  expect(list.scrollTop).toBe(55);
  expect(document.activeElement).toBe(list);
  expect(
    request.mock.calls.filter(([method]) => method === "sessions.processes.stop"),
  ).toHaveLength(1);
});

it("retires stop authority immediately and reads the complete replacement scope", async () => {
  const request = vi.fn<GatewayRequestHandler>((method, params) => {
    if (method === "sessions.processes.stop") {
      return { requested: true };
    }
    const other = recordOf(params)["key"] === "global";
    return {
      ...completeList,
      sessionId: other ? "worker-session" : "parent-session",
      processes: other ? [] : [process({ canStop: true })],
    };
  });
  const { mountPanel } = mountProcesses(request);
  const { find, set } = mountPanel();
  await advance();
  const stop = find(".chat-processes__stop")!;
  expect(stop.disabled).toBe(false);
  set({ sessionKey: "global", agentId: "worker" });
  stop.click();
  expect(request.mock.calls.filter(([method]) => method === "sessions.processes.stop")).toEqual([]);
  await advance();
  expect(request.mock.calls).toEqual([mainRead, workerRead]);
});

it("keeps details process observation through refreshes and follows its presented scope", async () => {
  const request = vi.fn<GatewayRequestHandler>((method, params) => {
    expect(method).toBe("sessions.processes.list");
    const { key, agentId } = recordOf(params);
    return {
      ...completeList,
      sessionId: key === "global" ? "worker-session" : "parent-session",
      processes: [process({ name: agentId === "worker" ? "Worker build" : "Main build" })],
    };
  });
  const { mountDetails } = mountProcesses(request, ["sessions.processes.list"]);
  const { details, set, props } = mountDetails(PARENT, false);
  const row = () => details.querySelector(".chat-details__process");
  await advance();
  const first = row();
  expect(first?.textContent).toContain("Main build");
  expect(request.mock.calls).toEqual([mainRead]);

  set({ props: props({ messages: [] }) });
  await advance();
  expect(row()).toBe(first);
  expect(request).toHaveBeenCalledOnce();

  const worker = { sessionKey: "global", currentAgentId: "worker" };
  set({ props: props(worker) });
  await advance();
  expect(request.mock.calls).toEqual([mainRead, workerRead]);
  expect(row()?.textContent).toContain("Worker build");

  set({ presented: false, props: props() });
  await advance(5_000);
  expect(request).toHaveBeenCalledTimes(2);

  set({ presented: true });
  await advance();
  expect(request.mock.calls).toEqual([mainRead, workerRead, mainRead]);
  expect(row()?.textContent).toContain("Main build");
});

it.each(["empty", "populated", "focus moved"] as const)(
  "keeps keyboard focus through repeated list reads (%s)",
  async (outcome) => {
    const rejected = deferred<SessionsProcessesListResult>();
    const recovered = deferred<SessionsProcessesListResult>();
    const request = vi
      .fn<GatewayRequestHandler>()
      .mockRejectedValueOnce(new Error("Initial read failed"))
      .mockReturnValueOnce(rejected.promise)
      .mockReturnValueOnce(recovered.promise);
    const { mountPanel } = mountProcesses(request);
    const { panel, find } = mountPanel();
    const elsewhere = document.createElement("button");
    document.body.append(elsewhere);
    onTestFinished(() => elsewhere.remove());

    await advance();
    const retry = () => find(".chat-processes__error button")!;
    retry().focus();
    click(retry());
    await advance();
    expect(find('[aria-busy="true"]')).not.toBeNull();
    expect(panel.contains(document.activeElement)).toBe(true);

    rejected.reject(new Error("Retry failed"));
    await advance();
    expect(find('[role="alert"]')?.textContent).toContain("Retry failed");
    expect(document.activeElement).toBe(retry());

    click(retry());
    await advance();
    if (outcome === "focus moved") {
      elsewhere.focus();
    }
    recovered.resolve({ ...completeList, processes: outcome === "empty" ? [] : [process()] });
    await advance();
    expect(retry()).toBeNull();
    expect(panel.textContent).toContain(outcome === "empty" ? "No processes" : "Build app");
    expect(document.activeElement).toBe(
      outcome === "focus moved" ? elsewhere : find(".chat-processes__list"),
    );
    expect(request.mock.calls).toEqual([mainRead, mainRead, mainRead]);
  },
);

it("keeps the full panel read-error flow while compact Details retains its shared rows", async () => {
  const result = { ...completeList, processes: [process()] };
  const retry = deferred<SessionsProcessesListResult>();
  const request = vi
    .fn<GatewayRequestHandler>()
    .mockResolvedValueOnce(result)
    .mockRejectedValueOnce(new Error("Worker reconnecting"))
    .mockReturnValueOnce(retry.promise);
  const { changed, mountDetails, mountPanel } = mountProcesses(request);
  const { panel, find } = mountPanel();
  const { details } = mountDetails();
  await advance();
  expect(request).toHaveBeenCalledOnce();
  expect(panel.textContent).toContain("Build app");
  expect(details.textContent).toContain("Build app");
  changed();
  await advance();
  expect(panel.textContent).not.toContain("Build app");
  expect(find('[role="alert"]')?.textContent).toContain("Worker reconnecting");
  expect(details.textContent).toContain("Build app");
  expect(details.textContent).not.toContain("Worker reconnecting");
  click(find(".chat-processes__error button"));
  await advance();
  expect(find('[role="alert"]')).toBeNull();
  expect(panel.textContent).not.toContain("Build app");
  expect(find('[role="status"]')?.getAttribute("aria-label")).toBe("Loading…");
  expect(find(".chat-processes__list")?.getAttribute("aria-busy")).toBe("true");
  expect(details.querySelector(".chat-details-processes")?.getAttribute("aria-busy")).toBe("true");
  expect(details.textContent).toContain("Build app");
  retry.resolve(result);
  await advance();
  expect(panel.textContent).toContain("Build app");
  expect(details.textContent).toContain("Build app");
  const opener = find(".chat-processes__open")!;
  click(opener);
  expect(find("pre")?.textContent).toBe("Compiling");
  click(labeled(panel, "Back to processes"));
  expect(document.activeElement).toBe(opener);
  expect(request).toHaveBeenCalledTimes(3);
});

it("keeps a shared held read and Stop alive when one presentation moves away", async () => {
  const first = deferred<SessionsProcessesListResult>();
  const stopped = deferred<{ requested: boolean }>();
  const result = { ...completeList, processes: [process({ canStop: true })] };
  const request = vi.fn<GatewayRequestHandler>((method, params) => {
    if (method === "sessions.processes.stop") {
      return stopped.promise;
    }
    return recordOf(params)["key"] === "global"
      ? { ...completeList, processes: [process({ name: "Worker build" })] }
      : first.promise;
  });
  const lists = () => request.mock.calls.filter(([method]) => method === "sessions.processes.list");
  const { mountDetails, mountPanel } = mountProcesses(request);
  const { panel, find, set } = mountPanel();
  const { details } = mountDetails();
  const detailsStop = () =>
    details.querySelector<HTMLButtonElement>(".chat-details-processes__stop")!;
  const worker = { sessionKey: "global", agentId: "worker" };
  await advance();
  expect(find(".chat-processes__list")?.getAttribute("aria-busy")).toBe("true");
  expect(request).toHaveBeenCalledOnce();
  set(worker);
  await advance();
  expect(panel.textContent).toContain("Worker build");
  expect(details.textContent).not.toContain("Build app");
  first.resolve(result);
  await advance();
  expect(details.textContent).toContain("Build app");
  expect(lists()).toEqual([mainRead, workerRead]);
  set({ sessionKey: PARENT, agentId: "main" });
  await advance();
  click(find(".chat-processes__stop"));
  await advance();
  expect(detailsStop().disabled).toBe(true);
  set(worker);
  await advance();
  expect(panel.textContent).toContain("Worker build");
  expect(details.textContent).toContain("Build app");
  expect(detailsStop().disabled).toBe(true);
  expect(lists()).toEqual([mainRead, workerRead, workerRead]);
  stopped.resolve({ requested: false });
  await advance();
  expect(find('[role="alert"]')).toBeNull();
  expect(detailsStop().disabled).toBe(false);
});

it("retires a held Stop before a same-session replacement connection renders", async () => {
  const oldStop = deferred<{ requested: boolean }>();
  const nextStop = deferred<{ requested: boolean }>();
  const request = vi.fn((method: string) =>
    method === "sessions.processes.stop"
      ? oldStop.promise
      : { ...completeList, processes: [process({ canStop: true })] },
  );
  const { connection, mountPanel } = mountProcesses(request);
  const { panel, find } = mountPanel();
  await advance();
  click(find(".chat-processes__stop"));
  await advance();
  const replacement = vi.fn((method: string) =>
    method === "sessions.processes.stop"
      ? nextStop.promise
      : { ...completeList, processes: [process({ name: "Replacement build", canStop: true })] },
  );
  connection.publish({ client: createTestGatewayClient(replacement) });
  await advance();
  expect(panel.textContent).toContain("Replacement build");
  const stop = () => find(".chat-processes__stop")!;
  expect(stop().disabled).toBe(false);
  click(stop());
  await advance();
  expect(stop().disabled).toBe(true);
  oldStop.resolve({ requested: false });
  await advance();
  expect(stop().disabled).toBe(true);
  expect(find('[role="alert"]')).toBeNull();
  nextStop.resolve({ requested: false });
  await advance();
  expect(stop().disabled).toBe(false);
  expect(find('[role="alert"]')).not.toBeNull();
  const stops = (calls: unknown[][]) =>
    calls.filter(([method]) => method === "sessions.processes.stop");
  expect(stops(request.mock.calls)).toHaveLength(1);
  expect(stops(replacement.mock.calls)).toHaveLength(1);
});

it("keeps history in the panel and recovers legacy Details after access denial", async () => {
  const result = {
    ...completeList,
    processes: [
      process({ name: "Live watch", processId: "watch", instanceId: "watch-1", canStop: true }),
      process({ name: "Completed build", status: "completed", canStop: false, endedAt: 2 }),
    ],
  };
  let denied = false;
  const { changed, mountDetails, mountPanel } = mountProcesses(() => {
    if (denied) {
      throw new GatewayProtocolRequestError({
        code: "FORBIDDEN",
        message: "Process access removed",
      });
    }
    return result;
  });
  const sessionKey = "agent:main:preview";
  const { panel, find } = mountPanel({ sessionKey });
  const { details } = mountDetails(sessionKey, false);
  await advance();
  expect(details.querySelector('[data-process-id="build"]')).toBeNull();
  expect(details.textContent).toContain("Live watch");
  click(find(".chat-processes__finished-toggle"));
  await advance();
  expect(panel.textContent).toContain("Completed build");
  denied = true;
  changed(sessionKey);
  await advance();
  expect(details.querySelector('[role="alert"]')?.textContent).toContain("Process access removed");
  expect(details.querySelector("[data-process-id]")).toBeNull();
  denied = false;
  click(details.querySelector<HTMLButtonElement>(".chat-summary__automation-retry"));
  await advance();
  expect(details.querySelector('[role="alert"]')).toBeNull();
  expect(details.textContent).toContain("Live watch");
});

it("recovers Details when a session change arrives before an access denial settles", async () => {
  const denied = deferred<SessionsProcessesListResult>();
  const current = deferred<SessionsProcessesListResult>();
  const message = "Session process access changed; refresh the conversation.";
  const request = vi
    .fn<GatewayRequestHandler>()
    .mockResolvedValueOnce({ ...completeList, processes: [process()] })
    .mockReturnValueOnce(denied.promise)
    .mockReturnValueOnce(current.promise);
  const { connection, mountDetails, mountPanel } = mountProcesses(request);
  const { panel } = mountPanel();
  const { details } = mountDetails();
  await advance();
  expect(details.textContent).toContain("Build app");

  const sharingChanged = () =>
    connection.publishEvent("sessions.changed", {
      reason: "sharing",
      sessionKey: PARENT,
      agentId: "main",
    });
  sharingChanged();
  expect(request).toHaveBeenCalledTimes(2);
  sharingChanged();
  sharingChanged();
  denied.reject(new GatewayProtocolRequestError({ code: "FORBIDDEN", message }));
  await advance();
  expect(details.textContent).toContain(message);
  expect(details.textContent).not.toContain("Build app");
  expect(request.mock.calls).toEqual([mainRead, mainRead, mainRead]);

  current.resolve({ ...completeList, processes: [process({ name: "Current build" })] });
  await advance();
  expect(details.querySelector('[role="alert"]')).toBeNull();
  expect(details.textContent).toContain("Current build");
  expect(panel.textContent).toContain("Current build");
});
