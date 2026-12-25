import { createEnvironmentInjector, EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { DEFAULT_GATEWAY_REQUEST_TIMEOUT_MS } from "@openclaw/gateway-client/browser";
import type { SecretStoreEntry } from "@openclaw/gateway-protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { SecretsPageStore } from "./secrets-page.store";

const METHODS = ["secrets.store.list", "secrets.store.set", "secrets.store.delete"];
const deadline = { timeoutMs: DEFAULT_GATEWAY_REQUEST_TIMEOUT_MS };

const envEntry = (name: string): SecretStoreEntry => ({
  name,
  kind: "env",
  value: "https://service.example.test",
  scopeKind: "team",
  scopeId: "",
  createdAtMs: 1,
  updatedAtMs: 2,
});

const protectedEntry = {
  name: "PARTNER_TOKEN",
  kind: "secret",
  scopeKind: "team",
  scopeId: "",
  createdAtMs: 1,
  updatedAtMs: 2,
  allowedHosts: ["api.example.test"],
} satisfies SecretStoreEntry;

const pages: EnvironmentInjector[] = [];

afterEach(() => {
  for (const page of pages.splice(0)) {
    page.destroy();
  }
});

function openPage(handler: RequestHandler, methods = METHODS, scopes = ["operator.admin"]) {
  const request = vi.fn(handler);
  const source = createGatewayFixture({
    client: gatewayClient(request),
    hello: gatewayHello(methods, scopes),
  });
  const location = signal({ pathname: "/settings/secrets", search: "", hash: "" });
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      { provide: NavigationService, useValue: { location } },
    ],
  });
  const injector = createEnvironmentInjector(
    [SecretsPageStore],
    TestBed.inject(EnvironmentInjector),
  );
  pages.push(injector);
  const page = injector.get(SecretsPageStore);
  TestBed.tick();
  return { page, request, source, location, injector, dialogs: TestBed.inject(DialogService) };
}

const methodsOf = (request: { mock: { calls: unknown[][] } }) =>
  request.mock.calls.map(([method]) => method);

function unexpected(method: string): never {
  throw new Error(`Unexpected method: ${method}`);
}

