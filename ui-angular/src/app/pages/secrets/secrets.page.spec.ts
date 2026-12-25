import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { DEFAULT_GATEWAY_REQUEST_TIMEOUT_MS } from "@openclaw/gateway-client/browser";
import type { SecretStoreEntry } from "@openclaw/gateway-protocol";
import { i18n } from "@ui/i18n/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { NavigationService } from "../../core/routing/navigation.service";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { overlaySettled, prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { SecretsPage } from "./secrets.page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const METHODS = ["secrets.store.list", "secrets.store.set", "secrets.store.delete"];
const deadline = { timeoutMs: DEFAULT_GATEWAY_REQUEST_TIMEOUT_MS };
const base = { scopeKind: "team", scopeId: "", createdAtMs: 1, updatedAtMs: 2 } as const;

const envEntry = (name: string): SecretStoreEntry => ({
  ...base,
  name,
  kind: "env",
  value: "https://service.example.test",
});

const protectedEntry = {
  ...base,
  name: "PARTNER_TOKEN",
  kind: "secret",
  allowedHosts: ["api.example.test"],
} satisfies SecretStoreEntry;

beforeEach(() => i18n.setLocale("en"));

const text = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();

function openPage(handler: RequestHandler, methods = METHODS, scopes = ["operator.admin"]) {
  onTestFinished(installDialogPolyfill());
  const request = vi.fn(handler);
  const source = createGatewayFixture({
    client: gatewayClient(request),
    hello: gatewayHello(methods, scopes),
  });
  const location = signal({ pathname: "/settings/secrets", search: "", hash: "" });
  const confirm = vi.fn(async () => true);
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      { provide: NavigationService, useValue: { location } },
      { provide: DialogService, useValue: { confirm } },
      {
        provide: ROUTE_PAGE,
        useValue: { location, connect: (next: RoutePageSource) => (route = next) },
      },
    ],
  });
  const fixture = TestBed.createComponent(SecretsPage);
  fixture.componentRef.setInput("routeId", "secrets");
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  TestBed.tick();
  const find = <T extends Element = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector);
  const get = <T extends Element = HTMLElement>(selector: string) => {
    const element = find<T>(selector);
    if (!element) throw new Error(`Nothing matches ${selector}`);
    return element;
  };
  const settled = (assertion: () => void) =>
    vi.waitFor(() => {
      TestBed.tick();
      assertion();
    });
  const buttons = (label: string, scope: ParentNode = root) =>
    [...scope.querySelectorAll<HTMLElement & { disabled: boolean }>("button, cds-button")].filter(
      (element) => text(element) === label,
    );
  const button = (label: string, scope?: ParentNode) => {
    const [found] = buttons(label, scope);
    if (!found) throw new Error(`There is no button "${label}"`);
    return found;
  };
  const press = (element: HTMLElement) => {
    element.click();
    TestBed.tick();
  };
  const type = (selector: string, value: string) => {
    const field = get<HTMLInputElement | HTMLTextAreaElement>(selector);
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    TestBed.tick();
  };
  const row = (name: string) => get(`[role="listitem"][aria-label="${name}"]`);
  /** The actions that the menu of an entry offers. */
  const openMenu = async (name: string) => {
    const trigger = row(name).querySelector<HTMLButtonElement>(
      `button[aria-label="Actions: ${name}"]`,
    )!;
    if (trigger.getAttribute("aria-expanded") !== "true") press(trigger);
    await settled(() => expect(trigger.getAttribute("aria-expanded")).toBe("true"));
    await overlaySettled();
    TestBed.tick();
    const items = [...row(name).querySelectorAll<HTMLElement>('[role="menuitem"]')];
    return new Map(items.map((item) => [text(item)!, item]));
  };
  const openHosts = async () => {
    const menu = await openMenu(protectedEntry.name);
    press(menu.get("Edit allowed hosts")!);
    await settled(() => expect(dialog()?.getAttribute("aria-label")).toBe("Edit allowed hosts"));
  };
  const dialog = () => find<HTMLDialogElement>("openclaw-modal-dialog dialog");
  const submit = () => get<HTMLButtonElement>('.secrets-store-dialog button[type="submit"]');
  return {
    root,
    request,
    source,
    location,
    confirm,
    route: () => route!,
    fixture,
    find,
    get,
    settled,
    buttons,
    button,
    press,
    type,
    row,
    openMenu,
    openHosts,
    dialog,
    submit,
    shows: (part: string) => settled(() => expect(text(root)).toContain(part)),
  };
}

