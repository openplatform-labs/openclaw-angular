import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, withComponentInputBinding } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { installPickerLayout } from "../../chat/model-controls/model/testing/model-picker-page";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { forgetSectionLocation } from "../../core/navigation/section-navigation";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import type { ApplicationRuntime } from "../../core/runtime/application-runtime";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import {
  automationsFilter,
  DEFAULT_AUTOMATIONS_FILTER,
  setAutomationsFilter,
} from "../../shell/sidebar/views/substitutes/automations-filter";
import { CronPage } from "./cron.page";
import { CRON_CHANNELS } from "./state/cron-context";
import {
  callsFor,
  controlVisibility,
  createCronContext,
  createCronGateway,
  createCronJob,
  cronClient,
  cronRpc,
  cronRun,
  expectCalls,
  listResponse,
  runsResponse,
  scheduledJob,
  settle,
} from "./state/testing/cron-fixture";
import { focusFormField, inputIdForField } from "./form/form-fields";
import {
  buttonOf,
  get,
  prepareJsdomForCron,
  testId,
  textOf,
  type,
} from "./testing/cron-view-fixture";

prepareJsdomForCron();

beforeEach(() => {
  controlVisibility();
});
afterEach(() => {
  TestBed.resetTestingModule();
  forgetSectionLocation("automations");
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const until = (check: () => void) => vi.waitFor(check, 20_000);

async function open(request: ReturnType<typeof cronRpc>, url = "/automations", methods?: string[]) {
  const gateway = createCronGateway(cronClient(request));
  if (methods) gateway.publish({ hello: gatewayHelloForMethods(methods) });
  const fixture = createCronContext(gateway.gateway);
  const subscribe = () => () => undefined;
  const sessions = {
    state: { result: null, resultCached: false },
    subscribe,
    list: async () => ({ sessions: [], hasMore: false }),
  };
  const sidebarAttention = { isAutomationResultRead: () => true, subscribe };
  const context = { ...fixture.context, sessions, sidebarAttention };
  const connect = vi.fn<(source: RoutePageSource) => void>();
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: "automations", component: CronPage, data: { routeId: "cron" } }],
        withComponentInputBinding(),
      ),
      // SAFETY: the automations page reads only these members.
      { provide: APPLICATION_RUNTIME, useValue: context as unknown as ApplicationRuntime },
      { provide: APPLICATION_CONTEXT, useValue: context as unknown as ApplicationContext },
      { provide: APPLICATION_GATEWAY, useValue: gateway.gateway },
      { provide: CRON_CHANNELS, useValue: fixture.context.channels },
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("cron"),
          location: signal({ pathname: "/automations", search: "", hash: "" }),
          presented: signal(true),
          connect,
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  harness.fixture.autoDetectChanges();
  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.append(root);
  return { connect, fixture, gateway, harness, request, root, router: TestBed.inject(Router) };
}

it("offers the first automation, and tells the outlet that it is there", async () => {
  const { connect, request, root } = await open(cronRpc());
  await until(() => expect(root.querySelector(testId("cron-new-task"))).not.toBeNull());
  const [source] = connect.mock.lastCall!;
  expect(source.status()).toEqual({ kind: "ready" });
  const reads = callsFor(request, "cron.status").length;
  await source.reload?.();
  expect(callsFor(request, "cron.status").length).toBeGreaterThan(reads);
});

it("retries a list that could not be read", async () => {
  let failed = true;
  const request = cronRpc({
    "cron.list": () => {
      if (failed) throw new Error("List unavailable");
      return listResponse([createCronJob("retried")]);
    },
  });
  const { root } = await open(request);
  await until(() => expect(root.textContent).toContain("List unavailable"));
  failed = false;
  get(root, testId("cron-list-retry")).click();
  await until(() => expect(root.textContent).not.toContain("List unavailable"));
});

it("creates an automation from its link, saves it, and says what is missing first", async () => {
  const request = cronRpc({ "cron.add": () => ({ id: "created" }) });
  const { root } = await open(request, "/automations?new");
  await until(() => expect(root.querySelector("#cron-payload-text")).not.toBeNull());
  const submit = () => get<HTMLButtonElement>(root, testId("cron-submit"));
  submit().click();
  await until(() => expect(root.querySelector("#cron-error-payloadText")).not.toBeNull());
  expect(submit().disabled).toBe(true);
  expectCalls(request, ["cron.add"], 0);
  type(get<HTMLTextAreaElement>(root, "#cron-payload-text"), "Review the garden");
  await until(() => expect(submit().disabled).toBe(false));
  submit().click();
  await until(() => expectCalls(request, ["cron.add"], 1));
  expect(callsFor(request, "cron.add")[0]?.[1]).toMatchObject({
    payload: { kind: "agentTurn", message: "Review the garden" },
  });
});

