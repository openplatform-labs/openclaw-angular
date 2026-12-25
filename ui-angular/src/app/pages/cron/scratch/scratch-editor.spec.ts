import { signal } from "@angular/core";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import type { CronScratchGetResult } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import {
  createCronGateway,
  cronClient,
  operatorHello,
  settle,
  type RequestStub,
} from "../state/testing/cron-fixture";
import { createCronScratchEditor } from "./scratch-editor";

const notes = (
  content: string | null,
  currentRevision: number,
  maxBytes = 262_144,
): CronScratchGetResult => ({
  scratch: content === null ? null : { content, revision: currentRevision, updatedAtMs: 1 },
  currentRevision,
  maxBytes,
});
const stub = () => vi.fn<RequestStub>();
const unavailable = () =>
  new GatewayRequestError({ code: "UNAVAILABLE", message: "Synthetic request unavailable" });

async function mount(request: RequestStub) {
  const gateway = createCronGateway(cronClient(request));
  const jobId = signal("ordinary-job");
  const source = signal<ApplicationGateway | null>(gateway.gateway);
  const injector = createPageInjector();
  const editor = injector.runInContext(() => createCronScratchEditor({ jobId, gateway: source }));
  await settle();
  return { editor, gateway, jobId, source, destroy: () => injector.destroy() };
}

async function mountLoaded(request: RequestStub, draft?: string) {
  const mounted = await mount(request);
  await mounted.editor.load();
  if (draft !== undefined) {
    mounted.editor.setDraft(draft);
  }
  return mounted;
}

it("loads on demand and allows one read at a time", async () => {
  const pending = Promise.withResolvers<CronScratchGetResult>();
  const request = vi.fn<RequestStub>(() => pending.promise);
  const { editor } = await mount(request);
  expect(request).not.toHaveBeenCalled();
  expect(editor.available()).toBe(true);
  expect(editor.canLoad()).toBe(true);
  const load = editor.load();
  void editor.load();
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0]).toEqual(["cron.scratch.get", { id: "ordinary-job" }]);
  expect([editor.pending(), editor.canLoad()]).toEqual(["load", false]);
  pending.resolve(notes("Saved notes", 1));
  await load;
  expect(editor.draft()).toBe("Saved notes");
  expect(editor.snapshot()).toEqual({ exists: true, currentRevision: 1, maxBytes: 262_144 });
  expect(editor.canLoad()).toBe(true);
});

it.each([
  { operation: "save" as const, guidance: "OpenClaw couldn’t confirm the save." },
  { operation: "reload" as const, guidance: "Couldn’t reload scratch." },
])("keeps the draft through a failed $operation and clears the failure on retry", async (row) => {
  const pending = Promise.withResolvers<unknown>();
  const retry = Promise.withResolvers<unknown>();
  const request = stub()
    .mockReturnValueOnce(notes("Saved notes", 1))
    .mockReturnValueOnce(pending.promise)
    .mockReturnValueOnce(retry.promise);
  const { editor } = await mountLoaded(request, "Draft notes");
  const act = row.operation === "save" ? editor.save : editor.load;
  const first = act();
  expect(editor.pending()).toBe(row.operation);
  expect([editor.canEdit(), editor.canSave(), editor.canRemove()]).toEqual([false, false, false]);
  editor.setDraft("Typed while pending");
  expect(editor.draft()).toBe("Draft notes");
  pending.reject(unavailable());
  await first;
  expect(editor.failure()?.message).toContain(row.guidance);
  expect(editor.failure()?.details).toContain("Synthetic request unavailable");
  expect(editor.draft()).toBe("Draft notes");
  const second = act();
  expect(editor.failure()).toBeNull();
  void editor.load();
  expect(request).toHaveBeenCalledTimes(3);
  const saved = row.operation === "save";
  const content = saved ? "Draft notes" : "Updated notes";
  retry.resolve(saved ? { ok: true, ...notes(content, 2) } : notes(content, 2));
  await second;
  expect(editor.draft()).toBe(content);
  expect(editor.message()).toBe(saved ? "Scratch saved." : "");
});

it("shows the access message of a denied request without further guidance", async () => {
  const request = stub().mockRejectedValueOnce(
    new GatewayRequestError({
      code: "FORBIDDEN",
      message: "permission denied",
      details: {
        code: "MISSING_SCOPE",
        missingScope: "operator.admin",
        requiredScopes: ["operator.admin"],
      },
    }),
  );
  const { editor } = await mountLoaded(request);
  expect(editor.failure()).toEqual({
    message: "Couldn’t complete this request. Ask an admin to grant admin access.",
    details: null,
  });
});

