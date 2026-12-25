import { TestBed } from "@angular/core/testing";
import type { WebSearchStatusResult, WebSearchTestResult } from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { ConfigSnapshot, ModelCatalogResult } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { REDACTED_SENTINEL, type JsonSchema } from "@ui/lib/config-form-utils.ts";
import { createInitialConfigState } from "@ui/lib/config/config-state-model.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { invalidateModelCatalogCache } from "@ui/lib/model-catalog-cache.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { installToasts } from "../agents/state/testing/page-root";
import {
  atPath,
  editInput,
  mountSearch,
  observable,
  providerPath as pathForProvider,
  searchPath,
  searchStatus,
  waitFor,
} from "./testing/search-harness";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

beforeEach(async () => {
  await i18n.setLocale("en");
  onTestFinished(installDialogPolyfill());
});

const pressEnter = (input: HTMLInputElement, init: KeyboardEventInit = {}) => {
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...init }));
  TestBed.tick();
};

describe("Search settings", () => {
  const providerPath = pathForProvider("searxng");
  const ready = searchStatus("searxng", "SearXNG", { hint: "Self-hosted search" });
  const unsafeContent = '<img src=x onerror="alert(1)">';
  const transportNotice =
    "The Gateway did not return a test result. Check the connection, then run the test again.";
  const providerNotice =
    "The search provider could not authenticate. Check its credentials and account access.";
  const incomplete = "The Gateway returned incomplete search settings.";
  // SAFETY: answers of a gateway that leaves parts out.
  const broken = (value: object) => value as unknown as WebSearchStatusResult;
  const searchResult = (overrides: Partial<WebSearchTestResult>): WebSearchTestResult => ({
    provider: "searxng",
    status: "ok",
    latencyMs: 1,
    ...overrides,
  });

  async function mount(
    options: {
      result?: WebSearchStatusResult;
      scopes?: string[];
      config?: Record<string, unknown>;
      models?: () => Promise<ModelCatalogResult>;
      status?: Promise<WebSearchStatusResult>;
      waitReady?: boolean;
      hash?: string;
    } = {},
  ) {
    let result = options.result ?? ready;
    let statusResponse = options.status;
    let testResponse: Promise<unknown> = Promise.resolve(searchResult({}));
    const page = await mountSearch({
      hello: gatewayHelloForMethods([], options.scopes ?? ["operator.admin"]),
      waitReady: options.waitReady,
      hash: options.hash,
      respond: (method) => {
        switch (method) {
          case "webSearch.status":
            return statusResponse ?? result;
          case "webSearch.test":
            return testResponse;
          case "models.list":
            return options.models?.() ?? { models: [] };
          case "plugins.credentials.inspect":
            return { baseHash: "one", credential: { kind: "missing" } };
          default:
            return {};
        }
      },
      runtime: (_gateway, snapshot) => {
        const config = options.config ?? {
          ...atPath(searchPath, { enabled: true }),
          ...atPath(providerPath, { baseUrl: "https://search.example.com" }),
        };
        const source = observable({
          ...createInitialConfigState(snapshot),
          configForm: config,
          configSnapshot: { config, hash: "one", valid: true, issues: [] } as ConfigSnapshot,
        });
        return {
          ...source,
          canPatch: true,
          ensureLoaded: vi.fn().mockResolvedValue(undefined),
          ensureSchemaLoaded: vi.fn().mockResolvedValue(undefined),
          refresh: vi.fn().mockResolvedValue(undefined),
          refreshSchema: vi.fn().mockResolvedValue(undefined),
          retry: vi.fn().mockResolvedValue(undefined),
          patchForm: vi.fn(),
          removeFormValue: vi.fn(),
          flushFormChanges: vi.fn().mockResolvedValue(true),
          discardFormValue: vi.fn().mockResolvedValue(true),
        };
      },
    });
    return {
      ...page,
      settleAll: () => page.settle(true),
      setResult: (next: WebSearchStatusResult) => {
        result = next;
      },
      setStatusResponse: (next: Promise<WebSearchStatusResult> | undefined) => {
        next?.catch(() => undefined);
        statusResponse = next;
      },
      setTestResponse: (next: Promise<unknown>) => {
        next.catch(() => undefined);
        testResponse = next;
      },
    };
  }

  it.each([
    ["an empty", {}],
    ["a routeless", { ...ready, route: undefined }],
  ])("offers a retry when the Gateway sends %s status", async (_name, partial) => {
    const page = await mount({ result: broken(partial), waitReady: false });
    await waitFor(() => expect(page.alert()).toContain(incomplete));
    expect(page.input("Search query")).toBeNull();

    page.setResult(ready);
    await page.click("Retry");
    await page.settle();
    expect(page.input("Search query")).not.toBeNull();
    expect(page.alert()).toBeNull();
  });

  it("shows the read-access denial without calling webSearch.status", async () => {
    const page = await mount({ scopes: ["operator.sessions.read"], waitReady: false });
    await waitFor(() =>
      expect(page.alert()).toContain(
        "This connection doesn’t have read access to web search settings. Ask the person who manages your access to grant it.",
      ),
    );
    expect(page.calls("webSearch.status")).toEqual([]);
  });

  it("holds the place of the page until the first status", async () => {
    const status = Promise.withResolvers<WebSearchStatusResult>();
    const page = await mount({ status: status.promise, waitReady: false });
    await waitFor(() => expect(page.calls("webSearch.status")).toHaveLength(1));
    expect(page.element.querySelector("app-settings-skeleton")).not.toBeNull();
    expect(page.route()?.status()).toEqual({ kind: "ready" });
    status.resolve(ready);
    await page.settle();
    expect(page.element.querySelector("app-settings-skeleton")).toBeNull();
  });

  it("keeps accepted controls when a refresh returns a partial status", async () => {
    const page = await mount();
    const query = page.field("Search query");
    page.setResult(broken({}));
    await page.click("Refresh search status");
    await waitFor(() => expect(page.alert()).toContain(incomplete));
    expect(page.input("Search query")).toBe(query);
  });

  it("preserves drafts through status and config read recovery", async () => {
    const page = await mount();
    const query = page.edit("Search query", "Keep my search draft", false);
    const refresh = Promise.withResolvers<WebSearchStatusResult>();
    page.setStatusResponse(refresh.promise);
    await page.click("Refresh search status");
    expect(page.calls("webSearch.status")).toHaveLength(2);
    expect(page.button("Refresh search status").disabled).toBe(true);
    expect(page.button("Refresh search status").getAttribute("aria-busy")).toBe("true");
    expect(page.button("Test search").disabled).toBe(true);
    expect(page.input("Search query")).toBe(query);
    page.expectText(i18n.t("searchPage.loading"));
    expect(page.element.querySelector("app-settings-skeleton")).toBeNull();

    refresh.reject(new Error("Synthetic transport detail"));
    await waitFor(() => expect(page.alert()).toContain("couldn’t check how this agent"));
    expect(page.notices()).toEqual([expect.stringContaining("Search status unavailable: ")]);
    page.expectNoText("Synthetic transport detail");
    expect(page.input("Search query")).toBe(query);

    const retry = Promise.withResolvers<WebSearchStatusResult>();
    page.setStatusResponse(retry.promise);
    await page.click("Retry");
    expect(page.calls("webSearch.status")).toHaveLength(3);
    expect(page.alert()).toBeNull();
    expect(page.input("Search query")).toBe(query);
    retry.resolve(ready);
    await page.settle();
    expect(page.alert()).toBeNull();
    expect(page.input("Search query")).toBe(query);
    expect(query.value).toBe("Keep my search draft");
    expect(page.calls("webSearch.test")).toHaveLength(0);

    page.runtime.state.lastError = "Could not load search settings";
    page.runtime.state.configReadFailed = true;
    page.runtime.state.configFormDirty = true;
    page.runtime.publish();
    expect(page.alert()).toContain("Refresh to read the current configuration");
    await page.click("Retry");
    await page.settle();
    expect(page.runtime.refresh).toHaveBeenCalledOnce();
    expect(page.runtime.refreshSchema).toHaveBeenCalledOnce();
    expect(page.runtime.retry).not.toHaveBeenCalled();
  });

  it("saves an unconfirmed draft again and explains a conflict", async () => {
    const page = await mount();
    page.runtime.state.configFormDirty = true;
    page.runtime.state.configAutoSaveStatus = "conflict";
    page.runtime.state.lastError = "Synthetic conflict detail";
    page.runtime.publish();
    expect(page.alert()).toContain(i18n.t("searchPage.configConflictDescription"));
    page.expectNoText("Synthetic conflict detail");
    await page.click("Retry");
    expect(page.runtime.retry).toHaveBeenCalledOnce();
    expect(page.runtime.refresh).not.toHaveBeenCalled();
  });

  it("leaves rejected and unconfirmed drafts to the shared Settings save card", async () => {
    const page = await mount();
    page.runtime.state.configFormDirty = true;
    page.runtime.state.configAutoSaveStatus = "rejected";
    page.runtime.state.lastError = "Choose a supported value.";
    page.runtime.publish();
    expect(page.alert()).toBeNull();

    page.runtime.state.configAutoSaveStatus = "error";
    page.runtime.state.lastError = "Could not confirm the save.";
    page.runtime.publish();
    expect(page.alert()).toBeNull();
    expect(page.button("Test search").disabled).toBe(true);
  });

  it.each([
    ["status", "connection"],
    ["status", "agent"],
    ["test", "connection"],
    ["test", "agent"],
  ] as const)("retires a %s response after its %s changes", async (request, change) => {
    const page = await mount();
    const originalQuery = page.field("Search query");
    const refresh = Promise.withResolvers<WebSearchStatusResult>();
    const test = Promise.withResolvers<unknown>();
    if (request === "status") {
      page.setStatusResponse(refresh.promise);
      await page.click("Refresh search status");
      expect(page.calls("webSearch.status")).toHaveLength(2);
      page.setStatusResponse(undefined);
    } else {
      page.setTestResponse(test.promise);
      await page.click("Test search");
      page.expectStatus("Searching…");
    }
    if (change === "agent") {
      page.setResult({
        ...ready,
        agentId: "scout",
        route:
          request === "test" ? { kind: "disabled", label: "Off", testable: false } : ready.route,
      });
      page.choose("search.agent", "scout");
    } else if (request === "status") {
      page.replaceConnection();
    } else {
      page.gateway.publish({ ...page.snapshot, phase: "stopped", client: null });
      TestBed.tick();
      page.expectText("Reconnect to configure search.");
      page.gateway.publish(page.snapshot);
    }
    if (request === "test") {
      await waitFor(() =>
        change === "agent"
          ? expect(page.input("Search query")).toBeNull()
          : page.expectStatus("Not tested"),
      );
    }
    expect(originalQuery.isConnected).toBe(false);
    refresh.reject(new Error("Retired search status failed"));
    test.resolve(searchResult({ content: "Obsolete success" }));
    refresh.promise.catch(() => undefined);
    await page.settleAll();
    page.expectNoText("Obsolete success", "Search succeeded");
    expect(page.alert()).toBeNull();
    expect(page.input("Search query")).not.toBe(originalQuery);
    expect(page.calls("webSearch.status").at(-1)?.[1]).toEqual({
      agentId: change === "agent" ? "scout" : "main",
    });
    expect(page.calls("webSearch.test")).toHaveLength(request === "status" ? 0 : 1);
  });

  it("preserves the localized draft across locale changes", async () => {
    await i18n.setLocale("pt-BR");
    const page = await mount();
    const query = page.field(i18n.t("searchPage.query"));
    const initialQuery = i18n.t("searchPage.queryDefault");
    expect(query.value).toBe(initialQuery);

    await i18n.setLocale("en");
    TestBed.tick();
    expect(i18n.t("searchPage.queryDefault")).not.toBe(initialQuery);
    expect(query.getAttribute("aria-label")).toBe("Search query");
    expect(query.value).toBe(initialQuery);

    editInput(query, "My search draft", false);
    await i18n.setLocale("pt-BR");
    TestBed.tick();
    expect(query.getAttribute("aria-label")).toBe(i18n.t("searchPage.query"));
    expect(query.value).toBe("My search draft");
  });

  const modelLabel = (page: { element: HTMLElement }) =>
    page.element.querySelector("app-model-picker .picker-select__trigger")?.textContent;

  it.each(["success", "failure"] as const)(
    "shows current status while the background catalog ends in %s",
    async (outcome) => {
      const catalog = Promise.withResolvers<ModelCatalogResult>();
      const page = await mount({ models: () => catalog.promise, waitReady: false });
      await waitFor(() => expect(page.select("tools.web.search.provider")).not.toBeNull());
      expect(page.element.querySelector("app-settings-skeleton")).toBeNull();
      page.expectText("Configured");
      if (outcome === "success") {
        catalog.resolve({
          models: [
            { id: "local", name: "Another model", provider: "another" },
            { id: "local", name: "Local model", provider: "example" },
          ],
        });
      } else {
        catalog.reject(new Error("Model catalog unavailable"));
      }
      await page.settle();
      await waitFor(() =>
        expect(modelLabel(page)).toContain(
          outcome === "success" ? "Agent default · Local model" : "Agent default · example/local",
        ),
      );
      expect(page.calls("webSearch.status")).toHaveLength(1);
      page.expectText("Configured");
      expect(page.alert()).toBeNull();
    },
  );

  it("updates the model picker when cold catalog discovery completes", async () => {
    let catalog: ModelCatalogResult = { models: [], pendingProviders: ["example"] };
    const page = await mount({ models: async () => catalog });
    expect(modelLabel(page)).toContain("Agent default · example/local");
    expect(page.calls("models.list")).toHaveLength(1);
    expect(page.calls("models.list")[0]?.[1]).toEqual({ agentId: "main", view: "configured" });

    catalog = { models: [{ id: "local", name: "Discovered model", provider: "example" }] };
    invalidateModelCatalogCache(page.snapshot.client!, { agentId: "main" });
    page.gateway.publishEvent({
      type: "event",
      event: "chat.metadata.changed",
      payload: { agentId: "main", modelCatalogChanged: true },
    });
    await waitFor(() => expect(modelLabel(page)).toContain("Agent default · Discovered model"));
    expect(page.calls("models.list")).toHaveLength(2);
    expect(page.calls("webSearch.status")).toHaveLength(1);
  });

  it("reads the route of a chosen model, and of the agent's own again", async () => {
    const page = await mount({
      models: async () => ({
        models: [
          { id: "local", name: "Local model", provider: "example" },
          { id: "other", name: "Other model", provider: "example" },
        ],
      }),
    });
    await waitFor(() => expect(modelLabel(page)).toContain("Local model"));
    const pick = async (value: string) => {
      page.element.querySelector<HTMLElement>("app-model-picker .picker-select__trigger")!.click();
      const option = await waitFor(() => {
        const found = document.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`);
        expect(found).not.toBeNull();
        return found!;
      });
      option.click();
      await page.settle();
    };
    await pick("example/other");
    expect(page.calls("webSearch.status").at(-1)?.[1]).toEqual({
      agentId: "main",
      modelProvider: "example",
      modelId: "other",
    });
    expect(modelLabel(page)).toContain("Other model");
    await pick("");
    expect(page.calls("webSearch.status").at(-1)?.[1]).toEqual({ agentId: "main" });
    expect(page.calls("models.list")).toHaveLength(1);
  });

  it("offers no test when the route has nothing to test", async () => {
    const page = await mount({
      result: {
        ...ready,
        route: { kind: "unavailable", label: "No search provider available", testable: false },
      },
    });
    page.expectText("No search provider available");
    page.expectNoText(i18n.t("searchPage.health"), i18n.t("searchPage.untested"));
    expect(page.button("Refresh search status").disabled).toBe(false);
  });

  it("warns on a provider route that still needs setup", async () => {
    const page = await mount({ result: searchStatus("searxng", "SearXNG", { configured: false }) });
    const route = [...page.element.querySelectorAll(".settings-row")].find((row) =>
      row.textContent.includes(i18n.t("searchPage.routeKinds.managed")),
    );
    expect(route?.querySelector('.settings-status[data-kind="warn"]')).not.toBeNull();
    expect(route?.querySelector('.settings-status[data-kind="ok"]')).toBeNull();
  });

  const twoProviders = (() => {
    const other = searchStatus("searxng", "SearXNG");
    return {
      ...other,
      providers: [
        ...other.providers,
        {
          ...other.providers[0]!,
          id: "brave",
          pluginId: "brave",
          label: "Brave",
          configured: false,
          configPath: pathForProvider("brave"),
        },
      ],
    };
  })();

  it("lists providers with their status and opens one setup at a time", async () => {
    const page = await mount({ result: twoProviders });
    const row = (label: string) => page.button(label);
    expect(row("Brave").textContent).toContain("Needs setup");
    expect(row("SearXNG").textContent).toContain("Configured");
    expect(row("SearXNG").id).toBe("search.providers.searxng");
    expect(row("SearXNG").getAttribute("aria-expanded")).toBe("false");
    await page.click("SearXNG");
    expect(row("SearXNG").getAttribute("aria-expanded")).toBe("true");
    expect(page.element.querySelectorAll("app-search-provider-setup")).toHaveLength(1);
    await page.click("Brave");
    expect(row("SearXNG").getAttribute("aria-expanded")).toBe("false");
    expect(row("Brave").getAttribute("aria-expanded")).toBe("true");
    expect(page.element.querySelectorAll("app-search-provider-setup")).toHaveLength(1);
    await page.click("Brave");
    await page.click("Refresh search status");
    await page.settle();
    expect(row("Brave").getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the provider that a link to one of its settings names", async () => {
    const page = await mount({
      result: twoProviders,
      hash: "#plugins.entries.brave.config.webSearch.apiKey",
    });
    expect(page.button("Brave").getAttribute("aria-expanded")).toBe("true");
    await page.click("SearXNG");
    expect(page.button("Brave").getAttribute("aria-expanded")).toBe("false");
    expect(page.button("SearXNG").getAttribute("aria-expanded")).toBe("true");
  });

  it("leads to the settings of a plugin and to more providers", async () => {
    const page = await mount();
    await page.click("SearXNG");
    const link = page.button("All provider settings");
    expect(link.getAttribute("href")).toBe("/settings/plugins/searxng?view=settings");
    link.click();
    expect(page.navigate).toHaveBeenLastCalledWith("plugin-settings", {
      pathname: "/settings/plugins/searxng",
      search: "?view=settings",
    });
    await page.click("Add search providers");
    expect(page.navigate).toHaveBeenLastCalledWith("plugins");
  });

  it("commits explicit and automatic provider selection", async () => {
    const page = await mount();
    page.expectText("Configured");
    page.expectStatus("Not tested");
    page.choose("tools.web.search.provider", "searxng");
    await page.settle();
    expect(page.runtime.patchForm).toHaveBeenCalledWith([...searchPath, "provider"], "searxng");
    expect(page.button("SearXNG").getAttribute("aria-expanded")).toBe("true");
    page.runtime.state.configForm = atPath(searchPath, { enabled: true, provider: "searxng" });
    page.runtime.publish();
    page.choose("tools.web.search.provider", "");
    await page.settle();
    expect(page.runtime.removeFormValue).toHaveBeenCalledWith([...searchPath, "provider"]);
  });

  it("saves the switch and shows what the configuration says", async () => {
    const page = await mount();
    const toggle = page
      .row("tools.web.search.enabled")!
      .querySelector<HTMLElement & { toggled: boolean; disabled: boolean }>("cds-toggle")!;
    const saved = Promise.withResolvers<boolean>();
    page.runtime.flushFormChanges.mockReturnValueOnce(saved.promise);
    const status = page.calls("webSearch.status").length;
    toggle.toggled = false;
    toggle.dispatchEvent(new CustomEvent("cds-toggle-changed", { detail: { toggled: false } }));
    page.runtime.state.configSaving = true;
    page.runtime.publish();
    expect(page.runtime.patchForm).toHaveBeenCalledWith([...searchPath, "enabled"], false);
    expect(toggle.disabled).toBe(false);
    expect(page.row("tools.web.search.enabled")!.textContent).toContain("Saving");
    expect(page.select("tools.web.search.provider")!.disabled).toBe(true);

    page.runtime.state.configSaving = false;
    page.runtime.publish();
    saved.resolve(false);
    await page.settle();
    await waitFor(() => expect(toggle.toggled).toBe(true));
    expect(page.row("tools.web.search.enabled")!.textContent).not.toContain("Saving");
    expect(page.calls("webSearch.status")).toHaveLength(status);
  });

  it("shows a reader the settings and why they cannot be changed", async () => {
    const page = await mount({ scopes: ["operator.read"] });
    page.expectText(i18n.t("searchPage.readOnly"));
    expect(page.button("Test search").disabled).toBe(true);
    expect(page.select("tools.web.search.provider")!.disabled).toBe(true);
    expect(page.runtime.ensureLoaded).not.toHaveBeenCalled();
    page.choose("tools.web.search.provider", "searxng");
    await page.settle();
    expect(page.runtime.patchForm).not.toHaveBeenCalled();
  });

  it("reads credentials outside the settings subtree and hides missing settings", async () => {
    const credentialPath = ["plugins", "entries", "searxng", "config", "accounts", 0, "apiKey"];
    const page = await mount({
      config: atPath(providerPath.slice(0, -1), {
        webSearch: { apiKey: "" },
        accounts: [{ apiKey: REDACTED_SENTINEL }],
      }),
      result: searchStatus("searxng", "SearXNG", {
        configPath: providerPath,
        credential: { path: credentialPath, label: "Provider credential", envVars: [] },
      }),
    });
    await page.click("SearXNG");
    await page.settle();
    page.runtime.state.configSchema = providerPath.reduceRight<unknown>(
      (schema, key) => ({ type: "object", properties: { [key]: schema } }),
      {
        type: "object",
        properties: { apiKey: { type: "string", title: "Independent request key" } },
      },
    );
    page.runtime.publish();
    page.edit("Independent request key", "synthetic-request-key");
    await page.settle();
    expect(page.runtime.patchForm).toHaveBeenCalledWith(
      [...providerPath, "apiKey"],
      "synthetic-request-key",
    );
    const input = page.field("Provider credential");
    expect(input).toMatchObject({ placeholder: "••••••••", value: "" });
    editInput(input, "synthetic-replacement-key");
    await page.settle();
    expect(page.runtime.patchForm).toHaveBeenCalledWith(
      credentialPath,
      "synthetic-replacement-key",
    );
    page.setResult(searchStatus("searxng", "SearXNG", { configPath: [] }));
    await page.click("Refresh search status");
    await page.settle();
    expect(page.input("Independent request key")).toBeNull();
  });

  it("offers configured secret providers through Search's credential writer", async () => {
    const credentialPath = [...providerPath, "apiKey"];
    const page = await mount({
      config: {
        ...atPath(providerPath, {}),
        secrets: {
          defaults: { env: "shell-env" },
          providers: { shell: { source: "env", allowlist: ["SEARCH_API_KEY"] } },
        },
      },
      result: searchStatus("searxng", "SearXNG", {
        configPath: providerPath,
        credential: { path: credentialPath, label: "Provider credential", envVars: [] },
      }),
    });
    await page.click("SearXNG");
    await page.settle();
    await page.click("Use a secret reference: Provider credential");
    const provider = await waitFor(() => {
      const trigger = page.element.querySelector<HTMLButtonElement>(
        'button[aria-label="Provider: shell-env"]',
      );
      expect(trigger).not.toBeNull();
      return trigger!;
    });
    provider.click();
    const option = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[role="option"][data-value="shell"]');
      expect(found).not.toBeNull();
      return found!;
    });
    option.click();
    TestBed.tick();
    editInput(page.identifier(), "SEARCH_API_KEY", false);
    expect(page.runtime.patchForm).not.toHaveBeenCalled();
    await page.click("Save");
    await waitFor(() => expect(page.runtime.flushFormChanges).toHaveBeenCalledOnce());
    expect(page.runtime.patchForm).toHaveBeenCalledWith(credentialPath, {
      source: "env",
      provider: "shell",
      id: "SEARCH_API_KEY",
    });
  });

  it.each(["success", "provider error", "request error"] as const)(
    "shows %s for the submitted query and clears health on editing",
    async (outcome) => {
      const toasts = installToasts();
      const page = await mount();
      const query = page.field("Search query");
      const button = page.button("Test search");
      editInput(query, "Query A", false);
      const pending = Promise.withResolvers<unknown>();
      page.setTestResponse(pending.promise);
      await page.click("Test search");
      await page.click("Test search");
      expect(page.calls("webSearch.test")).toHaveLength(1);
      page.expectStatus("Searching…");
      expect(button.getAttribute("aria-busy")).toBe("true");
      if (outcome === "request error") {
        pending.reject(new Error("Previous transport error"));
      } else {
        pending.resolve(
          searchResult(
            outcome === "success"
              ? {
                  content: `Previous answer ${unsafeContent}`,
                  results: [
                    { title: "Docs", url: "https://a.test/previous", snippet: "Source" },
                  ] satisfies WebSearchTestResult["results"],
                  citations: [{ title: "Unsafe", url: "javascript:alert(1)" }],
                }
              : { status: "error", latencyMs: 37, error: providerNotice },
          ),
        );
      }
      await page.settleAll();
      page.expectStatus(
        {
          success: "Search succeeded",
          "provider error": "Search test failed",
          "request error": "No test result received",
        }[outcome],
      );
      expect(query.disabled).toBe(false);
      expect(page.calls("webSearch.test")[0]?.[1]).toMatchObject({ query: "Query A" });
      if (outcome === "success") {
        page.expectText("SearXNG · 1 ms");
        page.expectNoText("Previous answer", "Docs");
        expect(page.element.querySelector("a[href], img")).toBeNull();
        expect(toasts()).toHaveLength(0);
      }
      if (outcome === "provider error") {
        page.expectText("SearXNG · 37 ms");
        page.expectNoText(providerNotice);
        expect(toasts()).toEqual([{ severity: "error", message: providerNotice }]);
      }
      if (outcome === "request error") {
        page.expectNoText("Previous transport error", transportNotice);
        expect(toasts()).toEqual([{ severity: "error", message: transportNotice }]);
        page.setTestResponse(Promise.resolve(searchResult({ content: "Previous retry" })));
        button.click();
        await waitFor(() => page.expectStatus("Search succeeded"));
        expect(page.button("Test search")).toBe(button);
        expect(page.input("Search query")).toBe(query);
      }
      editInput(query, "Query B", false);
      page.expectText("Not tested");
      page.expectNoText("Previous");
    },
  );

  it("says so when the search found nothing", async () => {
    const page = await mount();
    page.setTestResponse(Promise.resolve(searchResult({ cached: true })));
    await page.click("Test search");
    await waitFor(() => page.expectStatus("Search succeeded"));
    page.expectText("No results match your search.");
  });

  it.each(["success", "failure"] as const)(
    "keeps the next draft through a late %s",
    async (outcome) => {
      const toasts = installToasts();
      const page = await mount();
      const query = page.edit("Search query", "Query A", false);
      const pending = Promise.withResolvers<unknown>();
      page.setTestResponse(pending.promise);
      await page.click("Test search");
      page.expectStatus("Searching…");
      editInput(query, "Query B", false);
      pressEnter(query);
      page.expectStatus("Not tested");
      expect(page.button("Test search").getAttribute("aria-busy")).toBe("true");
      expect(page.calls("webSearch.test").map(([, params]) => params)).toEqual([
        expect.objectContaining({ query: "Query A" }),
      ]);
      if (outcome === "success") pending.resolve(searchResult({ content: "Previous answer" }));
      else pending.reject(new Error("Previous transport error"));
      await page.settleAll();
      await waitFor(() =>
        expect(page.button("Test search").getAttribute("aria-busy")).not.toBe("true"),
      );
      expect(query.value).toBe("Query B");
      page.expectStatus("Not tested");
      page.expectNoText("Previous transport error", "Search succeeded");
      expect(toasts()).toHaveLength(0);
      page.setTestResponse(Promise.resolve(searchResult({ content: "New answer" })));
      await page.click("Test search");
      await waitFor(() => page.expectStatus("Search succeeded"));
      expect(page.calls("webSearch.test")[1]?.[1]).toMatchObject({ query: "Query B" });
    },
  );

  it("keeps an over-limit query editable and submits the corrected 500 code points", async () => {
    const page = await mount();
    const query = page.field("Search query");
    const atLimit = "🪁".repeat(499) + "駅";
    editInput(query, atLimit + "!", false);
    expect(query.getAttribute("aria-invalid")).toBe("true");
    const error = page.element.querySelector(`[id="${query.getAttribute("aria-describedby")}"]`);
    expect(error?.textContent).toBe("Shorten the search query to 500 characters or fewer.");
    expect(page.button("Test search").disabled).toBe(true);
    pressEnter(query);
    expect(page.calls("webSearch.test")).toHaveLength(0);

    editInput(query, atLimit, false);
    expect(query.getAttribute("aria-invalid")).toBeNull();
    expect(query.getAttribute("aria-describedby")).toBeNull();
    page.expectNoText("Shorten the search query to 500 characters or fewer.");
    await page.click("Test search");
    expect(page.calls("webSearch.test")).toHaveLength(1);
    expect(page.calls("webSearch.test")[0]?.[1]).toMatchObject({ query: atLimit });
  });

  it("submits Enter but ignores IME confirmation", async () => {
    const page = await mount();
    const query = page.field("Search query");
    editInput(query, "東京", false);
    pressEnter(query);
    await page.settleAll();
    expect(page.calls("webSearch.test")).toHaveLength(1);
    expect(page.calls("webSearch.test")[0]?.[1]).toMatchObject({ query: "東京" });

    editInput(query, "おおさか", false);
    pressEnter(query, { isComposing: true });
    expect(page.calls("webSearch.test")).toHaveLength(1);

    editInput(query, "大阪", false);
    query.dispatchEvent(new CompositionEvent("compositionend", { data: "大阪", bubbles: true }));
    pressEnter(query);
    expect(page.calls("webSearch.test")).toHaveLength(1);
  });

  it("routes native search to chat", async () => {
    const page = await mount({
      result: { ...ready, route: { ...ready.route, kind: "native", testable: false } },
    });
    expect(page.input("Search query")).toBeNull();
    await page.click("Test in chat");
    expect(page.navigate).toHaveBeenCalledExactlyOnceWith("new-session", {
      search: "?agent=main&model=example%2Flocal",
    });
    expect(page.calls("webSearch.test")).toHaveLength(0);
  });

  it("tests only the managed credentials of an external route", async () => {
    const page = await mount({
      result: {
        ...ready,
        provider: "searxng",
        testProvider: { id: "searxng", label: "SearXNG" },
        route: { ...ready.route, kind: "external", testable: false },
      },
    });
    await page.click("Test SearXNG");
    await waitFor(() => page.expectStatus("Search succeeded"));
    expect(page.calls("webSearch.test")[0]?.[1]).toMatchObject({
      providerId: "searxng",
      agentId: "main",
    });
    page.expectText("Check in chat");
  });
});

describe("Search configuration lifecycle", () => {
  const providerPath = pathForProvider("example");
  const endpointPath = [...providerPath, "baseUrl"];
  const config = {
    ...atPath([...searchPath, "provider"], "example"),
    ...atPath(providerPath, {
      baseUrl: "https://initial.example.test",
      apiKey: "synthetic-original-key",
    }),
  };
  const ready = searchStatus(
    "example",
    "Example Search",
    {
      requiresCredential: true,
      credentialSource: "config",
      credential: { path: [...providerPath, "apiKey"], label: "Example API key", envVars: [] },
    },
    { provider: "example" },
  );
  const testResult = {
    status: "ok",
    provider: "example",
    latencyMs: 1,
    content: "Health from the original configuration",
  } satisfies WebSearchTestResult;

  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => vi.useRealTimers());

  function schemaAt(
    path: readonly string[],
    properties: NonNullable<JsonSchema["properties"]>,
  ): JsonSchema {
    return path.reduceRight<JsonSchema>(
      (child, key) => ({ type: "object", properties: { [key]: child } }),
      { type: "object", properties },
    );
  }

  async function mount(
    options: { advanced?: boolean; searchResponse?: Promise<WebSearchTestResult> } = {},
  ) {
    const schema = schemaAt(providerPath, {
      baseUrl: { type: "string", title: "Search endpoint" },
      apiKey: { type: "string", title: "Example API key" },
    });
    if (options.advanced) {
      Object.assign(
        (schema.properties ??= {}),
        schemaAt(searchPath, {
          enabled: { type: "boolean" },
          provider: { type: "string" },
          maxResults: { type: "integer", title: "Result limit", default: 5 },
        }).properties,
      );
    }
    const stored: ConfigSnapshot = {
      config: structuredClone(config),
      sourceConfig: structuredClone(config),
      raw: JSON.stringify(config),
      hash: "saved-1",
      configRevisionHash: "revision-1",
      appliedConfigHash: "revision-1",
      valid: true,
      issues: [],
    };
    const save = Promise.withResolvers<unknown>();
    save.promise.catch(() => undefined);
    const writeStarted = Promise.withResolvers<{ raw: string; baseHash: string }>();
    const searchResponse = options.searchResponse ?? Promise.resolve(testResult);
    let statusResponse: Promise<WebSearchStatusResult> | undefined;
    let configReadError: GatewayRequestError | undefined;
    const responses: Record<string, (params: unknown) => unknown> = {
      "config.get": () => {
        if (configReadError) throw configReadError;
        return structuredClone(stored);
      },
      "config.schema": () => ({ schema, uiHints: {}, version: "test-1", generatedAt: "" }),
      "config.set": (params) => {
        // SAFETY: what the config capability sends.
        writeStarted.resolve(params as { raw: string; baseHash: string });
        return save.promise;
      },
      "models.list": () => ({ models: [] }),
      "plugins.credentials.inspect": () => ({
        baseHash: stored.hash,
        credential: { kind: "literal" },
      }),
      "webSearch.status": () =>
        statusResponse ?? {
          ...ready,
          route: { ...ready.route, label: `Runtime ${stored.appliedConfigHash}` },
        },
      "webSearch.test": () => searchResponse,
    };
    const page = await mountSearch({
      respond: async (method, params) => {
        const respond = responses[method];
        if (!respond) throw new Error(`Unexpected request: ${method}`);
        return respond(params);
      },
      hello: gatewayHelloForMethods([...Object.keys(responses), "config.apply", "config.patch"]),
      agents: ["main"],
      runtime: async (gateway) => {
        const runtime = createRuntimeConfigCapability(gateway);
        await runtime.ensureLoaded();
        await runtime.ensureSchemaLoaded();
        return runtime;
      },
      cleanup: (runtime) => runtime.dispose(),
    });
    return {
      ...page,
      testButton: () => page.button("Test search"),
      save,
      rejectSave: () =>
        save.reject(
          new GatewayRequestError({ code: "INVALID_REQUEST", message: "Synthetic save rejected" }),
        ),
      writeStarted,
      setStored: (patch: Partial<ConfigSnapshot>) => Object.assign(stored, patch),
      setConfigReadError: (error: GatewayRequestError) => (configReadError = error),
      setStatusResponse: (next: Promise<WebSearchStatusResult> | undefined) => {
        next?.catch(() => undefined);
        statusResponse = next;
      },
    };
  }

  it("explains failed reference Save and Cancel without repeating the shared save card", async () => {
    const page = await mount();
    const reference = "Use a secret reference: Example API key";
    await waitFor(() => expect(page.button(reference).disabled).toBe(false));
    await page.click(reference);
    const identifier = await waitFor(() => page.identifier());
    editInput(identifier, "SYNTHETIC_SEARCH_REFERENCE", false);
    await page.click("Save");
    await page.writeStarted.promise;
    page.rejectSave();
    await waitFor(() => {
      expect(page.notices().join()).toContain("The Gateway rejected the save");
      expect(page.runtime.state.lastError).toContain("Synthetic save rejected");
      page.expectNoText("Synthetic save rejected");
    });
    page.setConfigReadError(
      new GatewayRequestError({ code: "UNAVAILABLE", message: "Synthetic read failed" }),
    );
    await page.click("Cancel");
    await waitFor(() => {
      expect(page.notices().join()).toContain("OpenClaw couldn’t reload the configuration");
      expect(page.notices().join()).toContain("Search settings unavailable");
      page.expectNoText("Synthetic read failed");
      expect(page.button("Retry").disabled).toBeFalsy();
    });
    expect(identifier.value).toBe("SYNTHETIC_SEARCH_REFERENCE");
    expect(page.calls("config.set")).toHaveLength(1);
  });

  it.each([
    { label: "Search endpoint", value: "https://replacement.example.test" },
    { label: "Result limit", value: "9" },
  ])("rejects a retired $label blur after replacing the connection", async ({ label, value }) => {
    const page = await mount({ advanced: true });
    if (label === "Result limit") {
      expect(page.element.querySelector("details")!.open).toBe(false);
      page.element.querySelector("details")!.open = true;
    }
    const field = page.field(label);
    if (label === "Search endpoint") expect(field.value).toBe("https://initial.example.test");
    await page.runtime.refresh({ background: true });
    await page.settle();
    expect(page.input(label)).toBe(field);
    page.edit(label, value, false);

    page.replaceConnection();
    await page.settle();
    await waitFor(() => expect(page.field(label).disabled).toBe(false));
    expect(page.field(label)).not.toBe(field);
    expect(field.isConnected).toBe(false);
    field.dispatchEvent(new FocusEvent("blur"));
    await page.settle();
    expect(page.calls("config.set")).toHaveLength(0);
    expect(page.runtime.state.configFormDirty).toBe(false);

    if (label === "Result limit") page.element.querySelector("details")!.open = true;
    page.edit(label, value);
    const submitted = await page.writeStarted.promise;
    expect(submitted.baseHash).toBe("saved-1");
    expect(JSON.parse(submitted.raw)).toMatchObject(
      label === "Search endpoint"
        ? atPath(endpointPath, value)
        : atPath([...searchPath, "maxResults"], Number(value)),
    );
    page.save.resolve({ config: JSON.parse(submitted.raw), hash: "saved-2" });
    await page.runtime.flushFormChanges();
  });

  it.each([
    { label: "Search endpoint", phase: "pending" },
    { label: "Search endpoint", phase: "rejected" },
    { label: "Search endpoint", phase: "pending reverted" },
    { label: "Example API key", phase: "rejected" },
  ])("blocks tests for a $phase $label save while allowing repair", async ({ label, phase }) => {
    const toasts = installToasts();
    const page = await mount();
    const field = page.edit(label, "synthetic-replacement");
    const committed = page.runtime.flushFormChanges();
    await page.writeStarted.promise;
    if (label === "Example API key") {
      await vi.advanceTimersByTimeAsync(0);
      await waitFor(() => expect(field.disabled).toBe(true));
    }
    if (phase === "pending reverted") {
      page.runtime.patchForm(endpointPath, "https://initial.example.test");
    }
    if (phase === "rejected") {
      page.rejectSave();
      await committed;
    }
    await waitFor(() => {
      expect(page.runtime.state.configFormDirty).toBe(phase !== "pending reverted");
      expect(page.testButton().disabled).toBe(true);
    });
    page.testButton().click();
    expect(page.calls("webSearch.test")).toHaveLength(0);
    if (phase === "rejected") {
      await waitFor(() => {
        expect(field).toMatchObject({ isConnected: true, disabled: false });
        expect(page.input(label)).toBe(field);
        expect(page.runtime.state.lastError).toContain("Synthetic save rejected");
      });
      expect(page.alert()).toBeNull();
      page.expectNoText("Synthetic save rejected");
      await page.runtime.retry();
      await waitFor(() => expect(page.calls("config.set")).toHaveLength(2));
      expect(page.calls("config.set")[1]?.[1]).toEqual(page.calls("config.set")[0]?.[1]);
      expect(toasts()).toHaveLength(0);
    } else {
      page.rejectSave();
      await committed;
    }
  });

  it.each(["completed", "success", "request error"] as const)(
    "invalidates %s health when an external draft appears",
    async (outcome) => {
      const pending = Promise.withResolvers<WebSearchTestResult>();
      const page = await mount({ searchResponse: pending.promise });
      page.testButton().click();
      if (outcome === "completed") {
        pending.resolve(testResult);
        await page.settle(true);
        page.expectStatus("Search succeeded");
      } else {
        await waitFor(() => page.expectStatus("Searching…"));
      }
      page.runtime.patchForm(endpointPath, "https://draft.example.test");
      await waitFor(() => page.expectStatus("Not tested"));
      if (outcome === "request error") {
        pending.reject(new Error("Retired search request failed"));
      } else {
        pending.resolve(testResult);
      }
      await page.settle(true);
      page.expectNoText("Search succeeded", "Retired search request failed");
      page.expectStatus("Not tested");
      expect(page.testButton().disabled).toBe(true);
    },
  );

  it.each(["success", "request error"] as const)(
    "reloads status after configuration advances before %s",
    async (outcome) => {
      const page = await mount();
      const pending = Promise.withResolvers<WebSearchStatusResult>();
      page.setStatusResponse(pending.promise);
      await page.click("Refresh search status");
      expect(page.calls("webSearch.status")).toHaveLength(2);
      page.setStatusResponse(undefined);
      page.setStored({
        hash: "saved-2",
        configRevisionHash: "revision-2",
        appliedConfigHash: "revision-2",
      });
      await page.runtime.refresh({ background: true });
      if (outcome === "success") {
        pending.resolve({ ...ready, route: { ...ready.route, label: "Retired route" } });
      } else {
        pending.reject(new Error("Retired status failed"));
      }
      await page.settle();
      await waitFor(() => page.expectText("Runtime revision-2"));
      page.expectNoText("Retired route", "Retired status failed");
      expect(page.alert()).toBeNull();
      expect(page.calls("webSearch.test")).toHaveLength(0);
    },
  );

  it("waits for activation and refreshes on applied revision changes", async () => {
    const page = await mount();
    page.edit("Search endpoint", "https://next.example.test");
    const committed = page.runtime.flushFormChanges();
    const submitted = await page.writeStarted.promise;
    const saved = JSON.parse(submitted.raw) as Record<string, unknown>;
    page.setStored({
      config: saved,
      sourceConfig: saved,
      raw: submitted.raw,
      hash: "saved-2",
      configRevisionHash: "revision-2",
    });
    page.save.resolve({ config: saved, hash: "saved-2" });
    await committed;
    await vi.advanceTimersByTimeAsync(250);
    await page.settle();
    expect(page.testButton().disabled).toBe(true);
    page.expectText("Runtime revision-1");
    const savedHash = page.runtime.state.configSnapshot?.hash;
    page.setStored({ appliedConfigHash: "revision-2" });
    await vi.advanceTimersByTimeAsync(750);
    await page.settle();
    expect(page.runtime.state.configSnapshot?.hash).toBe(savedHash);
    page.expectText("Runtime revision-2");
    expect(page.testButton().disabled).toBe(false);
  });
});
