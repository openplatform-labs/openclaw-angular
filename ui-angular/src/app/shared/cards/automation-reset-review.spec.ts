import { TestBed } from "@angular/core/testing";
import { DialogService } from "../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { AutomationResetReviewPanel } from "./automation-reset-review";
import { createCardsContext, type CardsContextOptions } from "./testing/cards-context";

prepareJsdomForCarbon();

const paused = [
  { id: "one", name: "Morning digest", revision: "1", wasEnabled: true },
  { id: "two", name: "Travel report", revision: "2", wasEnabled: false },
  { id: "three", name: "Folder monitor", revision: "3", wasEnabled: true, recreate: true },
];

type Handlers = Record<string, () => unknown>;

async function render(handlers: Handlers, options: CardsContextOptions = {}) {
  const request = vi.fn((method: string, _params: unknown) => {
    const handler = handlers[method];
    if (!handler) {
      throw new Error(`Nothing answers ${method}.`);
    }
    return handler();
  });
  const app = createCardsContext({ request, ...options });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: app.gateway }],
  });
  const fixture = TestBed.createComponent(AutomationResetReviewPanel);
  fixture.autoDetectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return {
    app,
    request,
    fixture,
    root,
    get: (id: string) => root.querySelector<HTMLElement>(`[data-test-id="automation-reset-${id}"]`),
    called: (method: string) => request.mock.calls.filter(([name]) => name === method),
  };
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

it("lists what the reset paused and what becomes of it", async () => {
  const { root, get } = await render({ "cron.listSuspended": () => ({ jobs: paused }) });
  await vi.waitFor(() => expect(get("jobs")).not.toBeNull());
  expect(root.querySelector("section")!.getAttribute("aria-label")).toBeTruthy();
  expect(root.querySelector(".heading")!.textContent).toBe("3 automations paused by the reset");
  const rows = [...get("jobs")!.children].map((row) =>
    row.textContent.replaceAll(/\s+/gu, " ").trim(),
  );
  expect(rows).toEqual([
    "Morning digest — Previously on",
    "Travel report — Previously off",
    "Folder monitor — Recreate this automation",
  ]);
  expect(get("retry")).toBeNull();
});

it("shows nothing when nothing is paused", async () => {
  const { root, fixture, called } = await render({ "cron.listSuspended": () => ({ jobs: [] }) });
  await vi.waitFor(() => expect(called("cron.listSuspended")).toHaveLength(1));
  await fixture.whenStable();
  expect(root.querySelector("section")).toBeNull();
});

it("turns them on after a confirmation and says what happened", async () => {
  let jobs = paused;
  const { get, called } = await render({
    "cron.listSuspended": () => ({ jobs }),
    "cron.reauthorize": () => {
      jobs = paused.slice(2);
      return {
        restored: [{ id: "one", enabled: true }],
        skipped: [{ id: "two", reason: "changed" }],
      };
    },
  });
  await vi.waitFor(() => expect(get("restore")).not.toBeNull());
  const confirm = vi.spyOn(TestBed.inject(DialogService), "confirm").mockResolvedValueOnce(false);
  get("restore")!.click();
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
  await vi.waitFor(() =>
    expect((get("restore") as HTMLElement & { disabled: boolean }).disabled).toBe(false),
  );
  expect(called("cron.reauthorize")).toHaveLength(0);
  confirm.mockResolvedValueOnce(true);
  get("restore")!.click();
  await vi.waitFor(() => expect(get("result")).not.toBeNull());
  expect(called("cron.reauthorize").map(([, params]) => params)).toEqual([
    {
      jobs: [
        { id: "one", revision: "1" },
        { id: "two", revision: "2" },
      ],
    },
  ]);
  expect(get("result")!.textContent).toContain("Turned on: 1. Kept off: 0. Skipped: 1.");
  expect(get("result")!.querySelector("li")!.textContent).toContain("Travel report");
  await vi.waitFor(() => expect(get("restore")).toBeNull());
  expect(get("jobs")!.children).toHaveLength(1);
  get("result")!.querySelector<HTMLElement>("button.dismiss")!.click();
  await vi.waitFor(() => expect(get("result")).toBeNull());
});

it("offers another try when the list does not load", async () => {
  let fails = true;
  const { root, get } = await render({
    "cron.listSuspended": () => {
      if (fails) {
        throw new Error("offline");
      }
      return { jobs: paused };
    },
  });
  await vi.waitFor(() => expect(root.querySelector("[role='alert']")).not.toBeNull());
  expect(get("jobs")).toBeNull();
  fails = false;
  root.querySelector<HTMLElement>("[role='alert'] cds-button")!.click();
  await vi.waitFor(() => expect(get("jobs")).not.toBeNull());
  expect(root.querySelector("[role='alert']")).toBeNull();
});

it("keeps the list when turning them on fails", async () => {
  const { root, get } = await render({
    "cron.listSuspended": () => ({ jobs: paused }),
    "cron.reauthorize": () => {
      throw new Error("offline");
    },
  });
  await vi.waitFor(() => expect(get("restore")).not.toBeNull());
  vi.spyOn(TestBed.inject(DialogService), "confirm").mockResolvedValueOnce(true);
  get("restore")!.click();
  await vi.waitFor(() =>
    expect(root.querySelector("[role='alert']")?.textContent).toContain(
      "Couldn’t confirm the result",
    ),
  );
  expect(get("jobs")!.children).toHaveLength(3);
});

it("can check again what it could not verify", async () => {
  const { get, called } = await render(
    {
      "cron.listSuspended": () => ({ jobs: paused.slice(0, 1) }),
      "cron.get": () => {
        throw new Error("offline");
      },
    },
    { scopes: ["operator.write"] },
  );
  await vi.waitFor(() => expect(get("retry")).not.toBeNull());
  expect(get("restore")).toBeNull();
  expect(get("retry")!.querySelector(".sr-only")!.textContent).toBeTruthy();
  const before = called("cron.listSuspended").length;
  get("retry")!.click();
  await vi.waitFor(() => expect(called("cron.listSuspended").length).toBeGreaterThan(before));
});