const list = (...entries: SecretStoreEntry[]) =>
  vi.fn<RequestHandler>(async () => ({ ownerId: "owner", entries }));

describe("the list of secrets", () => {
  it("says the store is empty instead of repeating the page name", async () => {
    const page = openPage(list());
    await page.settled(() => {
      expect(text(page.find(".settings-empty"))).toBe("No secrets yet. Docs");
    });
    expect(page.get<HTMLAnchorElement>(".settings-empty cds-link")).toMatchObject({
      href: "https://docs.openclaw.ai/gateway/secrets#shared-secret-store",
    });
    expect(page.route().status()).toEqual({ kind: "ready" });
    page.route().reload!();
    await page.settled(() => expect(page.request).toHaveBeenCalledTimes(2));
  });

  it("retains a confirmed empty inventory alongside a later read error, and retries", async () => {
    let failing = false;
    const page = openPage(async () => {
      if (failing) throw new Error("Refresh failed");
      return { entries: [] };
    });
    await page.shows("No secrets yet.");
    failing = true;
    page.route().reload!();
    await page.settled(() => {
      expect(text(page.find('[role="alert"]'))).toContain("Refresh failed");
    });
    expect(text(page.find(".settings-empty"))).toContain("No secrets yet.");
    failing = false;
    page.press(page.button("Retry"));
    await page.settled(() => expect(page.find('[role="alert"]')).toBeNull());
  });

  it.each([
    [[], ["operator.admin"], "Update the Gateway to manage secrets here."],
    [METHODS, ["operator.read"], "Only admins can manage secrets. Ask an admin for access."],
  ])(
    "says why secrets are unavailable, without a section or a count",
    (methods, scopes, reason) => {
      const page = openPage(list(), methods, scopes);
      expect(text(page.find('.settings-empty [role="status"]'))).toBe(reason);
      expect(text(page.find(".settings-section__heading"))).toBe("");
      expect(page.find("cds-button")).toBeNull();
      expect(page.request).not.toHaveBeenCalled();
    },
  );

  it("never renders a secret value even when hostile input carries one", async () => {
    const env = { ...envEntry("SERVICE_URL"), updatedBy: "Operator" };
    const secret = {
      ...protectedEntry,
      name: "SERVICE_API_KEY",
      value: "must-never-render",
      updatedBy: "Operator",
    };
    const page = openPage(list(secret, env));
    await page.shows("https://service.example.test");
    expect(document.documentElement.innerHTML).not.toContain("must-never-render");
    expect(text(page.root)).toContain("api.example.test");
    expect(text(page.row("SERVICE_API_KEY"))).toContain("Protected secret");
    expect(text(page.row("SERVICE_URL"))).toContain("Agent-readable environment");
    const menu = await page.openMenu("SERVICE_API_KEY");
    page.press(menu.get("Edit")!);
    await page.settled(() => expect(page.dialog()).not.toBeNull());
    expect(page.get<HTMLTextAreaElement>('textarea[name="value"]').value).toBe("");
    expect(document.documentElement.innerHTML).not.toContain("must-never-render");
  });

  it("marks each row for the search and cuts a long name before its end", async () => {
    const page = openPage(list(envEntry("SOME_VERY_LONG_SERVICE_URL")));
    await page.shows("https://service.example.test");
    const row = page.row("SOME_VERY_LONG_SERVICE_URL");
    expect(row.querySelector(".settings-row")?.id).toBe(
      "secretsPage.entries.SOME_VERY_LONG_SERVICE_URL",
    );
    const parts = [...row.querySelectorAll(".secrets-store__env-name > span")];
    expect(parts.map((part) => part.textContent)).toEqual(["SOME_VERY_LONG_SERVICE", "_URL"]);
  });

  it("hides what the gateway does not offer", async () => {
    const page = openPage(list(envEntry("SERVICE_URL")), ["secrets.store.list"]);
    await page.shows("SERVICE_URL");
    expect(page.find("button")).toBeNull();
    expect(page.find("cds-button")).toBeNull();
  });

  it("uses the current system timezone for refreshed inventory timestamps", async () => {
    const NativeDateTimeFormat = Intl.DateTimeFormat;
    let timeZone = "UTC";
    const formatter = vi
      .spyOn(Intl, "DateTimeFormat")
      .mockImplementation(function (locales, options) {
        return new NativeDateTimeFormat(locales, { ...options, timeZone });
      });
    onTestFinished(() => formatter.mockRestore());
    const updatedAtMs = Date.UTC(2026, 0, 1, 12);
    let entry: SecretStoreEntry = { ...envEntry("SERVICE_URL"), updatedAtMs };
    const page = openPage(async () => ({ entries: [entry] }));
    const expected = (ms: number) =>
      new NativeDateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone }).format(
        ms,
      );
    await page.settled(() => {
      expect(page.find<HTMLTimeElement>("time")?.title).toBe(expected(updatedAtMs));
    });
    timeZone = "America/Los_Angeles";
    entry = { ...entry, updatedAtMs: updatedAtMs + 60_000 };
    page.route().reload!();
    await page.settled(() => {
      expect(page.find<HTMLTimeElement>("time")?.title).toBe(expected(updatedAtMs + 60_000));
    });
  });

  it("keeps every allowed host and who updated it, and omits empty hosts", async () => {
    const hosts = Array.from({ length: 8 }, (_, index) => `host-${index}.example.com`);
    const page = openPage(
      list(
        { ...protectedEntry, name: "MANY_HOSTS", allowedHosts: hosts, updatedBy: "Operator" },
        { ...protectedEntry, name: "NO_HOSTS", allowedHosts: [] },
      ),
    );
    await page.shows("MANY_HOSTS");
    for (const host of hosts) expect(text(page.row("MANY_HOSTS"))).toContain(host);
    expect(page.row("MANY_HOSTS").querySelector("time")?.textContent).toContain("Operator");
    expect(page.row("NO_HOSTS").querySelector(".secrets-store__value")).toBeNull();
    expect(page.row("NO_HOSTS").querySelector(".secrets-store__separator")).toBeNull();
  });

  it("asks before it deletes an entry, and says that it is gone", async () => {
    let entries = [envEntry("SERVICE_URL")];
    const page = openPage(async (method) => {
      if (method === "secrets.store.delete") entries = [];
      return { ok: true, entries };
    });
    await page.shows("SERVICE_URL");
    page.confirm.mockResolvedValueOnce(false);
    page.press((await page.openMenu("SERVICE_URL")).get("Delete")!);
    await page.settled(() => {
      expect(page.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Delete SERVICE_URL?",
          message: "The stored value can’t be recovered.",
          danger: true,
        }),
      );
    });
    expect(page.request).toHaveBeenCalledOnce();
    await page.settled(() => {
      expect(page.row("SERVICE_URL").querySelector("button")?.disabled).toBe(false);
    });
    page.press((await page.openMenu("SERVICE_URL")).get("Delete")!);
    await page.settled(() => {
      expect(text(page.find('[role="status"]'))).toContain("Deleted SERVICE_URL.");
      expect(text(page.find(".settings-empty"))).toContain("No secrets yet.");
    });
  });

  it("goes on to the next entry after a deletion, and to the one before from the last", async () => {
    let entries = ["ONE", "TWO", "THREE"].map(envEntry);
    const page = openPage(async (method, params) => {
      if (method === "secrets.store.delete") {
        const { name } = params as { name: string };
        entries = entries.filter((entry) => entry.name !== name);
      }
      return { ok: true, entries };
    });
    await page.shows("THREE");
    const trigger = (name: string) => page.row(name).querySelector("button");
    const remove = async (name: string, next: string) => {
      page.press((await page.openMenu(name)).get("Delete")!);
      await page.settled(() => expect(document.activeElement).toBe(trigger(next)));
      expect(entries.map((entry) => entry.name)).not.toContain(name);
    };
    await remove("TWO", "THREE");
    await remove("THREE", "ONE");
  });
});

