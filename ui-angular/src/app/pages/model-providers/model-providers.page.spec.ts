import { Component, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { i18n } from "@ui/i18n/index.ts";
import { MODEL_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { beforeAll, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { createSettingsTargetArrival } from "../../core/adapters/settings-target";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { viewQueries } from "../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { lazyComponent } from "../../shared/content-views/lazy-component";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { createPageFixture, type Handlers } from "../agents/state/testing/page-fixture";
import { ModelProvidersPage } from "./model-providers.page";
import { MODEL_SETUP_PANEL } from "./setup/model-setup-mount";
import { eventually, HANDLERS, METHODS, settle } from "./testing/open-body";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(installDialogPolyfill);
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
});

@Component({ template: "" })
class EmptyPage {}

const PATH = "/settings/model-providers";

async function openPage(options: { path?: string; handlers?: Handlers } = {}) {
  const lifetime = new AbortController();
  const connected: RoutePageSource[] = [];
  let runtime: object | undefined;
  let context: object | undefined;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: "**", component: EmptyPage }]),
      { provide: APPLICATION_RUNTIME, useFactory: () => runtime },
      { provide: APPLICATION_CONTEXT, useFactory: () => context },
      {
        provide: MODEL_SETUP_PANEL,
        useValue: lazyComponent(() => new Promise<Type<unknown>>(() => {})),
      },
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("model-providers"),
          location: signal({ pathname: PATH, search: "", hash: "" }),
          presented: signal(true),
          connect: (source: RoutePageSource) => connected.push(source),
        },
      },
    ],
  });
  const gateway = await createPageFixture({
    methods: METHODS,
    handlers: { ...HANDLERS, ...options.handlers },
  });
  const { context: owner } = gateway;
  context = owner;
  runtime = {
    basePath: "",
    resourceBasePath: "",
    signal: lifetime.signal,
    connectionBootstrap: null,
    preferences: { settings: { sidebarEntries: [] }, subscribe: () => () => {} },
    gateway: owner.gateway,
    agents: owner.agents,
    agentIdentity: owner.agentIdentity,
    agentSelection: owner.agentSelection,
    settingsAgentSelection: owner.settingsAgentSelection,
    config: owner.config,
    runtimeConfig: owner.runtimeConfig,
    sessions: owner.sessions,
  };
  const router = TestBed.inject(Router);
  await router.navigateByUrl(options.path ?? PATH);
  const fixture = TestBed.createComponent(ModelProvidersPage);
  fixture.componentRef.setInput("routeId", "model-providers");
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  // The shell follows the setting in the address on every page of the settings.
  createSettingsTargetArrival(() => element, { injector: fixture.debugElement.injector });
  onTestFinished(() => {
    fixture.destroy();
    lifetime.abort();
    gateway.dispose();
    document.body.replaceChildren();
  });
  TestBed.tick();
  await settle();
  return {
    ...viewQueries(element),
    gateway,
    router,
    fixture,
    status: () => connected[0]!.status(),
    reload: () => connected[0]!.reload!(),
  };
}

it("names itself and holds the places that the settings search opens", async () => {
  const page = await openPage();
  await eventually(() => expect(page.query('[data-provider-id="openai"]')).not.toBeNull());
  expect(page.get("h1").textContent?.trim()).toBe("Models");
  expect(page.get("[data-page-subtitle] cds-link").getAttribute("href")).toBe(
    "https://docs.openclaw.ai/concepts/model-providers",
  );
  for (const id of Object.values(MODEL_SETTINGS_TARGET_IDS)) {
    expect(document.getElementById(id), id).not.toBeNull();
  }
  expect(page.status()).toEqual({ kind: "ready" });
});

it("brings the place in its address into view once it is there", async () => {
  const arrived = vi.fn();
  vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function (
    this: HTMLElement,
  ) {
    arrived(this.id);
  });
  const id = MODEL_SETTINGS_TARGET_IDS.providers;
  await openPage({ path: `${PATH}#${id}` });
  await eventually(() => expect(arrived).toHaveBeenCalledWith(id));
});

it("shows the providers after a failed read is tried again", async () => {
  let failing = true;
  const page = await openPage({
    handlers: {
      "models.authStatus": (params) => {
        if (failing) {
          throw new Error("The gateway is busy.");
        }
        return HANDLERS["models.authStatus"]!(params);
      },
    },
  });
  await eventually(() => expect(page.text()).toContain("The gateway is busy."));
  const accounts = () => page.all("[data-profile-id]");
  expect(accounts()).toHaveLength(0);
  failing = false;
  await page.reload();
  await eventually(() =>
    expect(page.query('[data-provider-id="openai"] button[aria-expanded]')).not.toBeNull(),
  );
  page.get('[data-provider-id="openai"] button[aria-expanded]').click();
  await settle();
  expect(accounts()).toHaveLength(2);
  expect(page.text()).not.toContain("The gateway is busy.");
});

it("starts over when the first run begins or ends, but not for another provider", async () => {
  const page = await openPage();
  await eventually(() => expect(page.query('[data-provider-id="openai"]')).not.toBeNull());
  const body = page.get("app-providers-body");
  await page.router.navigateByUrl(`${PATH}?provider=openai`);
  await settle();
  expect(page.get("app-providers-body")).toBe(body);
  expect(page.query("app-first-run-setup")).toBeNull();
  await page.router.navigateByUrl(`${PATH}?firstRun=1`);
  await settle();
  expect(page.query("app-first-run-setup")).not.toBeNull();
  expect(page.get("app-providers-body")).not.toBe(body);
  await page.router.navigateByUrl(PATH);
  await settle();
  expect(page.query("app-first-run-setup")).toBeNull();
});

it("leaves nothing open when it is left", async () => {
  const page = await openPage();
  await eventually(() => expect(page.query('[data-provider-id="openai"]')).not.toBeNull());
  page.get("[data-models-login-discover]").click();
  await eventually(() => expect(page.query("app-discovery-dialog dialog")).not.toBeNull());
  page.fixture.destroy();
  await settle();
  expect(document.querySelector("dialog[open]")).toBeNull();
});
