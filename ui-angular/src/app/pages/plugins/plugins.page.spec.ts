import { computed, type EnvironmentProviders, type Provider, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { buildCapabilityConsentErrorDetails } from "@ui/../../packages/gateway-protocol/src/capability-consent-error-details.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { gatewayRequestError } from "@ui/test-helpers/gateway-errors.test-support.ts";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogDom } from "../../shared/dialogs/testing/dialog-dom";
import { DialogService } from "../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../core/dialogs/ui-dialogs";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { waitForSettled as waitForState } from "../agents/state/testing/page-root";
import { openPluginPage } from "./detail/testing/mount-plugin-view";
import { PluginsPage } from "./plugins.page";
import { catalogEntry, catalogInput } from "./state/testing/catalog-fixtures";
import {
  createDiscoveryDetail,
  createInspectResult,
  createPlugin,
  createPluginsRouteLocation,
  createResult,
} from "./state/testing/plugin-fixtures";
import { PluginsPageService } from "./state/plugins-page.service";
import { loadPluginsRouteData } from "./state/route";

let dom: ReturnType<typeof installDialogDom>;
// The code of the lazy parts, so that no test waits for it.
beforeAll(() =>
  Promise.all([import("./detail/catalog-detail"), import("./detail/installed-detail")]),
);
beforeEach(async () => {
  dom = installDialogDom();
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
  await i18n.setLocale("en");
});
afterEach(() => dom.restore());

/** Dialogs and lists also wait for animation frames. */
const waitForSettled = <T>(assertion: () => T) =>
  waitForState(async () => {
    await dom.completeFrames();
    return assertion();
  });

const installed = createPlugin({ enabled: true, state: "enabled" });
const catalogAnswers = {
  "plugins.catalog.browse": () => ({ items: [catalogEntry("calendar")] }),
  "plugins.catalog.categories": () => ({ categories: catalogInput().discovery.categories }),
  "plugins.inspect": () => createInspectResult(),
};

async function mount(
  options: Partial<Parameters<typeof openPluginPage>[0]> & { url: string },
  service: { openingPrompt?: boolean; tabs?: readonly PluginsHubTab[] } = {},
  providers: (EnvironmentProviders | Provider)[] = [],
) {
  const connected: RoutePageSource[] = [];
  let provided: unknown;
  TestBed.overrideComponent(PluginsPage, {
    set: {
      providers: [
        {
          provide: PluginsPageService,
          useFactory: () => provided,
        },
      ],
    },
  });
  TestBed.configureTestingModule({
    providers: [
      ...providers,
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("plugins"),
          location: signal(createPluginsRouteLocation(options.url)),
          presented: signal(true),
          connect: (source: RoutePageSource) => connected.push(source),
        },
      },
    ],
  });
  const test = openPluginPage({
    surface: options.url.startsWith("/settings") ? "settings" : "discovery",
    list: createResult(installed),
    ...options,
    answers: { ...catalogAnswers, ...options.answers },
  });
  const { detail, page, view } = test;
  provided = {
    detail,
    page,
    view,
    state: computed(() => page.read(), { equal: () => false }),
    openingPrompt: signal(service.openingPrompt ?? false),
    hubTabs: signal(service.tabs ?? []),
  };
  const fixture = TestBed.createComponent(PluginsPage);
  fixture.componentRef.setInput("routeId", "plugins");
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  fixture.autoDetectChanges();
  const find = <T extends Element = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector);
  return {
    ...test,
    connected,
    find,
    root,
    heading: () => find("h1")?.textContent?.trim(),
    shown: (selector: string) =>
      waitForSettled(() => {
        const element = find(selector);
        expect(element).not.toBeNull();
        return element!;
      }),
  };
}

