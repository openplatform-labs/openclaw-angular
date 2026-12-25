import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createRouter, definePage } from "@openclaw/uirouter";
import type { ConfigSnapshot } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { i18n } from "@ui/i18n/index.ts";
import {
  invalidateConfigConnection,
  type ConfigAutoSaveStatus,
} from "@ui/lib/config/config-state-model.ts";
import { createGatewayFixture } from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { waitForSettled } from "../agents/state/testing/page-root";
import { LabsPage } from "./labs.page";

type RuntimeConfigState = {
  connected: boolean;
  configLoading: boolean;
  configAutoSaveStatus: ConfigAutoSaveStatus;
  configSnapshot: ConfigSnapshot | null;
  lastError: string | null;
};
type Patch = { raw: Record<string, unknown>; note: string };

prepareJsdomForCarbon();

function createRuntimeConfig(sourceConfig: Record<string, unknown>) {
  const state: RuntimeConfigState = {
    connected: true,
    configLoading: false,
    configAutoSaveStatus: "idle",
    configSnapshot: { hash: "config-hash", sourceConfig },
    lastError: null,
  };
  const listeners = new Set<() => void>();
  return {
    state,
    notify: () => listeners.forEach((listener) => listener()),
    ensureLoaded: vi.fn(async () => undefined),
    refresh: vi.fn(async () => undefined),
    patch: vi.fn(async (_input: Patch, _reported: () => void) => true),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function mountPage(sourceConfig: Record<string, unknown> = {}) {
  const runtimeConfig = createRuntimeConfig(sourceConfig);
  const { gateway, publish } = createGatewayFixture();
  const router = createRouter({
    routes: [
      definePage({ id: "labs", path: "/labs", component: () => ({}) }),
      definePage({ id: "usage", path: "/usage", component: () => ({}) }),
    ],
  });
  onTestFinished(() => router.stop());
  // SAFETY: the page reads only these members of the context.
  const context = { gateway, runtimeConfig, router } as unknown as ApplicationContext;
  let source: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      { provide: APPLICATION_CONTEXT, useValue: context },
      {
        provide: ROUTE_PAGE,
        useValue: {
          location: signal({ pathname: "/labs", search: "", hash: "" }),
          connect: (next: RoutePageSource) => (source = next),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(LabsPage);
  fixture.componentRef.setInput("routeId", "labs");
  TestBed.tick();
  const page: HTMLElement = fixture.nativeElement;
  return { page, runtimeConfig, publish, router, fixture, source: () => source! };
}

const text = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();

function labRow(page: HTMLElement, title: string) {
  const row = [...page.querySelectorAll<HTMLElement>(".settings-row")].find(
    (candidate) => text(candidate.querySelector(".settings-row__title")) === title,
  );
  if (!row) throw new Error(`${title} row not rendered`);
  return row;
}

function labToggle(page: HTMLElement, title = "Speech bubbles") {
  const toggle = labRow(page, title).querySelector("cds-toggle");
  if (!toggle) throw new Error(`${title} toggle not rendered`);
  return toggle;
}

/** As Carbon does: the switch moves first and tells afterwards. */
function changeToggle(toggle: HTMLElementTagNameMap["cds-toggle"], toggled: boolean) {
  toggle.toggled = toggled;
  toggle.dispatchEvent(new CustomEvent("cds-toggle-changed", { detail: { toggled } }));
  TestBed.tick();
}

const saving = (toggle: Element) =>
  toggle.closest("app-switch")?.getAttribute("aria-busy") === "true";

function expectPatch(
  runtimeConfig: ReturnType<typeof createRuntimeConfig>,
  raw: Record<string, unknown>,
  feature: string,
) {
  expect(runtimeConfig.patch).toHaveBeenCalledOnce();
  expect(runtimeConfig.patch.mock.calls[0]?.[0]).toEqual({ raw, note: `labs: update ${feature}` });
}

const experimental = (values: Record<string, unknown>) => ({
  gateway: { controlUi: { experimental: values } },
});
const hostDesktop = (value: Record<string, unknown>) => ({ desktop: { host: value } });
const workerDesktop = (desktop: boolean) => ({ cloudWorkers: { desktop } });
const hostEnabled = (enabled: boolean) => hostDesktop({ enabled });
const openclawId = (value: Record<string, unknown>) => ({ gateway: { openclawId: value } });

function startSave(title = "Speech bubbles") {
  const mounted = mountPage();
  const pendingPatch = Promise.withResolvers<boolean>();
  mounted.runtimeConfig.patch.mockImplementationOnce(() => pendingPatch.promise);
  const toggle = labToggle(mounted.page, title);
  changeToggle(toggle, true);
  return { ...mounted, pendingPatch, toggle };
}

beforeEach(() => i18n.setLocale("en"));

describe("LabsPage", () => {
  it("loads the configuration and connects to the outlet", () => {
    const { runtimeConfig, source } = mountPage();
    expect(runtimeConfig.ensureLoaded).toHaveBeenCalledOnce();
    expect(source().status()).toEqual({ kind: "ready" });
    source().reload!();
    expect(runtimeConfig.refresh).toHaveBeenCalledOnce();
  });

  it("defaults predictions off with Utility and saves each model without enabling the lab", async () => {
    const { page, runtimeConfig } = mountPage();
    const toggle = labToggle(page, "Composer predictions");
    expect(toggle.toggled).toBe(false);
    const row = labRow(page, "Prediction model");
    const select = row.querySelector("cds-select")!;
    expect(row.classList.contains("settings-row--nested")).toBe(true);
    const labels = {
      utility: "Utility model (recommended)",
      conversation: "Session model",
      default: "Default model",
    };
    const store = (model: string) => {
      runtimeConfig.state.configSnapshot = {
        hash: `hash-${model}`,
        sourceConfig: experimental({ composerPredictions: { model } }),
      };
      runtimeConfig.notify();
    };
    expect(select.value).toBe(labels.utility);
    for (const model of ["conversation", "default", "utility"] as const) {
      runtimeConfig.patch.mockClear();
      runtimeConfig.patch.mockImplementationOnce(async () => {
        store(model);
        return true;
      });
      select.dispatchEvent(
        new CustomEvent("cds-select-selected", { detail: { value: labels[model] } }),
      );
      expectPatch(
        runtimeConfig,
        experimental({ composerPredictions: { model } }),
        "predictionModel",
      );
      await waitForSettled(() => {
        expect(select.value).toBe(labels[model]);
        expect(select.closest("[aria-busy]")).toBeNull();
      });
      expect(toggle.toggled).toBe(false);
    }
    runtimeConfig.patch.mockClear();
    changeToggle(toggle, true);
    expectPatch(
      runtimeConfig,
      experimental({ composerPredictions: { enabled: true } }),
      "composerPredictions",
    );
  });

  it.each([
    [
      "Desktop on the computer running OpenClaw",
      "hostDesktop",
      false,
      hostDesktop({ enabled: true, managed: false, port: 5908, passwordFile: "/tmp/vnc-password" }),
      hostEnabled(false),
    ],
    ["Speech bubbles", "chatBubbles", true, {}, experimental({ chatBubbles: true })],
    ["Audio recordings", "audioRecordings", true, {}, experimental({ audioRecordings: true })],
    [
      "Desktop on the computer running OpenClaw",
      "hostDesktop",
      true,
      hostEnabled(false),
      hostEnabled(true),
    ],
    ["Cloud device desktop", "workerDesktop", true, workerDesktop(false), workerDesktop(true)],
    ["OpenClaw ID remote access", "openclawId", true, {}, openclawId({ enabled: true })],
    [
      "OpenClaw ID remote access",
      "openclawId",
      false,
      openclawId({ enabled: true, relayUrl: "https://relay.example.test/" }),
      openclawId({ enabled: false }),
    ],
    [
      "Speech bubbles",
      "chatBubbles",
      false,
      experimental({ chatBubbles: true }),
      experimental({ chatBubbles: null }),
    ],
  ])(
    "patches %s (%s) to %s through the canonical config flow: %j",
    (label, feature, enabled, sourceConfig, expectedPatch) => {
      const { page, runtimeConfig } = mountPage(sourceConfig);
      const toggle = labToggle(page, label);
      expect(toggle.toggled).toBe(!enabled);
      changeToggle(toggle, enabled);
      expectPatch(runtimeConfig, expectedPatch, feature);
      expect(runtimeConfig.refresh).not.toHaveBeenCalled();
    },
  );

  it("marks the row of each setting for the search", () => {
    const { page } = mountPage();
    expect([...page.querySelectorAll(".settings-row[id]")].map(({ id }) => id)).toEqual([
      "agents.defaults.experimental.decisionAssistance",
      "agents.defaults.experimental.usageRankedToolIndex",
      "gateway.controlUi.experimental.composerPredictions.enabled",
      "gateway.controlUi.experimental.composerPredictions.model",
      "gateway.controlUi.experimental.chatBubbles",
      "gateway.controlUi.experimental.audioRecordings",
      "desktop.host.enabled",
      "gateway.openclawId.enabled",
      "cloudWorkers.desktop",
    ]);
  });

  it("shows OpenClaw ID as a flag only, pointing to the account menu", () => {
    const { page } = mountPage(openclawId({ enabled: true }));
    expect(labToggle(page, "OpenClaw ID remote access").toggled).toBe(true);
    expect(page.textContent).toContain("from the account menu");
    expect(page.textContent).not.toContain("Make reachable");
    expect(page.textContent).not.toContain("Invite someone");
  });

  it("does not publish a retired save failure after a same-client reconnect", async () => {
    const { publish, page, runtimeConfig, pendingPatch, toggle } = startSave();
    const other = labToggle(page, "Composer predictions");
    expect(runtimeConfig.patch).toHaveBeenCalledOnce();
    expect(toggle).toMatchObject({ toggled: true, disabled: false });
    expect(saving(toggle)).toBe(true);
    expect(other.disabled).toBe(true);
    runtimeConfig.state.configLoading = true;
    runtimeConfig.notify();
    TestBed.tick();
    expect(toggle.disabled).toBe(true);
    runtimeConfig.state.configLoading = false;
    runtimeConfig.notify();
    TestBed.tick();
    expect(toggle.disabled).toBe(false);
    changeToggle(toggle, false);
    expect(toggle.toggled).toBe(true);
    expect(runtimeConfig.patch).toHaveBeenCalledOnce();
    publish({ phase: "reconnecting" });
    publish({ phase: "connected" });
    TestBed.tick();
    expect(toggle.toggled).toBe(false);
    expect(saving(toggle)).toBe(false);
    expect(other.disabled).toBe(false);
    pendingPatch.resolve(false);
    await pendingPatch.promise;
    TestBed.tick();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(toggle.toggled).toBe(false);
  });

  it("releases optimistic save presentation when navigation leaves Labs", async () => {
    const { page, runtimeConfig, router, pendingPatch, toggle } = startSave();
    expect(toggle.toggled).toBe(true);
    expect(runtimeConfig.patch).toHaveBeenCalledOnce();
    await router.navigate("usage", {});
    TestBed.tick();
    expect(toggle.toggled).toBe(false);
    pendingPatch.reject(new Error("Retired save failed"));
    await waitForSettled(() => expect(saving(toggle)).toBe(false));
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it("takes a change back when it fails, and says why until the next one", async () => {
    const { page, runtimeConfig } = mountPage();
    const toggle = labToggle(page);
    runtimeConfig.patch.mockRejectedValueOnce(new Error("Synthetic refusal"));
    changeToggle(toggle, true);
    await waitForSettled(() => {
      expect(text(page.querySelector('[role="alert"] .settings-row__title'))).toBe(
        "Couldn’t save this setting. Try again.",
      );
    });
    expect(page.querySelector('[role="alert"] code')?.textContent).toContain("Synthetic refusal");
    expect(toggle.toggled).toBe(false);
    const next = Promise.withResolvers<boolean>();
    runtimeConfig.patch.mockImplementationOnce(() => next.promise);
    changeToggle(toggle, true);
    expect(page.querySelector('[role="alert"]')).toBeNull();
    next.resolve(true);
  });

  it("stays quiet about a failure that the configuration has reported itself", async () => {
    const { page, runtimeConfig } = mountPage();
    const toggle = labToggle(page);
    runtimeConfig.patch.mockImplementationOnce(async (_input, reported) => {
      reported();
      return false;
    });
    changeToggle(toggle, true);
    await waitForSettled(() => expect(saving(toggle)).toBe(false));
    expect(toggle.toggled).toBe(false);
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });
});

describe("LabsPage Decision assistance", () => {
  it("keeps pending intent scoped through failure", async () => {
    const { page, runtimeConfig, pendingPatch, toggle } = startSave("Decision assistance");
    expect(toggle.toggled).toBe(true);
    expect(saving(toggle)).toBe(true);
    expect(labRow(page, "Decision assistance").textContent).not.toContain("Preference saved.");
    runtimeConfig.state.configAutoSaveStatus = "rejected";
    runtimeConfig.state.lastError = "The setting was rejected";
    runtimeConfig.notify();
    pendingPatch.resolve(false);
    await waitForSettled(() => {
      expect(labToggle(page, "Decision assistance").toggled).toBe(false);
      expect(page.querySelector('[role="alert"] code')?.textContent).toBe(
        "The setting was rejected",
      );
    });
    expect(labRow(page, "Decision assistance").textContent).not.toContain(
      "Couldn’t load this setting",
    );
    expect(runtimeConfig.patch).toHaveBeenCalledOnce();
  });

  it.each(["missing", "loading", "read failure", "stale"])(
    "does not present %s configuration as an observed opt-out",
    (state) => {
      const { page, runtimeConfig } = mountPage({
        agents: { defaults: { experimental: { decisionAssistance: true } } },
      });
      expect(text(labRow(page, "Decision assistance"))).toContain("Preference saved.");
      if (state === "missing") runtimeConfig.state.configSnapshot = null;
      if (state === "loading") runtimeConfig.state.configLoading = true;
      if (state === "read failure") runtimeConfig.state.lastError = "Configuration read failed";
      // SAFETY: the function only reads and marks these fields.
      if (state === "stale") invalidateConfigConnection(runtimeConfig.state as never);
      runtimeConfig.notify();
      TestBed.tick();
      const row = labRow(page, "Decision assistance");
      expect(row.querySelector("cds-toggle")).toBeNull();
      expect(row.textContent).toContain(
        state === "loading" ? "Loading setting" : "Couldn’t load this setting",
      );
      expect(runtimeConfig.patch).not.toHaveBeenCalled();
      const refresh = row.querySelector("cds-button")!;
      expect(refresh.disabled).toBe(state === "loading");
      if (state === "read failure") {
        refresh.click();
        expect(runtimeConfig.refresh).toHaveBeenCalledOnce();
        runtimeConfig.state.lastError = null;
        runtimeConfig.notify();
        TestBed.tick();
        expect(labToggle(page, "Decision assistance").toggled).toBe(true);
      }
    },
  );
});