it("moves between the history of an automation and its settings", async () => {
  const job = scheduledJob("garden", {
    delivery: { mode: "announce", channel: "telegram", accountId: "garden" },
  });
  const request = cronRpc({
    "cron.list": () => listResponse([job]),
    "cron.get": () => listResponse([job]).jobs[0],
    "cron.runs": () =>
      runsResponse([cronRun({ jobId: job.id, runId: "one", summary: "Garden review complete" })]),
    "conversations.list": () => ({ conversations: [] }),
  });
  const { harness, root, router } = await open(request, "/automations?job=garden");
  await until(() => expect(textOf(root, ".cron-run-entry")).toContain("Garden review complete"));
  expect(textOf(root, ".cron-detail-title")).toBe("Nightly digest");
  get(root, testId("cron-edit")).click();
  await until(() => expect(router.url).toBe("/automations?job=garden&tab=settings"));
  await until(() => expect(root.querySelector("#cron-name")).not.toBeNull());
  type(get<HTMLTextAreaElement>(root, "#cron-name"), "Unsaved name");
  await harness.fixture.whenStable();
  await harness.navigateByUrl("/automations?job=garden&run=one");
  await until(() => expect(root.querySelector(".cron-run-entry--highlighted")).not.toBeNull());
  await harness.navigateByUrl("/automations?job=garden&tab=settings");
  await until(() =>
    expect(root.querySelector<HTMLTextAreaElement>("#cron-name")?.value).toBe("Unsaved name"),
  );
});

it("shows and then saves a model with a reasoning level that it no longer offers", async () => {
  const model = {
    id: "fixture-model",
    provider: "fixture-provider",
    name: "Fixture model",
    thinkingLevels: [
      { id: "off", label: "Off" },
      { id: "ultra", label: "Ultra" },
    ],
  };
  const job = scheduledJob("legacy", {
    configRevision: "revision",
    payload: {
      kind: "agentTurn",
      message: "Run it.",
      model: "fixture-provider/fixture-model",
      thinking: "medium",
    },
  });
  const request = cronRpc({
    "cron.list": () => listResponse([job]),
    "cron.get": () => job,
    "models.list": () => ({ models: [model] }),
    "cron.update": () => job,
  });
  const { root } = await open(request, "/automations?job=legacy&tab=settings");
  await until(() => expect(root.textContent).toContain("saved reasoning level is not available"));
  focusFormField(inputIdForField("payloadThinking"));
  expect(document.activeElement?.matches("[data-chat-thinking-select]")).toBe(true);
  expect(document.activeElement?.closest("details")?.open).toBe(false);
  type(get<HTMLTextAreaElement>(root, "#cron-name"), "Renamed");
  await settle();
  get(root, testId("cron-submit")).click();
  await until(() => expectCalls(request, ["cron.update"], 1));
});

it("saves another model that is chosen below the prompt", { timeout: 30_000 }, async () => {
  installPickerLayout();
  const model = (id: string, name: string) => ({ id, name, provider: "fixture-provider" });
  const job = scheduledJob("models", {
    configRevision: "revision",
    payload: { kind: "agentTurn", message: "Run it.", model: "fixture-provider/first" },
  });
  const request = cronRpc({
    "cron.list": () => listResponse([job]),
    "cron.get": () => job,
    "models.list": () => ({ models: [model("first", "First model"), model("second", "Second")] }),
    "cron.update": () => job,
  });
  const { root } = await open(request, "/automations?job=models&tab=settings");
  const trigger = "[data-chat-model-select]";
  await until(() => expect(textOf(root, trigger)).toContain("First model"));
  get(root, trigger).click();
  const second = '[data-chat-model-option="fixture-provider/second"]';
  await until(() => expect(document.querySelector(second)).not.toBeNull());
  get(document.body, second).click();
  await until(() => expect(textOf(root, trigger)).toContain("Second"));
  get(root, testId("cron-submit")).click();
  await until(() => expectCalls(request, ["cron.update"], 1));
  expect(callsFor(request, "cron.update")[0]?.[1]).toMatchObject({
    patch: { payload: { model: "fixture-provider/second" } },
  });
});

describe("in an app, without the sidebar", () => {
  beforeEach(() => {
    vi.stubGlobal("__OPENCLAW_NATIVE_EMBED__", { platform: "ios", formFactor: "pad" });
    setAutomationsFilter(DEFAULT_AUTOMATIONS_FILTER);
  });
  afterEach(() => setAutomationsFilter(DEFAULT_AUTOMATIONS_FILTER));

  it("lists the automations with their filter", async () => {
    const request = cronRpc({
      "cron.list": () =>
        listResponse([
          createCronJob("active", { name: "Active task" }),
          createCronJob("paused", { name: "Paused task", enabled: false }),
        ]),
    });
    const { root } = await open(request, "/automations", ["cron.list"]);
    await until(() =>
      expect(root.querySelector('.sidebar-automations a[href*="?job=active"]')).not.toBeNull(),
    );
    const filter = [...root.querySelectorAll<HTMLElement>("app-automations-filter button")].find(
      (button) => button.getAttribute("aria-label") === t("cron.list.filters"),
    );
    expect(filter).toBeDefined();
    setAutomationsFilter({ ...automationsFilter(), status: "paused" });
    await until(() =>
      expect(root.querySelector('.sidebar-automations a[href*="?job=active"]')).toBeNull(),
    );
    expect(buttonOf(root, t("cron.list.newTask"))).toBeUndefined();
  });

  it("goes back from the runs of all automations", async () => {
    const request = cronRpc({
      "cron.runs": () => runsResponse([cronRun({ summary: "Finished", jobName: "Garden" })]),
    });
    const { root, router } = await open(request, "/automations?activity");
    await until(() => expect(textOf(root, ".cron-run-entry")).toContain("Garden"));
    get(root, testId("cron-back")).click();
    await until(() => expect(router.url).toBe("/automations"));
    await until(() => expect(root.querySelector(".cron-run-entry")).toBeNull());
  });
});
