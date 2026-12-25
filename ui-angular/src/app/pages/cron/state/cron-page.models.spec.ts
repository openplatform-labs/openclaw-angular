import { invalidateChatMetadataStore } from "@ui/lib/chat/chat-metadata-cache.ts";
import {
  callsFor,
  catalogModel,
  createCronJob,
  cronRpc,
  mountCronPage,
  settle,
  waitFor,
} from "./testing/cron-fixture";

type Models = { models: ReturnType<typeof catalogModel>[]; refreshFailed?: boolean };

function mountWithModels(read: (params: unknown) => unknown) {
  const request = cronRpc({ "models.list": read });
  return { request, mounted: mountCronPage(request) };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("loads the catalog only for an open editor and retires it on close", async () => {
  const { request, mounted } = mountWithModels(() => ({ models: [catalogModel("editor")] }));
  const reads = () => callsFor(request, "models.list").length;
  await settle();
  mounted.gateway.emit("chat.metadata.changed");
  await settle();
  expect(reads()).toBe(0);
  expect(mounted.view.modelRead).toEqual({ phase: "idle", error: null });
  mounted.page.actions.onOpenCreate();
  await waitFor(() => expect(mounted.models).toEqual(["fixture/editor"]));
  await waitFor(() => expect(mounted.view.modelRead.phase).toBe("ready"));
  expect(reads()).toBe(1);
  expect(mounted.channels.refresh).toHaveBeenCalledOnce();
  expect(mounted.ensureConfig).toHaveBeenCalled();
  mounted.page.actions.onClosePanel();
  await settle();
  mounted.gateway.emit("chat.metadata.changed");
  await settle();
  expect(reads()).toBe(1);
  mounted.page.actions.onOpenCreate();
  await waitFor(() => expect(reads()).toBe(2));
});

it("clears a failed refresh during retry without touching the draft", async () => {
  const failed = Promise.withResolvers<Models>();
  const retry = Promise.withResolvers<Models>();
  const read = vi
    .fn<() => unknown>(() => retry.promise)
    .mockReturnValueOnce({ models: [catalogModel("initial")] })
    .mockReturnValueOnce(failed.promise);
  const { mounted } = mountWithModels(read);
  mounted.page.actions.onOpenCreate({ payloadText: "Draft" });
  await waitFor(() => expect(mounted.models).toEqual(["fixture/initial"]));
  invalidateChatMetadataStore(mounted.client);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  failed.reject(new Error("Catalog refresh unavailable"));
  await waitFor(() =>
    expect(mounted.view.modelRead).toEqual({
      phase: "failed",
      error: "Catalog refresh unavailable",
    }),
  );
  invalidateChatMetadataStore(mounted.client);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
  expect(mounted.view.modelRead).toEqual({ phase: "loading", error: null });
  expect(mounted.models).toEqual(["fixture/initial"]);
  retry.resolve({ models: [catalogModel("updated")] });
  await waitFor(() => expect(mounted.models).toEqual(["fixture/updated"]));
  expect(mounted.view.form.payloadText).toBe("Draft");
});

it.each(["agent", "connection", "connection loss", "panel close", "destroy"])(
  "drops a pending catalog error after a change of %s",
  async (change) => {
    const late = Promise.withResolvers<Models>();
    const read = vi
      .fn<() => unknown>(() => ({ models: [catalogModel("current")] }))
      .mockReturnValueOnce({ models: [catalogModel("initial")] })
      .mockReturnValueOnce(late.promise);
    const { mounted } = mountWithModels(read);
    mounted.page.actions.onOpenCreate();
    await waitFor(() => expect(mounted.models).toEqual(["fixture/initial"]));
    mounted.gateway.emit("config.changed");
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    if (change === "agent") {
      mounted.agentSelection.set("writer");
    } else if (change === "connection") {
      mounted.gateway.publish({ phase: "reconnecting" });
      mounted.gateway.publish({ phase: "connected" });
    } else if (change === "connection loss") {
      mounted.gateway.publish({ phase: "reconnecting" });
    } else if (change === "panel close") {
      mounted.page.actions.onClosePanel();
    } else {
      mounted.destroy();
    }
    late.reject(new Error("Retired catalog error"));
    await settle();
    expect(mounted.view.modelRead.error).toBeNull();
    if (change === "connection") {
      await waitFor(() => expect(mounted.models).toEqual(["fixture/current"]));
    }
  },
);

it("follows the draft's agent and ignores an earlier agent's answer", async () => {
  const main = Promise.withResolvers<Models>();
  const read = vi.fn((params: unknown) =>
    (params as { agentId: string }).agentId === "main"
      ? main.promise
      : { models: [catalogModel("writer")] },
  );
  const { mounted } = mountWithModels(read);
  mounted.page.actions.onOpenCreate();
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  mounted.page.actions.onFormChange({ agentId: "writer" });
  await waitFor(() => expect(mounted.models).toEqual(["fixture/writer"]));
  main.resolve({ models: [catalogModel("late")] });
  await settle();
  expect(mounted.models).toEqual(["fixture/writer"]);
});

it("blocks an incompatible model pair at submit, then saves after a repair", async () => {
  const model = { ...catalogModel("deep"), thinkingLevels: [{ id: "off", label: "Off" }] };
  const request = cronRpc({
    "models.list": () => ({ models: [model] }),
    "cron.add": () => ({ id: "created" }),
  });
  const mounted = mountCronPage(request);
  mounted.page.actions.onOpenCreate({ name: "Think", payloadText: "Think" });
  await waitFor(() => expect(mounted.models).toEqual(["fixture/deep"]));
  mounted.page.actions.onFormChange({ payloadModel: "fixture/deep", payloadThinking: "medium" });
  expect(mounted.view.canSubmit).toBe(false);
  mounted.page.actions.onSubmit();
  await settle();
  expect(callsFor(request, "cron.add")).toHaveLength(0);
  mounted.page.actions.onFormChange({ payloadThinking: "off" });
  expect(mounted.view.canSubmit).toBe(true);
  mounted.page.actions.onSubmit();
  await waitFor(() => expect(callsFor(request, "cron.add")).toHaveLength(1));
});

it("keeps a saved model the catalog does not list", async () => {
  const job = createCronJob("legacy", {
    configRevision: "legacy",
    sessionTarget: "isolated",
    payload: { kind: "agentTurn", message: "Keep", model: "legacy/old", thinking: "turbo" },
  });
  const request = cronRpc({
    "models.list": () => ({ models: [catalogModel("current")] }),
    "cron.get": () => job,
    "cron.update": () => job,
  });
  const mounted = mountCronPage(request);
  mounted.page.selectJob(job, null, true);
  await waitFor(() => expect(mounted.models).toEqual(["fixture/current"]));
  mounted.page.actions.onFormChange({ name: "Renamed" });
  mounted.page.actions.onSubmit();
  await waitFor(() =>
    expect(callsFor(request, "cron.update")[0]?.[1]).toMatchObject({
      patch: { payload: { model: "legacy/old", thinking: "turbo" } },
    }),
  );
});

it("saves an unrelated edit of a job whose saved model pair is no longer offered", async () => {
  const job = createCronJob("legacy", {
    configRevision: "legacy",
    sessionTarget: "isolated",
    payload: { kind: "agentTurn", message: "Keep", model: "fixture/deep", thinking: "medium" },
  });
  const model = { ...catalogModel("deep"), thinkingLevels: [{ id: "off", label: "Off" }] };
  const request = cronRpc({
    "models.list": () => ({ models: [model] }),
    "cron.get": () => job,
    "cron.update": () => job,
  });
  const mounted = mountCronPage(request);
  mounted.page.selectJob(job, null, true);
  await waitFor(() => expect(mounted.models).toEqual(["fixture/deep"]));
  mounted.page.actions.onFormChange({ name: "Renamed" });
  expect(mounted.view.canSubmit).toBe(true);
  mounted.page.actions.onFormChange({ payloadThinking: "high" });
  expect(mounted.view.canSubmit).toBe(false);
  mounted.page.actions.onFormChange({ payloadThinking: "medium" });
  mounted.page.actions.onSubmit();
  await waitFor(() =>
    expect(callsFor(request, "cron.update")[0]?.[1]).toMatchObject({ patch: { name: "Renamed" } }),
  );
});

it("reports a failed catalog only while it has no models to offer", async () => {
  let answer: Models = { models: [catalogModel("current")] };
  const { mounted } = mountWithModels(() => answer);
  const publish = (next: Models) => {
    answer = next;
    mounted.gateway.emit("chat.metadata.changed");
  };
  mounted.page.actions.onOpenCreate();
  await waitFor(() => expect(mounted.models).toEqual(["fixture/current"]));
  publish({ models: [catalogModel("current"), catalogModel("retained")], refreshFailed: true });
  await waitFor(() => expect(mounted.models).toEqual(["fixture/current", "fixture/retained"]));
  await waitFor(() => expect(mounted.view.modelRead).toEqual({ phase: "ready", error: null }));
  expect(mounted.view.error).toBeNull();
  publish({ models: [], refreshFailed: true });
  await waitFor(() => expect(mounted.view.modelRead.phase).toBe("failed"));
  expect(mounted.view.modelRead.error).toBeTruthy();
  expect(mounted.models).toEqual([]);
  publish({ models: [] });
  await waitFor(() => expect(mounted.view.modelRead).toEqual({ phase: "ready", error: null }));
});

it("ignores the sidebar's agent while the page shows all agents", async () => {
  const read = vi.fn((params: unknown) => ({
    models: [catalogModel((params as { agentId: string }).agentId)],
  }));
  const request = cronRpc({ "models.list": read });
  const mounted = mountCronPage(request, { scopeId: null });
  mounted.page.actions.onOpenCreate({ payloadText: "Retain this draft" });
  await waitFor(() => expect(mounted.models).toEqual(["fixture/main"]));
  const { cron } = mounted;
  mounted.agentSelection.select("writer");
  await settle();
  expect(read).toHaveBeenCalledOnce();
  expect(mounted.models).toEqual(["fixture/main"]);
  mounted.page.actions.onFormChange({ agentId: "writer" });
  await waitFor(() => expect(mounted.models).toEqual(["fixture/writer"]));
  expect(mounted.cron).toBe(cron);
  expect(read.mock.calls.map(([params]) => params)).toEqual([
    { agentId: "main", view: "configured" },
    { agentId: "writer", view: "configured" },
  ]);
});