describe("the hub", () => {
  it("shows the catalog with its filters and the way to the settings", async () => {
    const page = await mount({ url: "/plugins" });
    await page.shown('[data-plugin-id="calendar"]');
    expect(page.heading()).toBe("Plugins");
    expect(page.find("app-plugin-catalog-filter-menu")).not.toBeNull();
    const panel = page.find("#plugins-hub-panel")!;
    expect(panel.getAttribute("role")).toBeNull();
    expect(page.connected.map(({ status }) => status())).toEqual([{ kind: "ready" }]);
    page.find('button[aria-label="Plugin settings"]')!.click();
    expect(page.context.navigate).toHaveBeenCalledOnce();
  });

  it("is a tab panel inside the native apps", async () => {
    const page = await mount({ url: "/plugins" }, { tabs: ["plugins", "skills"] });
    const panel = page.find("#plugins-hub-panel")!;
    expect(panel.getAttribute("role")).toBe("tabpanel");
    const tab = document.getElementById(panel.getAttribute("aria-labelledby")!);
    expect(tab?.textContent?.trim()).toBe("Plugins");
    page.find("#plugins-tab-skills")!.click();
    await waitForSettled(() => expect(page.context.navigate).toHaveBeenCalledWith("skills"));
  });

  it("keeps the catalog and says why the installed plugins are missing", async () => {
    let attempts = 0;
    const page = await mount({
      url: "/plugins",
      answers: {
        "plugins.list": () => {
          attempts += 1;
          if (attempts === 1) {
            throw new Error("Inventory unavailable");
          }
          return createResult(installed);
        },
      },
    });
    const alert = await page.shown("app-plugin-retry-error");
    expect(alert.textContent).toContain("Inventory unavailable");
    alert.querySelector<HTMLElement>("button, cds-button")!.click();
    await waitForSettled(() => expect(page.find("app-plugin-retry-error")).toBeNull());
    await page.shown('[data-plugin-id="calendar"]');
  });

  it("opens one plugin of the catalog instead of the list", async () => {
    const page = await mount({
      url: "/plugins/ch_other",
      answers: {
        "plugins.catalog.get": () =>
          createDiscoveryDetail(
            createPlugin({ id: "other", name: "Other", installed: false, state: "not-installed" }),
          ),
      },
    });
    await page.shown("app-plugin-catalog-detail");
    expect(page.find("app-plugins-hub-header")).toBeNull();
    expect(page.find("app-plugin-catalog-results")).toBeNull();
  });

  it("shows only progress while a shared example opens in a chat", async () => {
    const page = await mount({ url: "/plugins" }, { openingPrompt: true });
    expect(page.find("app-loading-state")).not.toBeNull();
    expect(page.find("app-settings-workspace")).toBeNull();
  });
});

describe("the settings", () => {
  it("lists the installed plugins below their own heading", async () => {
    const page = await mount({ url: "/settings/plugins" });
    await page.shown("article#plugins\\.entries\\.workboard");
    expect(page.heading()).toBe("Plugins");
    expect(page.find("app-plugins-hub-header")).toBeNull();
    expect(page.find("#plugins-hub-panel")).toBeNull();
  });

  it("says whether it waits for the connection, for the list or for another try", async () => {
    const list = Promise.withResolvers<never>();
    const page = await mount({
      url: "/settings/plugins",
      connected: false,
      answers: { "plugins.list": () => list.promise },
    });
    const panel = await page.shown("#plugin-settings-panel");
    await waitForSettled(() =>
      expect(panel.textContent).toContain("Reconnect to inspect plugins."),
    );
    const { client, hello } = page.source.gateway.snapshot;
    page.source.emit(client!, true, { hello });
    await page.shown("app-settings-skeleton");
    expect(panel.textContent).not.toContain("Reconnect to inspect plugins.");
    list.reject(new Error("Inventory unavailable"));
    const alert = await page.shown("app-plugin-retry-error");
    expect(alert.textContent).toContain("Inventory unavailable");
    expect(page.find("app-settings-skeleton")).toBeNull();
  });

  it("opens the page of one plugin", async () => {
    const page = await mount({ url: "/settings/plugins/workboard" });
    await page.shown("app-plugin-installed-detail");
    expect(page.find("app-plugin-settings-inventory")).toBeNull();
  });
});

