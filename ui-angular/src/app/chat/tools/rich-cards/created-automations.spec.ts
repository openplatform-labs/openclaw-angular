import type { CronJob } from "@ui/api/types.ts";
import type { AutomationCreationRow } from "@ui/lib/chat/automation-creation-card.ts";
import { createCronJob } from "@ui/test-helpers/cron.ts";
import { gatewayRequestError } from "@ui/test-helpers/gateway-errors.test-support.ts";
import { gatewayEventFrame } from "@ui/test-helpers/gateway-frames.test-support.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { ToastService } from "../../../core/toasts/toast.service";
import { flush, waitFor } from "../cards/testing/settle";
import { menuItems } from "./testing/widget-cards";
import { mountPlan } from "./testing/plan-card";
import { allByRole, byRole, waitForValue } from "./testing/roles";

type Card = { readonly host: HTMLElement };
const toast = vi.spyOn(ToastService.prototype, "show");

beforeEach(() => {
  toast.mockReset().mockReturnValue(true);
});

const createdSlot = (jobId: string): AutomationCreationRow => ({
  slotId: "slot-" + jobId,
  name: "Saved job",
  jobId,
});
const idOf = (params: unknown) => (params as { id?: string } | undefined)?.id;
const triggers = ({ host }: Card) => [
  ...host.querySelectorAll<HTMLButtonElement>(".chat-created-automations__action button"),
];
const menuButtons = (card: Card) =>
  triggers(card).filter((button) => button.getAttribute("aria-haspopup") === "menu");
const subtitle = ({ host }: Card) =>
  host.querySelector(".chat-created-automations__link small")?.textContent?.trim();
const itemNamed = (card: Card, name: RegExp) =>
  menuItems(card.host).find((item) => name.test(item.textContent ?? ""));
const ITEMS = { toggle: /Pause|Resume/, run: /Run now/, open: /Open/ } as const;
const isDisabled = (item: HTMLElement | undefined) =>
  item?.hasAttribute("disabled") || item?.getAttribute("aria-disabled") === "true";

async function action(card: Card, value: keyof typeof ITEMS, index = 0): Promise<HTMLElement> {
  if (menuItems(card.host).length === 0) {
    menuButtons(card)[index]!.click();
  }
  return waitForValue(() => {
    const item = itemNamed(card, ITEMS[value]);
    expect(item).toBeDefined();
    return item!;
  });
}
const loaded = (card: Card, count = 1) =>
  waitFor(() => expect(menuButtons(card)).toHaveLength(count));

it("keeps the first saved job focused when another is confirmed", async () => {
  const alpha = createCronJob("a", "Morning digest");
  const beta = createCronJob("b", "Evening digest");
  const first = createdSlot(alpha.id);
  const card = mountPlan(
    [first],
    (_method, params) => (idOf(params) === alpha.id ? alpha : beta),
    undefined,
    true,
  );
  await loaded(card);
  const group = byRole(card.host, "group");
  const row = byRole(card.host, "listitem");
  const trigger = menuButtons(card)[0]!;
  trigger.focus();
  card.setPlan({ grouped: true, rows: [createdSlot(beta.id), { ...first }] });
  await loaded(card, 2);
  expect(byRole(card.host, "group")).toBe(group);
  expect(allByRole(card.host, "listitem")[1]).toBe(row);
  expect(document.activeElement).toBe(trigger);
  expect(card.request).toHaveBeenCalledTimes(2);
});

it("restores current automation names, schedules and menus without rereading on scroll back", async () => {
  const renamed = createCronJob("a", "Daily digest", { displayName: "Evening digest" });
  const unchanged = createCronJob("b", "Saved job", { enabled: false });
  const card = mountPlan([createdSlot("a"), createdSlot("b")], (_method, params) =>
    idOf(params) === "a" ? renamed : unchanged,
  );
  await loaded(card, 2);
  card.unmount();
  const history = card.render();
  expect(allByRole(history.host, "status")).toHaveLength(0);
  byRole(history.host, "button", "More actions for Evening digest");
  expect(byRole(history.host, "link", /Saved job/).textContent).toContain("Paused");
  expect(card.request).toHaveBeenCalledTimes(2);
});