describe("the editor of an entry", () => {
  it.each(["reconnect", "route"])(
    "retires connection-scoped reads and saves on %s",
    async (exit) => {
      const stale = Promise.withResolvers<unknown>();
      const page = openPage(() => stale.promise);
      expect(page.find('[role="status"][aria-busy="true"]')).not.toBeNull();
      const saves = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
      let saveCount = 0;
      page.source.publish({ phase: "reconnecting" });
      TestBed.tick();
      page.source.publish({
        phase: "connected",
        client: gatewayClient(async (method) =>
          method === "secrets.store.list"
            ? { entries: [envEntry("CURRENT_URL")] }
            : saves[saveCount++]?.promise,
        ),
      });
      await page.shows("CURRENT_URL");
      stale.resolve({ entries: [envEntry("STALE_URL")] });
      await stale.promise;
      TestBed.tick();
      expect(text(page.root)).not.toContain("STALE_URL");

      page.press(page.button("Add"));
      await page.settled(() => expect(page.dialog()?.open).toBe(true));
      expect(document.activeElement).toBe(page.get('input[name="name"]'));
      page.type('input[name="name"]', "api_token");
      page.type('textarea[name="value"]', "https://example.test");
      expect(page.get<HTMLInputElement>('input[name="name"]').value).toBe("API_TOKEN");
      expect(page.get("cds-radio-button-group")).toMatchObject({ value: "secret" });
      expect(page.submit().disabled).toBe(false);
      page.press(page.submit());
      await page.settled(() => expect(text(page.submit())).toBe("Saving…"));
      expect(page.submit().getAttribute("aria-busy")).toBe("true");
      page.press(page.submit());
      expect(saveCount).toBe(1);
      // Escape while it is saving keeps the editor and what was typed.
      page.dialog()!.dispatchEvent(new Event("cancel", { bubbles: false, cancelable: true }));
      TestBed.tick();
      expect(page.get<HTMLTextAreaElement>('textarea[name="value"]').value).toBe(
        "https://example.test",
      );
      saves[0]!.reject(new Error("Synthetic save unavailable"));
      await page.settled(() => expect(text(page.submit())).toBe("Save"));
      expect(text(page.dialog()!.querySelector('[role="alert"]'))).toContain(
        "Synthetic save unavailable",
      );
      expect(page.get<HTMLInputElement>('input[name="name"]').value).toBe("API_TOKEN");
      page.press(page.submit());
      expect(saveCount).toBe(2);
      if (exit === "reconnect") {
        page.source.publish({
          client: gatewayClient(async () => ({ entries: [envEntry("REPLACEMENT_URL")] })),
        });
        await page.shows("REPLACEMENT_URL");
        expect(page.find("openclaw-modal-dialog")).toBeNull();
      } else {
        page.fixture.destroy();
      }
      saves[1]!.reject(new Error("Retired save unavailable"));
      await saves[1]!.promise.catch(() => undefined);
      TestBed.tick();
      expect(document.body.textContent).not.toContain("Retired save unavailable");
      page.fixture.destroy();
      const retired = vi.fn<RequestHandler>(async () => ({ entries: [] }));
      page.source.publish({ client: gatewayClient(retired) });
      TestBed.tick();
      expect(retired).not.toHaveBeenCalled();
    },
  );

  it("asks for hosts only for a protected secret, and forgets what was typed on closing", async () => {
    const page = openPage(list(envEntry("SERVICE_URL")));
    await page.shows("SERVICE_URL");
    page.press((await page.openMenu("SERVICE_URL")).get("Edit")!);
    await page.settled(() => expect(page.dialog()).not.toBeNull());
    expect(page.get<HTMLInputElement>('input[name="name"]').readOnly).toBe(true);
    expect(page.find('textarea[name="allowed-hosts"]')).toBeNull();
    const group =
      page.get<HTMLElementTagNameMap["cds-radio-button-group"]>("cds-radio-button-group");
    group.value = "secret";
    group.dispatchEvent(
      new CustomEvent("cds-radio-button-group-changed", { detail: { value: "secret" } }),
    );
    TestBed.tick();
    const hosts = page.get<HTMLTextAreaElement>('textarea[name="allowed-hosts"]');
    expect(document.getElementById(hosts.getAttribute("aria-describedby")!)?.textContent).toContain(
      "Exact hostnames only",
    );
    page.type('textarea[name="value"]', "typed-secret");
    page.press(page.button("Cancel"));
    expect(page.find("openclaw-modal-dialog")).toBeNull();
    page.press(page.button("Add"));
    await page.settled(() => expect(page.dialog()).not.toBeNull());
    expect(page.get<HTMLTextAreaElement>('textarea[name="value"]').value).toBe("");
  });

  it("keeps the cursor in the middle of a name", async () => {
    const page = openPage(list());
    await page.shows("No secrets yet.");
    page.press(page.button("Add"));
    const field = page.get<HTMLInputElement>('input[name="name"]');
    page.type('input[name="name"]', "AB");
    field.value = "AxB";
    field.setSelectionRange(2, 2);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    TestBed.tick();
    expect(field.value).toBe("AXB");
    expect(field.selectionStart).toBe(2);
  });

  it("counts the secrets of a bulk text and refuses names that are not allowed", async () => {
    const saved: unknown[] = [];
    const page = openPage(async (method, params) => {
      if (method === "secrets.store.set") saved.push(params);
      return { ok: true, reloaded: true, entries: [] };
    });
    await page.shows("No secrets yet.");
    page.press(page.button("Bulk add"));
    expect(page.submit().disabled).toBe(true);
    page.type('textarea[name="bulk-values"]', "SERVICE_URL=https://a.test\nAPI_TOKEN=synthetic");
    expect(text(page.find(".secrets-store-bulk__summary"))).toBe("1 protected secret detected");
    expect(page.submit().disabled).toBe(false);
    page.type('textarea[name="bulk-values"]', "1BAD=x");
    expect(text(page.dialog()!.querySelector('[role="alert"]'))).toContain("1BAD");
    expect(page.submit().disabled).toBe(true);
    page.type('textarea[name="bulk-values"]', "SERVICE_URL=https://a.test");
    page.press(page.submit());
    await page.shows("Entries saved: 1");
    expect(saved).toHaveLength(1);
    expect(page.find("openclaw-modal-dialog")).toBeNull();
  });
});

