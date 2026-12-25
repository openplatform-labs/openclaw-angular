import { i18n } from "@ui/i18n/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type, viewQueries } from "../../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { delegateCarbonFocus, typeInto } from "../../../shared/model/testing/carbon-fields";
import { providerCard } from "../state/testing/provider-fixtures";
import { eventually, openBody, type OpenBody, settle, withView } from "../testing/open-body";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(delegateCarbonFocus);
beforeAll(installDialogPolyfill);
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
});

const envKey = { source: "env", envVar: "OPENAI_API_KEY" } as const;
const card = (overrides: Partial<ModelProviderCard> = {}) =>
  providerCard({ apiKey: envKey, ...overrides });
const unconnected = (overrides: Partial<ModelProviderCard> = {}) =>
  card({ apiKey: undefined, modelCount: 0, availableModelCount: 0, ...overrides });

const behavior = {
  thinkingLevel: undefined,
  thinkingOverridden: false,
  fastMode: undefined,
  fastModeOverridden: false,
};
const catalogField = (page: OpenBody) =>
  page.get<HTMLElementTagNameMap["cds-search"]>("[data-models-catalog-search] cds-search");

/** Buttons of Carbon and native ones, without those that a reader cannot use. */
const disabledStates = (root: Element, selector: string) =>
  [...root.querySelectorAll<HTMLElement & { disabled: boolean }>(selector)].map(
    (control) => control.disabled,
  );