it("rechecks visibility after changes while the card is offscreen", async () => {
  const job = createCronJob("a", "Evening digest");
  const later = Promise.withResolvers<CronJob>();
  const card = mountPlan(
    [createdSlot(job.id)],
    vi.fn().mockResolvedValueOnce(job).mockReturnValue(later.promise),
  );
  await loaded(card);
  card.unmount();
  card.source.publishEvent(gatewayEventFrame("sessions.changed", { reason: "sharing" }));
  const history = card.render();
  expect(allByRole(history.host, "link")).toHaveLength(0);
  expect(history.host.textContent).not.toContain(job.name);
  expect(card.request).toHaveBeenCalledTimes(2);
  later.resolve({ ...job, name: "Updated digest" });
  await waitFor(() =>
    expect(byRole(history.host, "link").textContent).toContain("Updated digest"),
  );
  history.unmount();
  const { snapshot } = card.source.gateway;
  card.source.publish({ ...snapshot, phase: "reconnecting" });
  card.source.publish(snapshot);
  const reconnected = card.render();
  expect(allByRole(reconnected.host, "link")).toHaveLength(0);
  expect(card.request).toHaveBeenCalledTimes(3);
});

it("shows a saved job immediately but requires an exact read before offering actions", async () => {
  const check = Promise.withResolvers<CronJob>();
  const job = createCronJob("a", "Saved title", { enabled: false });
  const card = mountPlan([createdSlot(job.id)], () => check.promise);
  expect(byRole(card.host, "status").textContent).toContain("Created");
  expect(triggers(card)).toHaveLength(0);
  expect(allByRole(card.host, "link")).toHaveLength(0);
  expect(allByRole(card.host, "switch")).toHaveLength(0);
  expect(card.request).toHaveBeenCalledWith("cron.get", { id: job.id }, expect.anything());
  check.resolve(job);
  await waitFor(() => byRole(card.host, "button", "More actions for Saved title"));
  expect(subtitle(card)).toMatch(/^Paused · /);
  expect((await action(card, "toggle")).textContent?.trim()).toBe("Resume");
});

it("opens the job from the whole card and pauses or resumes it from the menu", async () => {
  let job = createCronJob("job/1", "Morning digest", {
    enabled: false,
    schedule: { kind: "cron", expr: "0 9 * * 1-5", tz: "America/Chicago" },
  });
  const card = mountPlan([createdSlot(job.id)], (method) => {
    if (method === "cron.update") {
      job = { ...job, enabled: true, configRevision: "enabled" };
    }
    return job;
  });
  await loaded(card);
  expect(allByRole(card.host, "heading")).toHaveLength(0);
  expect(card.host.querySelectorAll(".chat-created-automations__clock")).toHaveLength(1);
  const link = byRole(card.host, "link", /Morning digest/);
  expect(link.textContent).toMatch(/paused.*weekdays.*9:00.*America\/Chicago/is);
  expect(link.getAttribute("href")).toBe("/automations?job=job%2F1&tab=settings");
  const resume = await action(card, "toggle");
  expect(resume.textContent?.trim()).toBe("Resume");
  resume.click();
  await waitFor(() => {
    expect(card.request).toHaveBeenCalledWith("cron.update", {
      id: job.id,
      patch: { enabled: true },
      expectedConfigRevision: "config-revision-1",
    });
    expect(subtitle(card)).not.toMatch(/Paused/);
  });
  expect(card.navigate).not.toHaveBeenCalled();
  link.click();
  expect(card.navigate).toHaveBeenCalledExactlyOnceWith("cron", {
    search: "?job=job%2F1&tab=settings",
  });
  const open = await action(card, "open");
  expect(open.getAttribute("href")).toBe("/automations?job=job%2F1&tab=settings");
  open.click();
  await waitFor(() => expect(card.navigate).toHaveBeenCalledTimes(2));
  expect(card.navigate).toHaveBeenLastCalledWith("cron", { search: "?job=job%2F1&tab=settings" });
  job = { ...job, name: "Edited by agent", enabled: false, configRevision: "paused" };
  card.invalidate();
  await waitFor(() => {
    expect(byRole(card.host, "link", /digest|agent/).textContent).toContain("Edited by agent");
    expect(subtitle(card)).toMatch(/^Paused · /);
  });
  card.unmount();
  const history = card.render();
  await waitFor(() => byRole(history.host, "button", "More actions for Edited by agent"));
});

it("runs the job now once and reports the Gateway's answer", async () => {
  const job = createCronJob("notes", "Weekly notes");
  const run = Promise.withResolvers<unknown>();
  const card = mountPlan([createdSlot(job.id)], (method) =>
    method === "cron.run" ? run.promise : job,
  );
  await loaded(card);
  (await action(card, "run")).click();
  await waitFor(() =>
    expect(card.request).toHaveBeenCalledWith("cron.run", { id: job.id, mode: "force" }),
  );
  expect(isDisabled(await action(card, "run"))).toBe(true);
  run.resolve({ ok: true, ran: true });
  await waitFor(() =>
    expect(toast).toHaveBeenCalledWith({ severity: "success", message: "Started Weekly notes" }),
  );
  expect(card.request.mock.calls.filter(([method]) => method === "cron.run")).toHaveLength(1);
});

