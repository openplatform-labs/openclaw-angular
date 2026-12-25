import type { UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { createNativeDeviceSettingsSnapshot } from "@ui/test-helpers/native-device-settings.ts";
import { createUpdateRunFixture } from "@ui/test-helpers/update-run.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { publishConfigSource, type PartialContext } from "../shell/testing/config-page-fixture";
import { renderConfigSection } from "../shell/testing/config-section-fixture";
import {
  createUpdatesInput,
  nativeSettings,
  type UpdatesOverrides,
} from "./testing/updates-fixture";
import { UpdatesSection } from "./updates.section";

const METHODS = ["update.run", "update.status", "update.hold", "update.runs.list"];

type Rendered = {
  readonly client?: GatewayBrowserClient;
  readonly update?: UpdatesOverrides["update"];
  readonly policy?: object;
  readonly address?: string;
  readonly scopes?: string[];
  readonly members?: PartialContext;
};

const listing = (...runs: UpdateRunRecord[]) => createTestGatewayClient(async () => ({ runs }));

async function render({
  client = listing(),
  update,
  policy = { channel: "stable", auto: { enabled: true } },
  address,
  scopes = ["operator.admin"],
  members,
}: Rendered = {}) {
  const config = { update: policy };
  const patchForm = vi.fn();
  const overlays = {
    snapshot: createUpdatesInput({ update }).update,
    refreshUpdateStatus: vi.fn(async () => true),
    holdUpdate: vi.fn(async () => true),
    captureUpdateTarget: () => () => true,
  };
  const rendered = renderConfigSection(UpdatesSection, {
    pageId: "updates",
    address,
    context: {
      gateway: {
        snapshot: {
          client,
          phase: "connected",
          hello: {
            auth: { role: "operator", scopes },
            features: { methods: METHODS },
            server: { version: "2026.8.1" },
          },
        },
      },
      runtimeConfig: {
        canSet: true,
        patchForm,
        state: {
          connected: true,
          configSnapshot: { config, runtimeConfig: config, hash: "synthetic" },
          configForm: config,
          configFormOriginal: config,
        },
      },
      overlays,
      ...members,
    },
  });
  const { element, fixture, context } = rendered;
  await rendered.fixture.whenStable();
  return {
    ...rendered,
    overlays,
    patchForm,
    query: <Found extends Element = HTMLElement>(selector: string) => {
      const found = element.querySelector<Found>(selector);
      if (!found) throw new Error(`Missing ${selector} in ${element.innerHTML}`);
      return found;
    },
    entry: (id: string) => element.querySelector<HTMLElement>(`[data-run-id="${id}"]`),
    async show(next: UpdatesOverrides["update"]) {
      overlays.snapshot = createUpdatesInput({ update: next }).update;
      publishConfigSource(context.overlays);
      await fixture.whenStable();
    },
    async settle() {
      flush();
      await fixture.whenStable();
    },
  };
}

const text = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();
const labelled = (element: ParentNode, label: string) => {
  const found = [...element.querySelectorAll<HTMLElement>("button, cds-button")].find(
    (button) => text(button) === label,
  );
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
};

const failed = (id: string, patch: Partial<UpdateRunRecord> = {}) =>
  createUpdateRunFixture({
    runId: id,
    status: "failed",
    phase: "finished",
    reason: "build-failed",
    ...patch,
  });

it("offers an available version, and keeps the focus on the check while it runs", async () => {
  const { query, show, overlays } = await render();
  expect(text(query(".updates-timeline h3"))).toBe("2026.8.2 is available");
  expect(query(".updates-timeline").getAttribute("aria-label")).toBe("Update status");
  expect(query("[data-command=update]").dataset["kind"]).toBe("primary");
  const check = query(".updates-check");
  overlays.refreshUpdateStatus.mockClear();
  check.focus();
  check.click();
  expect(overlays.refreshUpdateStatus).toHaveBeenCalledOnce();
  await show({ updateStatusRefreshing: true });
  expect(query(".updates-check").getAttribute("aria-busy")).toBe("true");
  expect(document.activeElement).toBe(query(".updates-check"));
});

it("shows the steps of a running update without announcing its clocks", async () => {
  const run = createUpdateRunFixture({ runId: "live", status: "running", phase: "staging" });
  const { query, entry } = await render({
    update: { updateRun: run, updateRunLive: true, updateRunning: true },
  });
  const steps = query("[role=status] .updates-steps");
  expect(entry("live")?.contains(steps)).toBe(true);
  expect(steps.getAttribute("aria-label")).toBe("Update steps");
  const current = query<HTMLLIElement>("[aria-current=step]");
  expect(current.dataset).toMatchObject({ status: "current" });
  expect(steps.querySelectorAll("[data-step]").length).toBeGreaterThan(1);
  expect(steps.querySelectorAll("[aria-current]")).toHaveLength(1);
  for (const timer of steps.querySelectorAll("[role=timer]")) {
    expect(timer.getAttribute("aria-live")).toBe("off");
  }
});

it("reads, closes and fails the report of a failed update at its place", async () => {
  let refuse = false;
  const client = createTestGatewayClient(async (method) => {
    if (method === "update.runs.list") return { runs: [failed("past")] };
    if (refuse) throw new Error("Synthetic report failure");
    return { debugReport: "Synthetic update report" };
  });
  const { entry, settle } = await render({ client });
  const past = entry("past");
  if (!past) throw new Error("Expected the failed update");
  expect(past.dataset).toMatchObject({ tone: "danger" });
  const details = past.querySelector<HTMLDetailsElement>("details.updates-disclosure");
  expect(details?.open).toBe(false);
  expect(text(details?.querySelector("summary"))).toBe("Show details");

  const opener = () => labelled(past, "Copy debug report");
  opener().focus();
  opener().click();
  const preview = await waitForSettled(() => {
    const field = past.querySelector("textarea");
    expect(field?.value).toBe("Synthetic update report");
    return field;
  });
  expect(preview?.readOnly).toBe(true);
  expect(document.activeElement).toBe(preview);
  labelled(past, "Close").click();
  await settle();
  expect(past.querySelector("textarea")).toBeNull();
  expect(document.activeElement).toBe(opener());

  refuse = true;
  opener().click();
  await waitForSettled(() =>
    expect(text(past.querySelector("app-inline-alert"))).toContain("Synthetic report failure"),
  );
  refuse = false;
  labelled(past, "Retry").click();
  await waitForSettled(() =>
    expect(past.querySelector("textarea")?.value).toBe("Synthetic update report"),
  );
});

it("retries a history that could not be read, beside the current state", async () => {
  let refuse = true;
  const client = createTestGatewayClient(async () => {
    if (refuse) throw new Error("Synthetic ledger failure");
    return { runs: [failed("past")] };
  });
  const { query, entry, element } = await render({ client });
  expect(text(query(".updates-more"))).toContain("Synthetic ledger failure");
  expect(text(query(".updates-timeline h3"))).toBe("2026.8.2 is available");
  expect(element.querySelector('[id="update.channel"]')).not.toBeNull();
  refuse = false;
  labelled(query(".updates-more"), "Retry").click();
  await waitForSettled(() => expect(entry("past")).not.toBeNull());
});

it("groups the full history by month, without the current state", async () => {
  const at = (month: number) => Date.UTC(2026, month, 15, 12);
  const past = (id: string, month: number) =>
    failed(id, { createdAtMs: at(month), updatedAtMs: at(month), finishedAtMs: at(month) });
  const { element, query } = await render({
    client: listing(past("new", 10), past("old", 9)),
    address: "?tab=history",
  });
  const months = [...element.querySelectorAll(".updates-month")];
  expect(months.map(text)).toEqual(["November 2026", "October 2026"]);
  expect(query<HTMLAnchorElement>(".updates-back").getAttribute("href")).toBe("/settings/updates");
  expect(query(".updates-timeline").getAttribute("aria-label")).toBe("All updates");
  expect(
    [...element.querySelectorAll<HTMLElement>("[data-run-id]")].map(
      ({ dataset }) => dataset["runId"],
    ),
  ).toEqual(["new", "old"]);
});

it("edits the policy at the addresses that search and links use", async () => {
  const { element, query, patchForm } = await render({
    policy: { channel: "stable", auto: { enabled: true, schedule: "30 9 * * 1" } },
  });
  const targets = [...element.querySelectorAll<HTMLElement>(".updates-facts .settings-row[id]")];
  expect(targets.map(({ id }) => id)).toEqual([
    "update.channel",
    "update.checkOnStart",
    "update.auto.enabled",
    "update.auto.schedule",
    "updates.scheduleTime",
    "updates.scheduleDay",
  ]);
  const time = query<HTMLInputElement>("input[type=time]");
  expect(time.value).toBe("09:30");
  time.value = "10:45";
  time.dispatchEvent(new Event("change"));
  expect(patchForm).toHaveBeenLastCalledWith(["update", "auto", "schedule"], "45 10 * * 1");
  time.value = "";
  time.dispatchEvent(new Event("change"));
  expect(patchForm).toHaveBeenCalledOnce();
  expect(time.value).toBe("09:30");
});

it("explains to a reader without rights what is missing", async () => {
  const { query, element } = await render({ scopes: ["operator.read"] });
  expect(query("app-inline-alert[role=note]").textContent).toContain("admin access");
  expect(
    element.querySelector("[data-command=update]:not(:disabled, [aria-disabled=true])"),
  ).toBeNull();
});

it("shows the updater of the app beside the state of the Gateway", async () => {
  const native = nativeSettings(createNativeDeviceSettingsSnapshot());
  const { query, element, navigate, settle } = await render({
    members: { nativeDeviceSettings: native.capability },
  });
  expect(query('[id="device.updates.automatic"]')).toBeTruthy();
  query('[id="updates.deviceCheck"] cds-button').click();
  expect(native.capability.checkForUpdates).toHaveBeenCalledOnce();
  navigate("updates", "?tab=history");
  await settle();
  expect(element.querySelector('[id="updates.deviceCheck"]')).toBeNull();
});