describe("the editor of allowed hosts", () => {
  it("changes or clears a protected allowlist without using the value, and retains an acknowledged save after a list error", async () => {
    const inventory = { ownerId: "state-owner", entries: [protectedEntry, envEntry("REGION")] };
    let listCalls = 0;
    const page = openPage(async (method) => {
      if (method === "secrets.store.allowedHosts") return { ok: true, reloaded: false };
      listCalls += 1;
      if (listCalls === 2) throw new Error("Inventory temporarily unavailable");
      return listCalls === 1
        ? inventory
        : { ...inventory, entries: [{ ...protectedEntry, allowedHosts: [] }, envEntry("REGION")] };
    });
    await page.shows("REGION");
    expect([...(await page.openMenu("REGION")).keys()]).toEqual(["Edit", "Delete"]);
    await page.openHosts();
    const hosts = () => page.get<HTMLTextAreaElement>('textarea[name="allowed-hosts"]');
    expect(hosts().value).toBe("api.example.test");
    expect(document.activeElement).toBe(hosts());
    expect(page.dialog()!.querySelector('[name="value"], [name="access-mode"]')).toBeNull();
    page.type('textarea[name="allowed-hosts"]', "");
    page.press(page.submit());
    await page.shows("Saved allowed hosts for PARTNER_TOKEN.");
    expect(page.find("openclaw-modal-dialog")).toBeNull();
    expect(page.request).toHaveBeenCalledWith(
      "secrets.store.allowedHosts",
      {
        name: protectedEntry.name,
        expectedOwnerId: "state-owner",
        expectedEntry: { createdAtMs: 1, updatedAtMs: 2, allowedHosts: ["api.example.test"] },
        allowedHosts: [],
      },
      deadline,
    );
    await page.shows("Inventory temporarily unavailable");
    page.press(page.button("Retry"));
    await page.settled(() => expect(page.buttons("Retry")).toHaveLength(0));
    await page.openHosts();
    expect(hosts().value).toBe("");
    expect(page.request.mock.calls.map(([method]) => method)).toEqual([
      "secrets.store.list",
      "secrets.store.allowedHosts",
      "secrets.store.list",
      "secrets.store.list",
    ]);
  });

  it.each(["entry", "owner", "saved", "deleted", "env"])("protects a %s draft", async (changed) => {
    const gone = changed === "deleted" || changed === "env";
    const retry = changed === "owner" || changed === "saved";
    const saved = changed === "saved";
    const message = saved
      ? "Secret store entry was saved, but post-write runtime refresh failed. Resolve provider errors and retry secrets.reload."
      : "The protected secret changed.";
    const latest = {
      ...protectedEntry,
      updatedAtMs: 3,
      allowedHosts: [saved ? "draft.example.test" : "changed.example.test"],
    };
    const before = { ownerId: "original", entries: [protectedEntry] };
    const after =
      changed === "owner" ? { ...before, ownerId: "different" } : { ...before, entries: [latest] };
    let listCalls = 0;
    const page = openPage(async (method) => {
      if (method === "secrets.store.allowedHosts") throw new Error(message);
      listCalls += 1;
      if (listCalls === 2 && retry) throw new Error("Failed to refresh");
      if (listCalls > 1 && gone) {
        return { ...before, entries: changed === "env" ? [envEntry(protectedEntry.name)] : [] };
      }
      return listCalls === 1 ? before : after;
    });
    await page.shows(protectedEntry.name);
    await page.openHosts();
    page.type('textarea[name="allowed-hosts"]', "draft.example.test");
    page.press(page.submit());
    if (retry) {
      await page.shows("Reload secrets list");
      page.type('textarea[name="allowed-hosts"]', "revised.example.test");
      page.press(page.button("Reload secrets list", page.dialog()!));
    }
    await page.shows("Close this editor");
    const alerts = page.dialog()!.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(text(alerts[0])).toContain(message);
    expect(text(alerts[0])).toContain(
      gone ? "review the current secrets list" : "reopen it to review the latest hosts",
    );
    expect(page.get<HTMLTextAreaElement>('textarea[name="allowed-hosts"]').value).toBe(
      retry ? "revised.example.test" : "draft.example.test",
    );
    expect(page.submit().disabled).toBe(true);
    page.press(page.submit());
    expect(
      page.request.mock.calls.filter(([method]) => method !== "secrets.store.list"),
    ).toHaveLength(1);
    page.press(page.button("Cancel"));
    if (!gone) {
      await page.openHosts();
      expect(page.get<HTMLTextAreaElement>('textarea[name="allowed-hosts"]').value).toBe(
        after.entries[0]?.allowedHosts.join("\n"),
      );
      expect(page.submit().disabled).toBe(false);
    }
  });

  it("keeps the inventory usable on a Gateway without owner metadata", async () => {
    const page = openPage(async () => ({ entries: [protectedEntry] }));
    await page.shows(protectedEntry.name);
    expect(page.request).toHaveBeenCalledExactlyOnceWith("secrets.store.list", {}, deadline);
    expect([...(await page.openMenu(protectedEntry.name)).keys()]).toEqual(["Edit", "Delete"]);
    expect(page.find('[role="alert"]')).toBeNull();
  });

  it("recovers a failed host edit without sending a second write until Save", async () => {
    let listCalls = 0;
    let saveCalls = 0;
    const page = openPage(async (method) => {
      if (method === "secrets.store.allowedHosts") {
        saveCalls += 1;
        if (saveCalls === 1) throw new Error("Host update unavailable");
        return { ok: true, reloaded: false };
      }
      listCalls += 1;
      if (listCalls === 2) throw new Error("Failed to refresh");
      return { ownerId: "current-owner", entries: [protectedEntry] };
    });
    await page.shows(protectedEntry.name);
    await page.openHosts();
    const draft = "new.example.test, api.example.test\nnew.example.test";
    page.type('textarea[name="allowed-hosts"]', draft);
    page.press(page.submit());
    await page.shows("Host update unavailable");
    expect(page.submit().disabled).toBe(true);
    page.press(page.button("Reload secrets list", page.dialog()!));
    await page.settled(() => expect(page.submit().disabled).toBe(false));
    expect(page.get<HTMLTextAreaElement>('textarea[name="allowed-hosts"]').value).toBe(draft);
    expect(text(page.dialog())).toContain("Host update unavailable");
    expect(text(page.dialog())).toContain("Check your draft before choosing Save again");
    expect(saveCalls).toBe(1);
    page.press(page.submit());
    await page.shows("Saved allowed hosts for PARTNER_TOKEN.");
    expect(
      page.request.mock.calls.filter(([method]) => method === "secrets.store.allowedHosts"),
    ).toEqual(
      Array.from({ length: 2 }, () => [
        "secrets.store.allowedHosts",
        {
          name: protectedEntry.name,
          expectedOwnerId: "current-owner",
          expectedEntry: { createdAtMs: 1, updatedAtMs: 2, allowedHosts: ["api.example.test"] },
          allowedHosts: ["new.example.test", "api.example.test"],
        },
        deadline,
      ]),
    );
  });
});