it.each([
  [new Error("Gateway is busy"), "Gateway is busy"],
  [undefined, undefined],
])("reports a run that did not start (%s)", async (failure, message) => {
  const job = createCronJob("notes", "Weekly notes");
  const card = mountPlan([createdSlot(job.id)], async (method) => {
    if (method === "cron.run") {
      if (failure) {
        throw failure;
      }
      return { ok: true, ran: false, reason: "already-running" };
    }
    return job;
  });
  await loaded(card);
  (await action(card, "run")).click();
  await waitFor(() => expect(toast).toHaveBeenCalledOnce());
  const [shown] = toast.mock.calls[0]!;
  expect(shown.severity).not.toBe("success");
  if (message) {
    expect(shown).toMatchObject({ severity: "error", message });
  }
});

it.each([true, false])(
  "lets a write-scoped owner pause a command without running or enabling it (enabled=%s)",
  async (enabled) => {
    const job = createCronJob("notes", "Weekly notes", {
      enabled,
      ownerProfileId: "gateway-owner",
      canManage: true,
      payload: { kind: "command", argv: ["fixture"] },
    });
    const card = mountPlan([createdSlot(job.id)], async () => job, ["operator.write"]);
    await loaded(card);
    expect(isDisabled(await action(card, "toggle"))).toBe(!enabled);
    expect(isDisabled(itemNamed(card, ITEMS.run))).toBe(true);
  },
);

it("does not offer Run now for a paused script copy", async () => {
  const job = createCronJob("copy", "Copied script", {
    enabled: false,
    payloadSource: { kind: "scriptCopy" } as CronJob["payloadSource"],
  });
  const card = mountPlan([createdSlot(job.id)], () => job);
  await loaded(card);
  await action(card, "toggle");
  expect(menuItems(card.host)).toHaveLength(2);
  expect(itemNamed(card, ITEMS.run)).toBeUndefined();
});

it("keeps a removed job in the group without actions and reconciles later visibility changes", async () => {
  const alpha = createCronJob("a", "Alpha");
  const beta = createCronJob("b", "Beta");
  const jobs = new Map([alpha, beta].map((job) => [job.id, job]));
  const card = mountPlan(
    [createdSlot(alpha.id), createdSlot(beta.id)],
    (_method, params) => {
      const job = jobs.get(idOf(params) ?? "");
      if (!job) {
        throw gatewayRequestError("INVALID_REQUEST", "Job not found", {
          details: { code: "CRON_JOB_NOT_FOUND", jobId: alpha.id },
        });
      }
      return job;
    },
    ["operator.read"],
  );
  await loaded(card, 2);
  expect(byRole(card.host, "heading").textContent?.trim()).toBe("Automations");
  expect(card.host.querySelectorAll(".chat-created-automations__clock")).toHaveLength(1);
  const pause = await action(card, "toggle");
  expect(isDisabled(pause)).toBe(true);
  expect(isDisabled(itemNamed(card, ITEMS.run))).toBe(true);
  expect(itemNamed(card, ITEMS.open)?.getAttribute("href")).toBe(
    "/automations?job=a&tab=settings",
  );
  pause.click();
  expect(card.request.mock.calls.some(([method]) => method === "cron.update")).toBe(false);
  jobs.delete(alpha.id);
  card.invalidate();
  await waitFor(() => {
    expect(menuButtons(card)).toHaveLength(1);
    expect(allByRole(card.host, "link", /Alpha/)).toHaveLength(0);
    expect(card.host.textContent).toContain("Removed");
    expect(allByRole(card.host, "button", "Retry")).toHaveLength(0);
  });
  jobs.set(alpha.id, alpha);
  card.invalidate();
  await waitFor(() => byRole(card.host, "link", /Alpha/));
  expect(menuButtons(card)).toHaveLength(2);
});

it("offers Retry when reading the job fails temporarily", async () => {
  const job = createCronJob("notes", "Weekly notes");
  const card = mountPlan(
    [createdSlot(job.id)],
    vi.fn().mockRejectedValueOnce(new Error("Timed out")).mockResolvedValue(job),
  );
  const retry = await waitForValue(() => byRole(card.host, "button", "Retry"));
  expect(card.host.textContent).toContain("Couldn’t load automation details");
  retry.click();
  await waitFor(() => byRole(card.host, "link", /Weekly notes/));
});