describe("SecretsPageStore", () => {
  it.each(["reconnect", "route"])("retires reads and saves on %s", async (exit) => {
    const stale = Promise.withResolvers<unknown>();
    const { page, source, location } = openPage(() => stale.promise);
    expect(page.phase()).toBe("loading");
    source.publish({ phase: "reconnecting" });
    expect(page.phase()).toBe("unavailable");

    const saves = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    let saveCount = 0;
    source.publish({
      phase: "connected",
      client: gatewayClient(async (method) =>
        method === "secrets.store.list"
          ? { entries: [envEntry("CURRENT_URL")] }
          : saves[saveCount++]?.promise,
      ),
    });
    await vi.waitFor(() => expect(page.phase()).toBe("ready"));
    stale.resolve({ entries: [envEntry("STALE_URL")] });
    await stale.promise;
    await Promise.resolve();
    expect(page.entries().map((entry) => entry.name)).toEqual(["CURRENT_URL"]);

    page.openEntry();
    page.patchDraft({ name: "api_token" });
    page.patchDraft({ value: "https://example.test" });
    expect(page.draft()).toMatchObject({ name: "API_TOKEN", kind: "secret" });
    const first = page.submit();
    expect(page.busy()).toBe(true);
    expect(page.canSubmit()).toBe(false);
    page.closeDialog();
    expect(page.dialogMode()).toBe("add");
    saves[0]?.reject(new Error("Synthetic save unavailable"));
    await first;
    expect(page.busy()).toBe(false);
    expect(page.formError()).toContain("Synthetic save unavailable");
    expect(page.draft().name).toBe("API_TOKEN");
    expect(page.canSubmit()).toBe(true);

    const second = page.submit();
    expect(saveCount).toBe(2);
    if (exit === "reconnect") {
      source.publish({
        client: gatewayClient(async () => ({ entries: [envEntry("REPLACEMENT_URL")] })),
      });
      await vi.waitFor(() => expect(page.entries()[0]?.name).toBe("REPLACEMENT_URL"));
      expect(page.dialogMode()).toBeNull();
      expect(page.draft().value).toBe("");
      expect(page.busy()).toBe(false);
    } else {
      location.set({ pathname: "/settings/profile", search: "", hash: "" });
      TestBed.tick();
    }
    await second;
    saves[1]?.reject(new Error("Retired save unavailable"));
    if (exit === "reconnect") {
      await new Promise((resolve) => setTimeout(resolve));
      expect(page.error()).toBeNull();
      expect(page.formError()).toBeNull();
    }
  });

  it("stops with its page", () => {
    const { page, source, injector } = openPage(async () => ({ entries: [] }));
    page.openEntry();
    page.patchDraft({ name: "API_KEY", value: "synthetic" });
    pages.splice(0);
    injector.destroy();
    expect(page.draft().value).toBe("");
    const request = vi.fn(async () => ({ entries: [] }));
    source.publish({ client: gatewayClient(request) });
    expect(request).not.toHaveBeenCalled();
  });

  it("drops typed values when an editor closes or saves", async () => {
    const { page } = openPage(async (method) =>
      method === "secrets.store.list" ? { entries: [] } : { ok: true, warningCount: 2 },
    );
    await vi.waitFor(() => expect(page.phase()).toBe("empty"));
    page.openBulk();
    page.setBulkRaw("API_TOKEN=synthetic\nREGION=west");
    expect([page.bulkEntryCount(), page.bulkSecretCount()]).toEqual([2, 1]);
    page.closeDialog();
    expect(page.bulkRaw()).toBe("");
    page.openEntry();
    page.patchDraft({ name: "API_TOKEN", value: "synthetic" });
    await page.submit();
    expect(page.dialogMode()).toBeNull();
    expect(page.draft().value).toBe("");
    expect(page.notice()).toContain("API_TOKEN");
    expect(page.notice()).toContain("2");
  });

  it("validates entries and bulk input before sending", async () => {
    const { page, request } = openPage(async () => ({ entries: [] }));
    await vi.waitFor(() => expect(page.phase()).toBe("empty"));
    page.openEntry();
    page.patchDraft({ name: "1 bad" });
    await page.submit();
    expect(page.formError()).not.toBeNull();
    page.patchDraft({ name: "API_TOKEN" });
    expect(page.formError()).toBeNull();
    await page.submit();
    expect(page.formError()).not.toBeNull();
    page.patchDraft({ value: "x".repeat(64 * 1024 + 1) });
    await page.submit();
    expect(page.formError()).not.toBeNull();
    page.openBulk();
    expect(page.canSubmit()).toBe(false);
    page.setBulkRaw("API_TOKEN=");
    await page.submit();
    expect(page.formError()).toContain("API_TOKEN: ");
    expect(methodsOf(request)).toEqual(["secrets.store.list"]);
  });

  it("keeps the chosen kind when the name changes", async () => {
    const { page } = openPage(async () => ({ entries: [] }));
    page.openEntry();
    page.patchDraft({ kind: "env" });
    page.patchDraft({ name: "API_TOKEN" });
    expect(page.draft().kind).toBe("env");
  });

  it("changes a protected allowlist and keeps the save after a list error", async () => {
    const inventory = { ownerId: "state-owner", entries: [protectedEntry, envEntry("REGION")] };
    let lists = 0;
    const { page, request } = openPage(async (method) => {
      if (method === "secrets.store.allowedHosts") {
        return { ok: true, reloaded: false };
      }
      if (method !== "secrets.store.list") {
        unexpected(method);
      }
      if (++lists === 2) {
        throw new Error("Inventory temporarily unavailable");
      }
      return lists === 1
        ? inventory
        : { ...inventory, entries: [{ ...protectedEntry, allowedHosts: [] }] };
    });
    await vi.waitFor(() => expect(page.canEditAllowedHosts()).toBe(true));
    page.openAllowedHosts(protectedEntry);
    expect(page.draft()).toMatchObject({ value: "", allowedHosts: "api.example.test" });
    page.patchDraft({ allowedHosts: "" });
    await page.submit();
    expect(page.notice()).toBe("Saved allowed hosts for PARTNER_TOKEN.");
    expect(page.dialogMode()).toBeNull();
    expect(page.error()).toContain("Inventory temporarily unavailable");
    expect(request).toHaveBeenCalledWith(
      "secrets.store.allowedHosts",
      {
        name: "PARTNER_TOKEN",
        expectedOwnerId: "state-owner",
        expectedEntry: { createdAtMs: 1, updatedAtMs: 2, allowedHosts: ["api.example.test"] },
        allowedHosts: [],
      },
      deadline,
    );
    page.reload();
    await vi.waitFor(() => expect(page.canEditAllowedHosts()).toBe(true));
    expect(page.error()).toBeNull();
    expect(methodsOf(request)).toEqual([
      "secrets.store.list",
      "secrets.store.allowedHosts",
      "secrets.store.list",
      "secrets.store.list",
    ]);
  });

  it.each(["entry", "owner", "saved", "deleted", "env"])(
    "protects a host draft: %s changed",
    async (changed) => {
      const gone = changed === "deleted" || changed === "env";
      const retry = changed === "owner" || changed === "saved";
      const before = { ownerId: "original", entries: [protectedEntry] };
      const latest = { ...protectedEntry, updatedAtMs: 3, allowedHosts: ["changed.example.test"] };
      let lists = 0;
      const { page, request } = openPage(async (method) => {
        if (method === "secrets.store.allowedHosts") {
          throw new Error("The protected secret changed.");
        }
        lists += 1;
        if (lists === 1) {
          return before;
        }
        if (lists === 2 && retry) {
          throw new Error("Failed to refresh");
        }
        if (gone) {
          return { ...before, entries: changed === "env" ? [envEntry("PARTNER_TOKEN")] : [] };
        }
        return changed === "owner"
          ? { ...before, ownerId: "different" }
          : { ...before, entries: [latest] };
      });
      await vi.waitFor(() => expect(page.canEditAllowedHosts()).toBe(true));
      page.openAllowedHosts(protectedEntry);
      page.patchDraft({ allowedHosts: "draft.example.test" });
      await page.submit();
      if (retry) {
        expect(page.hostsRecovery()).toBe("reload");
        page.patchDraft({ allowedHosts: "revised.example.test" });
        page.reload();
      }
      await vi.waitFor(() => expect(page.hostsRecovery()).toBe(gone ? "gone" : "stale"));
      expect(page.formError()).toContain("The protected secret changed.");
      expect(page.draft().allowedHosts).toBe(retry ? "revised.example.test" : "draft.example.test");
      expect(page.canSubmit()).toBe(false);
      await page.submit();
      expect(methodsOf(request).filter((method) => method !== "secrets.store.list")).toHaveLength(
        1,
      );
    },
  );

  it("offers no hosts action without owner metadata", async () => {
    const { page, request } = openPage(async () => ({ entries: [protectedEntry] }));
    await vi.waitFor(() => expect(page.phase()).toBe("ready"));
    expect(request).toHaveBeenCalledExactlyOnceWith("secrets.store.list", {}, deadline);
    expect([page.canSet(), page.canEditAllowedHosts()]).toEqual([true, false]);
    page.openAllowedHosts(protectedEntry);
    expect(page.dialogMode()).toBeNull();
  });

  it("recovers a failed host edit without a second write until Save", async () => {
    let lists = 0;
    let writes = 0;
    const { page, request } = openPage(async (method) => {
      if (method === "secrets.store.allowedHosts") {
        if (++writes === 1) {
          throw new Error("Host update unavailable");
        }
        return { ok: true, reloaded: false };
      }
      if (++lists === 2) {
        throw new Error("Failed to refresh");
      }
      return { ownerId: "current-owner", entries: [protectedEntry] };
    });
    await vi.waitFor(() => expect(page.canEditAllowedHosts()).toBe(true));
    page.openAllowedHosts(protectedEntry);
    page.patchDraft({ allowedHosts: "new.example.test, api.example.test\nnew.example.test" });
    await page.submit();
    expect(page.canSubmit()).toBe(false);
    page.reload();
    await vi.waitFor(() => expect(page.hostsRecovery()).toBe("unchanged"));
    expect(page.canSubmit()).toBe(true);
    expect(writes).toBe(1);
    await page.submit();
    expect(page.dialogMode()).toBeNull();
    expect(request).toHaveBeenCalledWith(
      "secrets.store.allowedHosts",
      expect.objectContaining({ allowedHosts: ["new.example.test", "api.example.test"] }),
      deadline,
    );
  });

  it("counts only the saves of a bulk text that were confirmed, and shows what is stored", async () => {
    let entries: SecretStoreEntry[] = [];
    const { page, request } = openPage(async (method) => {
      if (method === "secrets.store.list") return { entries };
      entries = [envEntry("AUDIT_URL")];
      throw new Error("Secret store entry was saved, but post-write runtime refresh failed.");
    });
    await vi.waitFor(() => expect(page.phase()).toBe("empty"));
    page.openBulk();
    page.setBulkRaw("AUDIT_URL=https://service.example.test");
    await page.submit();
    expect(page.formError()).toContain("OpenClaw confirmed 0 of 1 saves.");
    expect(page.formError()).toContain("entry was saved");
    expect(page.dialogMode()).toBe("bulk");
    expect(page.bulkRaw()).toContain("AUDIT_URL");
    expect(page.entries().map(({ name }) => name)).toEqual(["AUDIT_URL"]);
    page.closeDialog();
    page.reload();
    await vi.waitFor(() => expect(page.error()).toBeNull());
    expect(methodsOf(request)).toEqual([
      "secrets.store.list",
      "secrets.store.set",
      "secrets.store.list",
      "secrets.store.list",
    ]);
  });

  it.each(["the same", "another"])(
    "deletes after a reconnect of %s client only what was confirmed there",
    async (kind) => {
      let entries: SecretStoreEntry[] = [envEntry("REGION")];
      const handler: RequestHandler = async (method) => {
        if (method === "secrets.store.delete") entries = [];
        return { ok: true, entries };
      };
      const { page, source, dialogs } = openPage(handler);
      await vi.waitFor(() => expect(page.phase()).toBe("ready"));
      const answer = Promise.withResolvers<boolean>();
      vi.spyOn(dialogs, "confirm").mockReturnValueOnce(answer.promise);
      const replacement = vi.fn(handler);
      const removal = page.remove(envEntry("REGION"));
      source.publish({ phase: "reconnecting" });
      source.publish({
        phase: "connected",
        ...(kind === "another" ? { client: gatewayClient(replacement) } : {}),
      });
      await vi.waitFor(() => expect(page.phase()).toBe("ready"));
      answer.resolve(true);
      await removal;
      if (kind === "another") {
        await vi.waitFor(() =>
          expect(page.error()).toContain("OpenClaw didn’t send the delete request."),
        );
        expect(methodsOf(replacement)).toEqual(["secrets.store.list"]);
        expect(page.phase()).toBe("ready");
      } else {
        await vi.waitFor(() => expect(page.phase()).toBe("empty"));
        expect(page.notice()).toBe("Deleted REGION.");
      }
    },
  );

  it("deletes after confirmation and rechecks access", async () => {
    const { page, request, source, dialogs } = openPage(async (method) =>
      method === "secrets.store.list" ? { entries: [envEntry("REGION")] } : { ok: true },
    );
    await vi.waitFor(() => expect(page.phase()).toBe("ready"));
    const confirm = vi.spyOn(dialogs, "confirm").mockResolvedValueOnce(false);
    await page.remove(envEntry("REGION"));
    confirm.mockImplementationOnce(async () => {
      source.publish({ hello: gatewayHello(METHODS, ["operator.read"]) });
      return true;
    });
    await page.remove(envEntry("REGION"));
    expect(page.error()).not.toBeNull();
    expect(methodsOf(request)).toEqual(["secrets.store.list"]);
    source.publish({ hello: gatewayHello(METHODS) });
    confirm.mockResolvedValueOnce(true);
    await page.remove(envEntry("REGION"));
    expect(request).toHaveBeenCalledWith("secrets.store.delete", { name: "REGION" });
    expect(page.notice()).toContain("REGION");
  });

  it("explains why the list is unavailable", () => {
    const { page, source, request } = openPage(async () => ({}), METHODS, ["operator.read"]);
    const admin = page.unavailableMessage();
    source.publish({ hello: gatewayHello([]) });
    const gateway = page.unavailableMessage();
    source.publish({ phase: "reconnecting" });
    expect(new Set([admin, gateway, page.unavailableMessage()]).size).toBe(3);
    expect(request).not.toHaveBeenCalled();
  });
});
