import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import type { CronScratchGetResult } from "@ui/api/types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  createCronGateway,
  cronClient,
  operatorHello,
  type RequestStub,
} from "../state/testing/cron-fixture";
import {
  buttonOf,
  get,
  prepareJsdomForCron,
  provideCronView,
  textOf,
  type,
} from "../testing/cron-view-fixture";
import { CronScratch } from "./scratch-view";

prepareJsdomForCron();

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

const notes = (content: string | null, currentRevision: number): CronScratchGetResult => ({
  scratch: content === null ? null : { content, revision: currentRevision, updatedAtMs: 1 },
  currentRevision,
  maxBytes: 16,
});

async function mount(request: RequestStub) {
  const gateway = createCronGateway(cronClient(request));
  provideCronView(gateway);
  const fixture = TestBed.createComponent(CronScratch);
  fixture.componentRef.setInput("jobId", "one");
  fixture.componentRef.setInput("gateway", gateway.gateway);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const button = (label: string) => buttonOf(root, t(`cron.scratch.${label}`))!;
  const field = () => root.querySelector("textarea");
  return { fixture, gateway, root, button, field };
}

it("reads the notes when asked, and shows their size", async () => {
  const request = vi.fn<RequestStub>(async () => notes("Notes", 1));
  const { button, field, root } = await mount(request);
  expect(request).not.toHaveBeenCalled();
  expect(field()).toBeNull();
  button("load").click();
  button("load").click();
  await vi.waitFor(() => expect(field()?.value).toBe("Notes"));
  expect(request).toHaveBeenCalledOnce();
  expect(textOf(root, "#cron-scratch-limit")).toBe("5 / 16 bytes");
  expect(button("reload")).toBeDefined();
});

it("saves a draft, and refuses one that is too long", async () => {
  const request = vi
    .fn<RequestStub>()
    .mockResolvedValueOnce(notes("Notes", 1))
    .mockResolvedValueOnce({ ok: true, ...notes("Draft", 2) });
  const { button, field, fixture, root } = await mount(request);
  button("load").click();
  await vi.waitFor(() => expect(field()).not.toBeNull());
  type(field()!, "é".repeat(9));
  await fixture.whenStable();
  expect(button("save").disabled).toBe(true);
  expect(field()!.getAttribute("aria-invalid")).toBe("true");
  type(field()!, "Draft");
  await fixture.whenStable();
  button("save").click();
  await vi.waitFor(() => expect(textOf(root, '[role="status"]')).toBe(t("cron.scratch.saved")));
  expect(request).toHaveBeenLastCalledWith("cron.scratch.set", {
    id: "one",
    content: "Draft",
    expectedRevision: 1,
  });
});

it("keeps the draft when somebody else was faster, until the notes are read again", async () => {
  const request = vi
    .fn<RequestStub>()
    .mockResolvedValueOnce(notes("Original", 4))
    .mockResolvedValueOnce({ ok: false, reason: "revision-conflict", currentRevision: 5 })
    .mockResolvedValueOnce(notes("Other", 5))
    .mockResolvedValueOnce({ ok: true, ...notes(null, 6) });
  const { button, field, fixture, root } = await mount(request);
  button("load").click();
  await vi.waitFor(() => expect(field()).not.toBeNull());
  type(field()!, "My draft");
  await fixture.whenStable();
  button("save").click();
  await vi.waitFor(() => expect(textOf(root, '[role="status"]')).toBe(t("cron.scratch.conflict")));
  expect(field()).toMatchObject({ value: "My draft", readOnly: true });
  expect([button("save").disabled, button("clear").disabled]).toEqual([true, true]);
  button("reload").click();
  await vi.waitFor(() => expect(field()).toMatchObject({ value: "Other", readOnly: false }));
  button("clear").click();
  await vi.waitFor(() => expect(root.textContent).toContain(t("cron.scratch.empty")));
});

it("explains a failure, with its reason behind a button", async () => {
  const request = vi
    .fn<RequestStub>()
    .mockRejectedValueOnce(
      new GatewayRequestError({ code: "UNAVAILABLE", message: "Synthetic request unavailable" }),
    );
  const { button, root } = await mount(request);
  button("load").click();
  const status = get(root, '[role="status"]');
  await vi.waitFor(() => expect(status.textContent).toContain(t("cron.scratch.loadFailed")));
  expect(status.querySelector("details")?.open).toBe(false);
  expect(status.querySelector("details")?.textContent).toContain("Synthetic request unavailable");
  expect(button("load").disabled).toBe(false);
});

it("never shows a secret, and is there only for administrators", async () => {
  const request = vi.fn<RequestStub>(async () => ({
    ...notes("token=synthetic-private-token", 2),
    maxBytes: 262_144,
  }));
  const { button, field, fixture, gateway, root } = await mount(request);
  button("load").click();
  await vi.waitFor(() => expect(field()).not.toBeNull());
  expect(field()!.value).not.toContain("synthetic-private-token");
  expect(field()!.readOnly).toBe(true);
  expect(root.textContent).toContain(t("cron.scratch.redacted"));
  expect([button("save").disabled, button("clear").disabled]).toEqual([true, false]);
  gateway.publish({ hello: operatorHello(["operator.read"]) });
  await fixture.whenStable();
  expect(root.querySelector("details, button, textarea")).toBeNull();
});