describe("enabling a plugin that asks for more", () => {
  const reviewToken = "a".repeat(64);

  async function ask() {
    const page = await mount({
      url: "/settings/plugins/workboard",
      list: createResult(createPlugin()),
      answers: {
        "plugins.inspect": () => createInspectResult({ reviewToken }),
        "plugins.setEnabled": (params) => {
          if (!Object(params).acknowledgeCapabilities) {
            throw gatewayRequestError("INVALID_REQUEST", "Capabilities need a review", {
              details: buildCapabilityConsentErrorDetails({ pluginId: "workboard", reviewToken }),
            });
          }
          return { ok: true, plugin: installed, restartRequired: false };
        },
      },
    });
    await waitForSettled(() => expect(page.page.state.result).not.toBeNull());
    expect(page.find("app-plugin-consent-host")).toBeNull();
    void page.page.consent.mutateInstalledPlugin("workboard", "enable");
    const dialog = await page.shown('[data-plugin-consent="enable"]');
    await waitForSettled(() => expect(dialog.textContent).toContain("Your grants"));
    const press = (label: string) =>
      [...dialog.querySelectorAll("button")]
        .find((button) => button.textContent?.trim() === label)!
        .click();
    const writes = () =>
      page.request.mock.calls
        .filter(([method]) => method === "plugins.setEnabled")
        .map(([, params]) => params);
    return { ...page, press, writes };
  }

  it("leaves it off when the answer is no", async () => {
    const { page, press, writes } = await ask();
    press("Cancel");
    await waitForSettled(() => expect(page.consent.read().consent).toBeNull());
    expect(writes()).toHaveLength(1);
  });

  it("enables exactly what was reviewed", async () => {
    const { page, press, writes } = await ask();
    press("Enable Workboard");
    await waitForSettled(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toMatchObject({ pluginId: "workboard", enabled: true });
    expect(JSON.stringify(writes()[1])).toContain(reviewToken);
    await waitForSettled(() => expect(page.consent.read().consent).toBeNull());
  });
});

describe("removing a plugin", () => {
  const calendar = createPlugin({
    id: "calendar",
    name: "Calendar",
    origin: "global",
    enabled: true,
    state: "enabled",
    removable: true,
    catalogId: "catalog-calendar",
  });
  const available = { ...calendar, installed: false, enabled: false, removable: false };
  const other = createPlugin({ id: "other", name: "Other", installed: false });
  const entry = (plugin: typeof calendar) => {
    const detail = createDiscoveryDetail(plugin);
    detail.plugin.id = `catalog-${plugin.id}`;
    return detail;
  };

  async function remove(url: string) {
    const refreshed = Promise.withResolvers<unknown>();
    let removed = false;
    const page = await mount(
      {
        url,
        answers: {
          "plugins.list": () => createResult(removed ? available : calendar),
          "plugins.inspect": () => createInspectResult({ plugin: calendar }),
          "plugins.catalog.get": (params) =>
            Object(params).id === "catalog-other"
              ? entry(other)
              : removed
                ? refreshed.promise
                : entry(calendar),
          "plugins.uninstall": () => {
            removed = true;
            return { ok: true, pluginId: "calendar", removed: ["config entry"], warnings: [] };
          },
        },
      },
      {},
      [{ provide: DialogService, useValue: { confirm: async () => true } }, provideUiDialogs()],
    );
    const visit = (next: string) =>
      page.page.setRoute(
        loadPluginsRouteData(
          page.context,
          createPluginsRouteLocation(next),
          new AbortController().signal,
        ),
        next.startsWith("/settings") ? "settings" : "discovery",
      );
    vi.mocked(page.context.replace).mockImplementation((_, options) => visit(options!.pathname!));
    const uninstall = async () => {
      const trigger = await page.shown('button[aria-label="Uninstall Calendar"]');
      trigger.focus();
      expect(document.activeElement).toBe(trigger);
      trigger.click();
      await waitForSettled(() => expect(removed).toBe(true));
    };
    return { ...page, refreshed, uninstall, visit };
  }

  it("gives the focus to the title when its page was read again", async () => {
    const page = await remove("/plugins/catalog-calendar");
    await page.uninstall();
    page.refreshed.resolve(entry(available));
    await waitForSettled(() => {
      expect(page.find('[aria-label="Uninstall Calendar"]')).toBeNull();
      expect(document.activeElement).toBe(page.find("h1"));
    });
    expect(page.heading()).toBe("Calendar");
  });

  it("leaves the focus alone on a page that was opened meanwhile", async () => {
    const page = await remove("/plugins/catalog-calendar");
    await page.uninstall();
    page.visit("/plugins/catalog-other");
    await waitForSettled(() => expect(page.heading()).toBe("Other"));
    page.refreshed.reject(new Error("Retired detail"));
    await waitForSettled(() => expect(page.page.read().busy).toEqual({}));
    expect(document.activeElement).toBe(document.body);
    expect(page.root.textContent).not.toContain("Retired detail");
  });

  it("gives the focus to the title of the list that replaces the settings", async () => {
    const page = await remove("/settings/plugins/calendar");
    await page.uninstall();
    await waitForSettled(() => {
      expect(page.find("app-plugin-settings-inventory")).not.toBeNull();
      expect(document.activeElement).toBe(page.find("h1"));
    });
    expect(page.heading()).toBe("Plugins");
  });
});