describe("the page", () => {
  it("keeps what someone types into the catalog when a provider appears above it", async () => {
    const page = await openBody({ adjust: withView({ cards: [] }) });
    const search = catalogField(page);
    typeInto(search, "Exam");
    await settle();
    search.focus();
    expect(document.activeElement).toBe(search);
    page.adjust(withView({ cards: [card()] }));
    expect(page.provider("openai")).toBeTruthy();
    expect(catalogField(page)).toBe(search);
    expect(search.value).toBe("Exam");
    expect(document.activeElement).toBe(search);
  });

  it("says what failed and gives the detail apart from it", async () => {
    const onRefresh = vi.fn();
    const page = await openBody({
      adjust: withView({ error: "Synthetic provider refusal", onRefresh }),
    });
    const alert = page.get(".model-providers__provider-list [role=alert]");
    const [summary, detail] = [...alert.querySelectorAll("span")].map((part) => part.textContent);
    expect(summary).toBe("Couldn’t load model settings. Refresh and try again.");
    expect(detail).toBe("Synthetic provider refusal");
    viewQueries(alert).get("cds-button, button").click();
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("reports provider usage that did not arrive", async () => {
    const page = await openBody({ adjust: withView({ cards: [], providerUsageFailed: true }) });
    expect(page.text()).toContain("Couldn’t load provider usage. Refresh to try again.");
  });

  it("keeps the defaults while the providers load, and shows no provider before", async () => {
    const page = await openBody({
      adjust: withView({ loading: true, thinkingLevel: "high", thinkingOverridden: true }),
    });
    expect(page.query("#settings-model-behavior app-model-settings-rows")).not.toBeNull();
    expect(page.query("app-settings-skeleton")).not.toBeNull();
    expect(page.query("[data-provider-id]")).toBeNull();
  });

  it("leads a new user with the catalog and holds the defaults until a model exists", async () => {
    const connect = vi.fn();
    const page = await openBody({
      adjust: withView({
        cards: [],
        configuredModels: [],
        defaultModels: { ...behavior, primary: "", fallbacks: [], utilityModel: null },
      }),
    });
    vi.spyOn(page.page, "connectCatalogProvider").mockImplementation(connect);
    const catalog = viewQueries(page.get("[data-models-catalog]"));
    expect(catalog.text()).toContain("Connect a provider");
    expect(page.query("#settings-model-behavior")).toBeNull();
    expect(page.query("app-provider-access")).toBeNull();
    catalog.button("Connect: example").click();
    expect(connect).toHaveBeenCalledExactlyOnceWith("example");
  });

  it("filters the providers and leaves the defaults alone", async () => {
    const cards = [
      ...[..."abcdefghi"].map((id) => card({ id, displayName: id })),
      card({ id: "anthropic", displayName: "A\u0308" }),
    ];
    const page = await openBody({ adjust: withView({ cards }) });
    const search = page.get<HTMLElementTagNameMap["cds-search"]>(
      ".model-providers__search cds-search",
    );
    typeInto(search, " Ä ");
    await settle();
    expect(page.all("[data-provider-id]").map((row) => row.dataset["providerId"])).toEqual([
      "anthropic",
    ]);
    typeInto(search, "missing");
    await settle();
    expect(page.all("[data-provider-id]")).toEqual([]);
    expect(page.text(page.get("app-provider-access"))).toContain("No providers match your search.");
    expect(page.get(".model-providers__search cds-search")).toBe(search);
    expect(page.query("#settings-model-behavior")).not.toBeNull();
  });
});

describe("the defaults", () => {
  it("offers another search for models while one provider is still asked", async () => {
    const onCatalogRetry = vi.fn();
    const page = await openBody({
      adjust: withView({
        catalogDiscovering: true,
        catalogDiscoveryError: "A provider failed discovery.",
        onCatalogRetry,
      }),
    });
    await eventually(() => expect(page.query("[data-section-notice][role=alert]")).not.toBeNull());
    const alert = page.get(".model-providers__catalog-progress[role=alert]");
    expect(alert.querySelector("span")?.textContent).toBe("A provider failed discovery.");
    const retry = viewQueries(alert).get<HTMLElement & { disabled: boolean }>("cds-button, button");
    expect(retry.disabled).toBe(false);
    retry.click();
    expect(onCatalogRetry).toHaveBeenCalledOnce();
  });

  it("keeps saying that the models are saved beside the warning of the refresh", async () => {
    const page = await openBody({
      adjust: withView({
        messages: {
          defaults: { kind: "success", text: "Default models saved.", warning: "Refresh failed." },
        },
      }),
    });
    const message = page.get("app-default-models-section app-provider-message");
    expect(viewQueries(message).texts("app-inline-alert")).toEqual([
      "Default models saved.",
      "Refresh failed.",
    ]);
  });

  it("names the agents with their own utility model and opens their overview", async () => {
    const onOpenAgent = vi.fn();
    const page = await openBody({
      adjust: withView({
        onOpenAgent,
        utilityOverrides: [
          { agentId: "writer", label: "Writer", model: "openai/cedar", fallbacks: [] },
        ],
        defaultModels: {
          ...behavior,
          primary: "openai/cedar",
          fallbacks: [],
          utilityModel: "openai/cedar",
        },
      }),
    });
    const link = page.get<HTMLAnchorElement>("[data-agent-id=writer] a");
    expect(link.textContent).toBe("Writer");
    expect(link.getAttribute("href")).toContain("/agents/writer");
    const held = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    link.addEventListener("click", (event) => event.preventDefault(), { once: true });
    link.dispatchEvent(held);
    expect(onOpenAgent).not.toHaveBeenCalled();
    link.click();
    expect(onOpenAgent).toHaveBeenCalledExactlyOnceWith("writer");
  });
});

describe("a provider", () => {
  it.each([
    ["unavailable", "Models unavailable"],
    ["auth-rejected", "Can’t access the provider’s model list"],
  ] as const)("says that its models are %s, also without an account", async (status, label) => {
    const page = await openBody({
      adjust: withView({ cards: [unconnected({ catalogStatus: status })] }),
    });
    expect(page.query("button.provider-row__summary")).toBeNull();
    expect(page.text(page.provider("openai"))).toContain(label);
  });

  it("opens with a rejected key until someone closes it", async () => {
    const page = await openBody({
      adjust: withView({
        cards: [card(), card({ id: "anthropic", catalogStatus: "auth-rejected" })],
      }),
    });
    const expanded = (id: string) => page.summary(id).getAttribute("aria-expanded");
    const detail = (id: string) => page.provider(id).querySelector(".provider-row__detail");
    expect([expanded("openai"), expanded("anthropic")]).toEqual(["false", "true"]);
    expect(detail("openai")).toBeNull();
    page.summary("openai").click();
    await settle();
    expect(detail("openai")?.id).toBe(page.summary("openai").getAttribute("aria-controls"));
    page.summary("anthropic").click();
    await settle();
    expect(detail("anthropic")).toBeNull();
    expect(page.text(page.summary("anthropic"))).toContain(
      "Can’t access the provider’s model list",
    );
  });

  it("names where the key comes from and what each access answered", async () => {
    const page = await openBody({
      adjust: withView({
        cards: [card()],
        probeResults: {
          openai: {
            provider: "openai",
            status: "ok",
            latencyMs: 9145,
            results: [
              { profileId: "openai:default", label: "Default", status: "ok", latencyMs: 145 },
              { profileId: "openai:second", label: "Second", status: "ok", latencyMs: 320 },
            ],
          },
        },
      }),
    });
    const report = page.get(".model-providers__probe");
    expect(report.getAttribute("role")).toBe("status");
    expect(page.text(page.provider("openai"))).toContain("From environment (OPENAI_API_KEY)");
    expect(page.text(report.querySelector("app-settings-status"))).toContain("Access verified");
    expect(
      [...report.querySelectorAll(".target")].map((target) =>
        [...target.querySelectorAll("span")].map((part) => part.textContent),
      ),
    ).toEqual([
      ["Default", "Access verified · Request round-trip: 145 ms"],
      ["Second", "Access verified · Request round-trip: 320 ms"],
    ]);
    expect(page.text()).not.toContain("9145");
  });

  it("names every action with its provider, connected or not", async () => {
    const page = await openBody({
      adjust: withView({
        cards: [card(), unconnected({ id: "google", displayName: "Google" })],
        onOpenKeyEditor: vi.fn(),
      }),
    });
    page.summary("openai").click();
    await settle();
    const names = (id: string) =>
      [...page.provider(id).querySelectorAll("app-provider-actions button")].map((button) =>
        button.getAttribute("aria-label"),
      );
    expect(names("openai").every((name) => name?.includes("OpenAI"))).toBe(true);
    expect(names("google")).toContain("Set API key: Google");
    expect(names("google").every((name) => name?.includes("Google"))).toBe(true);
  });

  it("explains why access cannot be tested, and tests nothing", async () => {
    const onProbe = vi.fn();
    const page = await openBody({
      adjust: withView({ cards: [card()], probeAvailable: false, onProbe }),
    });
    page.summary("openai").click();
    await settle();
    const probe = viewQueries(page.provider("openai")).button("Test access: OpenAI");
    expect(probe.disabled).toBe(true);
    expect(probe.title).toContain("Update OpenClaw to test provider access.");
    probe.click();
    expect(onProbe).not.toHaveBeenCalled();
  });

  it("shows the failure of the key instead of an older success", async () => {
    const page = await openBody({
      adjust: withView({
        cards: [card()],
        messages: {
          openai: { kind: "success", text: "Older success" },
          "key:openai": { kind: "error", text: "Current failure" },
        },
      }),
    });
    expect(
      [...page.provider("openai").querySelectorAll("app-inline-alert")].map((alert) =>
        alert.textContent?.trim(),
      ),
    ).toEqual(["Current failure"]);
  });
});

describe("a new key", () => {
  it("asks which of two keys to replace and keeps the focus while someone types", async () => {
    const onSaveKey = vi.fn();
    const owner = {
      provider: "openai",
      displayName: "OpenAI",
      status: "static" as const,
      apiKey: { source: "config" as const },
      profiles: [
        {
          profileId: "openai:manual",
          type: "api_key" as const,
          status: "static" as const,
          displayName: "Studio",
        },
      ],
    };
    const page = await openBody();
    const show = (keyDraft: string, profiles: typeof owner.profiles = owner.profiles): void =>
      page.adjust(
        withView({
          authStatus: { ts: 1, providers: [{ ...owner, profiles }] },
          cards: [
            card({
              configKey: "OpenAI",
              apiKey: owner.apiKey,
              profiles: owner.profiles,
              configApiKeys: [{ key: "OpenAI", reference: false }],
            }),
          ],
          keyEditorProvider: "openai",
          keyDraft,
          onSaveKey,
          onKeyDraftChange: (value: string) => {
            show(value, profiles);
            return value;
          },
        }),
      );
    show("replacement");
    await settle();
    const form = viewQueries(page.get("app-provider-key-form"));
    const options = () => form.all<HTMLElementTagNameMap["cds-select-item"]>("cds-select-item");
    expect(options().map((option) => option.textContent?.trim())).toContain(
      "Provider settings and Studio",
    );
    const choose = async (label: string) => {
      const value = options().find((option) => option.textContent?.trim() === label)!.value;
      form
        .get("cds-select")
        .dispatchEvent(
          new CustomEvent("cds-select-selected", { bubbles: true, detail: { value } }),
        );
      await settle();
    };
    await choose("Studio");
    const input = form.get<HTMLInputElement>("app-sensitive-input input");
    expect(input.type).toBe("password");
    input.focus();
    for (const value of ["replacement-1", "replacement-12"]) {
      type(input, value);
      await settle();
      expect(form.get("app-sensitive-input input")).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe(value);
    }
    show("replacement-12", []);
    await settle();
    expect(form.button("Save").disabled).toBe(true);
    await choose("API key set in config");
    form.button("Save").click();
    expect(onSaveKey).toHaveBeenCalledExactlyOnceWith("openai", "OpenAI", undefined);
  });

  it("sets a key, takes it from the page, and gives the focus back after Cancel", async () => {
    const saves: unknown[] = [];
    let answer: () => unknown = () => {
      throw new Error("The gateway refused the key.");
    };
    const page = await openBody({
      handlers: {
        "models.authStatus": () => ({
          ts: 1,
          providers: [
            { provider: "openai", displayName: "OpenAI", status: "missing", profiles: [] },
          ],
          providerCapabilities: [{ provider: "openai", apiKeySupported: true }],
        }),
        "models.list": () => ({
          models: [{ id: "cedar", provider: "openai", name: "Cedar", available: false }],
        }),
        "models.authSetApiKey": (params) => {
          saves.push(params);
          return answer();
        },
      },
    });
    const row = () => viewQueries(page.provider("openai"));
    const open = async () => {
      row().button("Set API key: OpenAI").click();
      await settle();
    };
    await open();
    expect(document.activeElement).toBe(row().get("app-sensitive-input input"));
    row().button("Cancel").click();
    await settle();
    expect(row().query("app-provider-key-form")).toBeNull();
    expect(document.activeElement).toBe(row().button("Set API key: OpenAI"));

    await open();
    const secret = "made-up-secret-4711";
    type(row().get<HTMLInputElement>("app-sensitive-input input"), secret);
    await settle();
    row().button("Save").click();
    await eventually(() => expect(page.text()).toContain("The gateway refused the key."));
    expect(saves).toEqual([expect.objectContaining({ provider: "openai", apiKey: secret })]);
    // A refused key stays in its field, hidden, for another try.
    expect(row().get<HTMLInputElement>("app-sensitive-input input").value).toBe(secret);
    expect(document.body.textContent).not.toContain(secret);

    answer = () => ({ provider: "openai", profileId: "openai:default" });
    row().button("Save").click();
    await eventually(() => expect(page.query("app-provider-key-form")).toBeNull());
    expect(document.body.innerHTML).not.toContain(secret);
    expect(page.page.view().keyDraft).toBe("");
  });

  it("locks everything that writes while the config is saved", async () => {
    const page = await openBody({
      adjust: withView({
        configBusy: true,
        cards: [
          card({
            apiKey: { source: "config" },
            configApiKeys: [{ key: "openai", reference: false }],
            profiles: [
              { profileId: "openai:one", type: "oauth", status: "ok", logoutSupported: true },
            ],
            logoutTargets: [{ provider: "openai", profileIds: ["openai:one"] }],
          }),
        ],
        keyEditorProvider: "openai",
        keyDraft: "replacement",
        addProviderOpen: true,
        addProviderId: "example",
        addProviderKey: "made-up-key",
      }),
    });
    await eventually(() => expect(page.query("[data-models-key-dialog]")).not.toBeNull());
    const provider = page.provider("openai");
    expect(disabledStates(provider, "app-provider-key-form input")).toEqual([true]);
    expect(disabledStates(provider, ".model-providers__profile-logout")).toEqual([true]);
    expect(viewQueries(provider).button("Remove saved access: OpenAI").disabled).toBe(true);
    const dialog = page.get("[data-models-key-dialog]");
    expect(disabledStates(dialog, "app-sensitive-input input")).toEqual([true]);
    expect(viewQueries(dialog).button("Cancel").disabled).toBe(false);
    expect(viewQueries(dialog).button("Save provider").disabled).toBe(true);
  });

  it("can only be cancelled in an open dialog after the rights are gone", async () => {
    const onAddProvider = vi.fn();
    const onAddProviderToggle = vi.fn();
    const page = await openBody({
      adjust: withView({
        addProviderOpen: true,
        addProviderId: "example",
        addProviderKey: "made-up-key",
        canMutate: false,
        mutationBlockedReason: "Operator admin access required",
        onAddProvider,
        onAddProviderToggle,
      }),
    });
    await eventually(() => expect(page.query("[data-models-key-dialog]")).not.toBeNull());
    const dialog = viewQueries(page.get("[data-models-key-dialog]"));
    expect(dialog.button("Save provider").disabled).toBe(true);
    dialog.button("Save provider").click();
    expect(onAddProvider).not.toHaveBeenCalled();
    dialog.button("Cancel").click();
    expect(onAddProviderToggle).toHaveBeenCalledOnce();
  });

  it("says for whom the key is, and closes with Escape unless it is being saved", async () => {
    const onAddProviderToggle = vi.fn();
    const open = {
      addProviderOpen: true,
      credentialAgentLabel: "Writer",
      onAddProviderToggle,
      authStatus: { ts: 1, providers: [], sharedApiKeyProviders: ["openai"] },
    };
    const page = await openBody({ adjust: withView({ ...open, addProviderId: "example" }) });
    await eventually(() => expect(page.query("[data-models-key-dialog]")).not.toBeNull());
    const description = () => page.text(page.get(".oc-dialog__description"));
    expect(description()).toBe("Only for Writer");
    page.adjust(withView({ ...open, addProviderId: "openai", busy: { add: true } }));
    expect(description()).toBe("Shared with all agents");
    const cancel = () =>
      page.get("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    cancel();
    expect(onAddProviderToggle).not.toHaveBeenCalled();
    page.adjust(withView({ ...open, addProviderId: "openai" }));
    cancel();
    expect(onAddProviderToggle).toHaveBeenCalledOnce();
  });

  it("offers a chat instead of the field once the key works", async () => {
    const onAddStartChat = vi.fn();
    const page = await openBody({
      adjust: withView({ addProviderOpen: true, addProviderId: "example" }),
    });
    await eventually(() => expect(document.activeElement?.id).toBe("model-provider-new-key"));
    page.adjust(
      withView({
        addProviderOpen: true,
        addProviderId: "example",
        addStartChat: { provider: "example", id: "cedar", name: "Cedar" },
        onAddStartChat,
      }),
    );
    await settle();
    const dialog = page.get("[data-models-key-dialog]");
    expect(dialog.querySelector("app-sensitive-input")).toBeNull();
    expect(page.get("dialog").contains(document.activeElement)).toBe(true);
    viewQueries(dialog).button("Start a new chat with Cedar").click();
    expect(onAddStartChat).toHaveBeenCalledOnce();
  });
});

it("shows a reader the providers without the accounts, and nothing to change", async () => {
  const page = await openBody({ scopes: ["operator.read"] });
  page.summary("openai").click();
  await settle();
  expect(page.query("app-provider-profiles")).toBeNull();
  expect(page.text(page.provider("openai"))).not.toContain("openai:one");
  expect(
    page.all<HTMLButtonElement>("app-provider-actions button").every((button) => button.disabled),
  ).toBe(true);
  expect(
    page
      .all<HTMLButtonElement>("[data-models-catalog-provider] button")
      .every((button) => button.disabled),
  ).toBe(true);
});
