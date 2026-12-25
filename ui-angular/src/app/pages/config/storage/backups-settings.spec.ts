import { Component } from "@angular/core";
import type { BackupRunRecord, BackupStatusResult } from "@openclaw/gateway-protocol";
import { createDeferred, withinTest } from "@ui/../../test/helpers/promise.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { isBusy, renderLiveSection, use, waitForText } from "../security/testing/live-config";
import { buttonNamed, textOf } from "../security/testing/settings-rows";
import { BackupsSettings } from "./backups-settings";

@Component({ imports: [BackupsSettings], template: "<app-backups-settings />" })
class Host {}

const offsite = { name: "offsite", provider: "filesystem", encrypted: true } as const;

async function mount(status: () => Promise<BackupStatusResult>) {
  const respond = (method: string): Promise<unknown> =>
    method === "backup.status"
      ? status()
      : method === "storage.locations.probe"
        ? Promise.resolve({ state: "ok", freeBytes: 1024 ** 3 })
        : Promise.resolve(configSnapshot({}, "raw-one"));
  const request = vi.fn((method: string, _params?: unknown, options?: { signal?: AbortSignal }) =>
    options?.signal ? withinTest(respond(method), options.signal) : respond(method),
  );
  const mounted = await renderLiveSection(Host, { request } as unknown as GatewayBrowserClient, {
    pageId: "ai-agents",
  });
  return { ...mounted, page: mounted.element, request };
}

const probesOf = (request: ReturnType<typeof vi.fn>) =>
  request.mock.calls.filter(([method]) => method === "storage.locations.probe");

afterEach(() => vi.restoreAllMocks());

describe("BackupsSettings", () => {
  it("shows outcomes and schedules by namespace, and checks a location only on request", async () => {
    const now = Date.UTC(2026, 8, 30, 12);
    vi.spyOn(Date, "now").mockReturnValue(now);
    const target = (fields: Partial<BackupRunRecord> = {}, name = "offsite") => {
      const latest: BackupRunRecord = {
        id: "backup",
        createdAt: now,
        archivePath: "/backup",
        kind: "archive",
        status: "ok",
        ...fields,
      };
      const { kind, namespace } = latest;
      return { kind, target: name, namespace, latest, latestOk: latest };
    };
    const success = target({
      createdAt: now - 3_600_000,
      location: {
        name: "offsite",
        provider: "filesystem",
        locationId: "fixture-location",
        namespace: "gateway",
        key: "20260930T110000Z-12345678.tar.gz",
        plaintextBytes: 1024,
        storedBytes: 2048,
      },
    }).latest;
    const gitPush = target(
      { createdAt: now - 3_600_000, kind: "git", pushFailed: true },
      "/backups/git",
    );
    const { page, request } = await mount(async () => ({
      targets: [
        {
          kind: "archive",
          target: "offsite",
          namespace: "gateway",
          latest: { ...success, status: "failed", createdAt: now, error: "Disk disconnected." },
          latestOk: success,
        },
        target({ namespace: "host-a", bytes: 4096 }),
        gitPush,
      ],
      schedules: ["gateway", "host-b"].map((namespace) => ({
        id: namespace,
        namespace,
        mode: "offsite" as const,
        target: "offsite",
        enabled: true,
        everyMs: 86_400_000,
        nextRunAtMs: now + 3_600_000,
      })),
      locations: [{ ...offsite, displayTarget: "/Volumes/Archive/openclaw" }],
    }));
    await waitForText(page, "Disk disconnected.");
    const rows = [...page.querySelectorAll(".settings-row")].map(textOf);
    expect(rows[0]).toMatch(/Last success: .*ago · 2 KB · Next run:.*\/Volumes\/Archive\/openclaw/);
    expect(rows[0]).toContain("Failed");
    expect(rows[1]).toContain("4 KB");
    expect(rows[1]).not.toContain("Next run:");
    expect(rows[2]).toMatch(/Last local success: .*ago/);
    expect(rows[2]).toContain("Push failed");
    expect(page.textContent).toContain(
      "The local backup succeeded, but couldn’t be pushed to the Git remote.",
    );
    expect(rows[3]).toMatch(/offsite.*No backup recorded yet · Namespace: host-b · Next run:/);

    expect(probesOf(request)).toHaveLength(0);
    const probe = createDeferred<unknown>();
    request.mockReturnValueOnce(probe.promise);
    const check = use(page, "Check offsite");
    expect(isBusy(check)).toBe(true);
    use(page, "Check offsite");
    probe.resolve({ state: "ok", freeBytes: 1024 ** 3 });
    await waitForText(page, "1 GB free");
    expect(textOf(page.querySelector('.settings-row [role="status"]'))).toBe("Available");
    expect(probesOf(request)).toEqual([
      ["storage.locations.probe", { name: "offsite" }, expect.anything()],
    ]);
  });

  it("shows why a check failed", async () => {
    const { page, request } = await mount(async () => ({
      targets: [],
      schedules: [],
      locations: [offsite],
    }));
    await waitForText(page, "offsite");
    request.mockRejectedValueOnce(new Error("Mount is gone"));
    use(page, "Check offsite");
    await waitForText(page, "filesystem · Mount is gone");
  });

  it("shows a failed read, recovers on refresh, and needs read access", async () => {
    const failed = createDeferred<BackupStatusResult>();
    let status = () => failed.promise;
    const { page, client, gateway, publish } = await mount(() => status());
    await waitForText(page, "Loading backups…");
    failed.reject(new Error("Backup history unavailable"));
    await waitForText(page, "Backup history unavailable", '[role="alert"]');

    status = async () => ({ targets: [], schedules: [], locations: [] });
    use(page, "Refresh backups");
    await waitForText(page, "No backups yet. openclaw backup enable --to <location>");

    const hello = gateway.snapshot.hello!;
    publish(true, client, { ...hello, auth: { ...hello.auth, scopes: [] } });
    await waitForText(page, "You need read access to view backups.");
    expect(page.textContent).not.toContain("No backups yet.");
  });

  it("discards status and checks from the previous connection", async () => {
    const { page, client, publish, request } = await mount(async () => ({
      targets: [],
      schedules: [],
      locations: [offsite],
    }));
    const probe = createDeferred<unknown>();
    request.mockReturnValueOnce(probe.promise);
    await waitForText(page, "offsite");
    use(page, "Check offsite");
    expect(page.textContent).toContain("Checking…");

    const stale = createDeferred<BackupStatusResult>();
    request.mockReturnValueOnce(stale.promise);
    use(page, "Refresh backups");
    publish(false, client, null);
    expect(page.textContent).not.toContain("Checking…");
    expect(buttonNamed(page, "Check offsite")).toHaveProperty("disabled", true);
    probe.resolve({ state: "ok", freeBytes: 1024 ** 3 });
    stale.resolve({ targets: [], schedules: [], locations: [{ ...offsite, name: "old-host" }] });
    await Promise.all([probe.promise, stale.promise]);
    flush();
    expect(page.textContent).not.toContain("old-host");

    publish(true, client);
    await waitForSettled(() =>
      expect(buttonNamed(page, "Check offsite")).toHaveProperty("disabled", false),
    );
    expect(page.textContent).not.toContain("1 GB free");
    expect(page.textContent).not.toContain("old-host");
  });
});