it("does not restore a pre-write revision when the card leaves during a pause", async () => {
  const job = createCronJob("a", "Morning digest");
  const pause = Promise.withResolvers<CronJob>();
  const card = mountPlan(
    [createdSlot(job.id)],
    vi.fn().mockResolvedValueOnce(job).mockReturnValue(pause.promise),
  );
  await loaded(card);
  (await action(card, "toggle")).click();
  card.unmount();
  const history = card.render();
  expect(allByRole(history.host, "button")).toHaveLength(0);
  expect(card.request.mock.calls.map(([method]) => method)).toEqual([
    "cron.get",
    "cron.update",
    "cron.get",
  ]);
  pause.resolve({ ...job, enabled: false, configRevision: "paused" });
  await waitFor(() => expect(byRole(history.host, "link").textContent).toContain("Paused"));
});

it("keeps the confirmed state while its reconciliation read is in flight", async () => {
  const paused = createCronJob("a", "Morning digest", { enabled: false });
  const resumed = { ...paused, enabled: true, configRevision: "resumed" };
  const reconcile = Promise.withResolvers<CronJob>();
  const handler = vi
    .fn()
    .mockResolvedValueOnce(paused)
    .mockResolvedValueOnce(resumed)
    .mockReturnValueOnce(reconcile.promise);
  const card = mountPlan([createdSlot(paused.id)], handler);
  await loaded(card);
  (await action(card, "toggle")).click();
  await waitFor(() =>
    expect(card.request.mock.calls.map(([method]) => method)).toEqual([
      "cron.get",
      "cron.update",
      "cron.get",
    ]),
  );
  await waitFor(() => expect(menuItems(card.host)).toHaveLength(0));
  const pause = await action(card, "toggle");
  expect(pause.textContent?.trim()).toBe("Pause");
  expect(isDisabled(pause)).toBe(true);
  expect(subtitle(card)).not.toMatch(/Paused/);
  handler.mockReturnValueOnce(reconcile.promise);
  card.invalidate();
  await waitFor(() => expect(card.request).toHaveBeenCalledTimes(4));
  expect(subtitle(card)).not.toMatch(/Paused/);
  expect(isDisabled(itemNamed(card, ITEMS.toggle))).toBe(true);
  reconcile.resolve(resumed);
  await waitFor(() => expect(isDisabled(itemNamed(card, ITEMS.toggle))).toBe(false));
});

it("reconciles a conflicted pause without replaying it", async () => {
  let job = createCronJob("notes", "Weekly notes");
  const card = mountPlan([createdSlot(job.id)], (method) => {
    if (method === "cron.update") {
      job = { ...job, name: "Changed elsewhere", configRevision: "newer" };
      throw new Error("Automation changed on the Gateway");
    }
    return job;
  });
  await loaded(card);
  (await action(card, "toggle")).click();
  await waitFor(() => {
    expect(byRole(card.host, "alert").textContent).toContain("Automation changed");
    expect(card.host.querySelector(".chat-created-automations__link")?.textContent).toContain(
      "Changed elsewhere",
    );
    expect(subtitle(card)).not.toMatch(/Paused/);
  });
  expect(card.request.mock.calls.filter(([method]) => method === "cron.update")).toHaveLength(1);
});

it("retires an in-flight exact read on disconnect, even when the reconnect reuses the client", async () => {
  const stale = Promise.withResolvers<CronJob>();
  const current = createCronJob("a", "Current", { enabled: false });
  const card = mountPlan(
    [createdSlot(current.id)],
    vi.fn().mockReturnValueOnce(stale.promise).mockResolvedValue(current),
  );
  await waitFor(() => expect(card.request).toHaveBeenCalledTimes(1));
  const { snapshot } = card.source.gateway;
  card.source.publish({ ...snapshot, phase: "reconnecting" });
  flush();
  expect(card.host.textContent).toContain("Couldn’t load automation details");
  expect(allByRole(card.host, "button", "Retry")).toHaveLength(0);
  expect(triggers(card)).toHaveLength(0);
  card.source.publish(snapshot);
  await waitFor(() => byRole(card.host, "button", "More actions for Current"));
  stale.resolve({ ...current, name: "Obsolete", enabled: true });
  await stale.promise;
  flush();
  expect(byRole(card.host, "link").textContent).toContain("Current");
  expect(subtitle(card)).toMatch(/^Paused · /);
});