it("keeps a conflicting draft until reload and tells empty notes from none", async () => {
  const request = stub()
    .mockReturnValueOnce(notes("Original notes", 4))
    .mockReturnValueOnce({ ok: false, reason: "revision-conflict", currentRevision: 5 })
    .mockReturnValueOnce(notes("Other writer's notes", 5))
    .mockReturnValueOnce({ ok: true, ...notes("", 6) })
    .mockReturnValueOnce({ ok: true, ...notes(null, 7) });
  const { editor } = await mountLoaded(request, "My draft");
  const lastWrite = () => request.mock.calls.at(-1);
  await editor.save();
  expect(lastWrite()).toEqual([
    "cron.scratch.set",
    { id: "ordinary-job", content: "My draft", expectedRevision: 4 },
  ]);
  expect(editor.conflict()).toBe(true);
  expect(editor.draft()).toBe("My draft");
  expect(editor.message()).toContain("Scratch changed, but your edits are still here.");
  expect([editor.canSave(), editor.canRemove(), editor.canLoad()]).toEqual([false, false, true]);
  await editor.save();
  await editor.remove();
  expect(request).toHaveBeenCalledTimes(2);

  await editor.load();
  expect([editor.conflict(), editor.draft()]).toEqual([false, "Other writer's notes"]);
  editor.setDraft("");
  await editor.save();
  expect(lastWrite()?.[1]).toEqual({ id: "ordinary-job", content: "", expectedRevision: 5 });
  expect(editor.snapshot()?.exists).toBe(true);
  await editor.remove();
  expect(lastWrite()?.[1]).toEqual({ id: "ordinary-job", content: null, expectedRevision: 6 });
  expect(editor.snapshot()?.exists).toBe(false);
  expect(editor.message()).toBe("Scratch removed.");
  expect(editor.canRemove()).toBe(false);
});

it.each([
  { content: "token=synthetic-private-token", maxBytes: 262_144, redacted: true },
  { content: "notes", maxBytes: 8, redacted: false },
])("allows removal but no unsafe overwrite (redacted: $redacted)", async (row) => {
  const request = stub()
    .mockReturnValueOnce(notes(row.content, 2, row.maxBytes))
    .mockReturnValueOnce({ ok: true, ...notes(null, 3, row.maxBytes) });
  const { editor } = await mountLoaded(request);
  editor.setDraft("é".repeat(8));
  if (row.redacted) {
    expect(editor.draft()).toContain("[redacted]");
    expect(editor.draft()).not.toContain("synthetic-private-token");
    expect(editor.canEdit()).toBe(false);
  } else {
    expect(editor.sizeBytes()).toBe(16);
  }
  expect(editor.canSave()).toBe(false);
  await editor.save();
  expect(request).toHaveBeenCalledOnce();
  expect(editor.message() !== "").toBe(!row.redacted);
  await editor.remove();
  expect(request.mock.calls.at(-1)?.[1]).toMatchObject({ content: null, expectedRevision: 2 });
  expect(editor.draft()).toBe("");
});

it.each(["job", "access", "restored access", "source", "missing source", "reconnect", "destroy"])(
  "drops a pending read after a change of %s",
  async (change) => {
    const pending = Promise.withResolvers<CronScratchGetResult>();
    const mounted = await mount(() => pending.promise);
    const { editor, gateway } = mounted;
    const load = editor.load();
    if (change === "job") {
      mounted.jobId.set("another-job");
    } else if (change === "access" || change === "restored access") {
      gateway.publish({ hello: operatorHello(["operator.read"]) });
      if (change === "restored access") {
        gateway.publish({ hello: operatorHello(["operator.admin"]) });
      }
    } else if (change === "source") {
      mounted.source.set(createCronGateway(gateway.gateway.snapshot.client!).gateway);
    } else if (change === "missing source") {
      mounted.source.set(null);
    } else if (change === "reconnect") {
      gateway.publish({ phase: "reconnecting" });
      gateway.publish({ phase: "connected" });
    } else {
      mounted.destroy();
    }
    if (change !== "destroy") {
      await settle();
      expect(editor.pending()).toBeNull();
    }
    pending.resolve(notes("Private old notes", 1));
    await load;
    await settle();
    expect(editor.draft()).toBe("");
    expect(editor.snapshot()).toBeNull();
    if (change === "access" || change === "missing source") {
      expect([editor.available(), editor.canLoad()]).toEqual([false, false]);
    } else if (change !== "destroy") {
      expect(editor.canLoad()).toBe(true);
    }
  },
);

it("drops loaded notes and a late save failure when another job is selected", async () => {
  const pending = Promise.withResolvers<unknown>();
  const request = stub()
    .mockReturnValueOnce(notes("Saved notes", 1))
    .mockReturnValueOnce(pending.promise);
  const { editor, jobId } = await mountLoaded(request, "Draft");
  const save = editor.save();
  jobId.set("another-job");
  expect([editor.snapshot(), editor.draft(), editor.pending()]).toEqual([null, "", null]);
  pending.reject(new Error("Retired save failed"));
  await save;
  expect(editor.failure()).toBeNull();
});
