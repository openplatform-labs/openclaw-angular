import { Component, computed, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { CronCompactJob, CronJob } from "@ui/api/types.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { ToastService } from "../../core/toasts/toast.service";
import { DialogService } from "../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../core/dialogs/ui-dialogs";
import { focused, press, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { AutomationRowMenu, type AutomationMenuPoint } from "./automation-row-menu";
import { createCardsContext, type CardsContextOptions } from "./testing/cards-context";

prepareJsdomForPopovers();

const job = (id: string, more: Partial<CronJob> = {}) =>
  ({
    id,
    name: `Job ${id}`,
    enabled: true,
    createdAtMs: 0,
    updatedAtMs: 1,
    configRevision: `revision-${id}`,
    schedule: { kind: "cron", expr: "0 9 * * *" },
    sessionTarget: "isolated",
    wakeMode: "now",
    payload: { kind: "agentTurn", message: "Go" },
    state: {},
    ...more,
  }) as CronJob;

@Component({
  imports: [AutomationRowMenu],
  template: `
    <button type="button" id="a">a</button>
    <button type="button" id="b">b</button>
    <app-automation-row-menu
      [(point)]="point"
      [job]="job()"
      [currentJob]="find"
      [unread]="unread()"
      (navigate)="log.push($event)"
      (removed)="log.push('removed ' + $event)"
    />
  `,
})
class Host {
  readonly jobs = signal<CronJob[]>([job("a"), job("b", { enabled: false })]);
  readonly point = signal<AutomationMenuPoint | null>(null);
  readonly unread = signal(false);
  readonly job = computed(() => this.find(this.point()?.id ?? ""));
  readonly find = (id: string) =>
    this.jobs().find((entry) => entry.id === id) as CronCompactJob | undefined;
  readonly log: string[] = [];
}

type Handlers = Record<string, (params: { id: string }) => unknown>;

async function render(handlers: Handlers = {}, options: CardsContextOptions = {}) {
  let host: Host | undefined;
  const request = vi.fn((method: string, params: unknown) => {
    const { id } = params as { id: string };
    const handler = handlers[method];
    if (handler) {
      return handler({ id });
    }
    if (method === "cron.get") {
      return host?.jobs().find((entry) => entry.id === id);
    }
    throw new Error(`Nothing answers ${method}.`);
  });
  const app = createCardsContext({ request, ...options });
  TestBed.configureTestingModule({
    providers: [provideUiDialogs(), { provide: APPLICATION_CONTEXT, useValue: app.context }],
  });
  const toast = vi.spyOn(TestBed.inject(ToastService), "show");
  const page = await renderPage(Host);
  host = page.host;
  return {
    app,
    request,
    toast,
    page,
    host,
    open: async (id: string) => {
      const anchor = page.get(`#${id}`);
      anchor.focus();
      host.point.set({ id, anchor, x: 10, y: 20 });
      await page.settle();
    },
    rows: () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')],
    row: (id: string) => page.get(`[role="menuitem"][data-value="${id}"]`),
    called: (method: string) => request.mock.calls.filter(([name]) => name === method),
  };
}

const usable = (rows: HTMLElement[]) =>
  rows
    .filter((row) => !row.matches(':disabled, [aria-disabled="true"]'))
    .map((row) => row.dataset["value"]);

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("offers actions once the definition is there, and moves the focus to the first one", async () => {
  let answer = (_job: CronJob): void => undefined;
  const { page, open, rows } = await render({
    "cron.get": () => new Promise((resolve) => (answer = resolve)),
  });
  await open("a");
  expect(page.openNames("menu")).toEqual(["More actions for Job a"]);
  expect(rows().map((row) => row.dataset["value"])).toEqual([
    "run",
    "toggle",
    "edit",
    "clone",
    "remove",
  ]);
  expect(usable(rows())).toEqual([]);
  expect(focused()?.id).toBe("a");
  answer(job("a"));
  await vi.waitFor(() => expect(focused()?.dataset["value"]).toBe("run"));
  expect(usable(rows())).toHaveLength(5);
  press("Escape");
  await page.settle();
  expect(page.host.point()).toBeNull();
  expect(focused()?.id).toBe("a");
});

it("leaves the focus alone when it has moved on in the meantime", async () => {
  let answer = (_job: CronJob): void => undefined;
  const { page, open, called } = await render({
    "cron.get": () => new Promise((resolve) => (answer = resolve)),
  });
  await open("a");
  page.get("#b").focus();
  answer(job("a"));
  await vi.waitFor(() => expect(called("cron.get")).toHaveLength(1));
  await page.settle();
  expect(focused()?.id).toBe("b");
});

it("opens for another row, and closes when its automation leaves the list", async () => {
  const { page, host, open, rows } = await render();
  await open("a");
  await open("b");
  expect(page.openNames("menu")).toEqual(["More actions for Job b"]);
  await vi.waitFor(() => expect(usable(rows())).toContain("toggle"));
  host.jobs.set([job("a")]);
  await page.settle();
  expect(page.openNames("menu")).toEqual([]);
  expect(host.point()).toBeNull();
});

it("only offers what the operator may do", async () => {
  const mine = { ownerProfileId: "profile-ada", canManage: true };
  const { host, open, rows } = await render({}, { scopes: ["operator.write"] });
  host.jobs.set([job("a", mine), job("b", { canManage: false })]);
  await open("a");
  await vi.waitFor(() => expect(usable(rows())).toContain("edit"));
  expect(usable(rows())).not.toContain("clone");
  await open("b");
  await vi.waitFor(() => expect(rows()).not.toHaveLength(0));
  expect(usable(rows())).toEqual([]);
});

it("opens the settings and a copy on the automations page", async () => {
  const { page, host, rows, row } = await render();
  host.jobs.set([job("a/1")]);
  const anchor = page.get("#a");
  for (const id of ["edit", "clone"]) {
    host.point.set({ id: "a/1", anchor, x: 0, y: 0 });
    await page.settle();
    await vi.waitFor(() => expect(usable(rows())).toContain(id));
    row(id).click();
    await page.settle();
  }
  expect(host.log).toEqual(["?job=a%2F1&tab=settings", "?job=a%2F1&clone"]);
  expect(host.point()).toBeNull();
});

it("turns the automation on or off", async () => {
  const { page, open, rows, row, called } = await render({
    "cron.update": ({ id }) => job(id, { enabled: false }),
  });
  await open("a");
  await vi.waitFor(() => expect(usable(rows())).toContain("toggle"));
  expect(row("toggle").textContent).toContain("Disable");
  row("toggle").click();
  await vi.waitFor(() => expect(called("cron.update")).toHaveLength(1));
  expect(called("cron.update")[0]![1]).toMatchObject({ id: "a", patch: { enabled: false } });
  await page.settle();
  await open("b");
  expect(row("toggle").textContent).toContain("Enable");
});

it("runs the automation and reports the result, also when the request fails", async () => {
  let fails = false;
  const { page, open, rows, row, toast } = await render({
    "cron.run": () => {
      if (fails) {
        throw new Error("The gateway said no");
      }
      return { ok: true, enqueued: true, runId: "run-1" };
    },
  });
  await open("a");
  await vi.waitFor(() => expect(usable(rows())).toContain("run"));
  row("run").click();
  await vi.waitFor(() => expect(toast).toHaveBeenCalledOnce());
  expect(toast.mock.lastCall![0]).toMatchObject({ severity: "success" });
  expect(toast.mock.lastCall![0].message).toContain("run-1");
  await page.settle();
  fails = true;
  await open("a");
  await vi.waitFor(() => expect(usable(rows())).toContain("run"));
  row("run").click();
  await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
  expect(toast.mock.lastCall![0]).toMatchObject({ severity: "error" });
  expect(toast.mock.lastCall![0].message).toContain("The gateway said no");
});

it("removes only what was confirmed and has not changed since", async () => {
  const { page, host, open, rows, row, called } = await render({ "cron.remove": () => ({}) });
  const confirm = vi.spyOn(TestBed.inject(DialogService), "confirm");
  const remove = async () => {
    await open("a");
    await vi.waitFor(() => expect(usable(rows())).toContain("remove"));
    row("remove").click();
    await page.settle();
  };
  confirm.mockResolvedValueOnce(false);
  await remove();
  expect(confirm).toHaveBeenCalledOnce();
  confirm.mockImplementationOnce(async () => {
    host.jobs.set([job("a", { updatedAtMs: 2 })]);
    return true;
  });
  await remove();
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(called("cron.remove")).toHaveLength(0);
  confirm.mockResolvedValueOnce(true);
  await remove();
  await vi.waitFor(() => expect(host.log).toEqual(["removed a"]));
  expect(called("cron.remove").map(([, params]) => params)).toEqual([{ id: "a" }]);
});

it("marks an unread result as read", async () => {
  const markRead = vi.fn();
  const { host, open, rows, row } = await render({}, { markRead });
  host.unread.set(true);
  host.jobs.set([job("a", { lastMeaningfulResult: { atMs: 7 } } as Partial<CronJob>)]);
  await open("a");
  await vi.waitFor(() => expect(usable(rows())).toContain("read"));
  row("read").click();
  expect(markRead).toHaveBeenCalledExactlyOnceWith("a", 7);
});

it("stops following the automation when the menu closes", async () => {
  const { app, page, open, rows, called } = await render();
  await open("a");
  await vi.waitFor(() => expect(usable(rows())).not.toEqual([]));
  press("Escape");
  await page.settle();
  const before = called("cron.get").length;
  app.event("cron.inventory.changed");
  await page.settle();
  expect(called("cron.get")).toHaveLength(before);
});
