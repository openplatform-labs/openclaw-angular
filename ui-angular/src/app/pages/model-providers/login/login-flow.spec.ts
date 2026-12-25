import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { invalidateChatMetadataStore } from "@ui/lib/chat/chat-metadata-cache.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { viewQueries } from "../../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { delegateCarbonFocus, typeInto } from "../../../shared/model/testing/carbon-fields";
import type { Handlers } from "../../agents/state/testing/page-fixture";
import { capability, loginOption } from "../state/testing/provider-fixtures";
import { eventually, openBody, settle } from "../testing/open-body";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(delegateCarbonFocus);
beforeAll(installDialogPolyfill);
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  onTestFinished(() => open.mockRestore());
});

const RUNNING = { done: false, status: "running" };
const SIGN_IN_PAGE = "https://provider.example/sign-in";
const KEY_STEP = {
  ...RUNNING,
  step: { id: "credential", type: "text", sensitive: true, message: "Enter your key" },
};
const PASTE_STEP = {
  ...RUNNING,
  step: {
    id: "paste",
    type: "text",
    message: "Paste the address your browser opens",
    externalUrl: SIGN_IN_PAGE,
  },
};

const EXAMPLE = capability("example", {
  apiKeySupported: true,
  quickApiKeySetup: true,
  loginOptions: [
    loginOption("example-browser", "example", "Example browser sign-in", "oauth", {
      featured: true,
    }),
    loginOption("example-secret", "example", "Example API key", "secret", {
      groupLabel: "Example provider",
      hint: "Use your Example account key",
    }),
  ],
});
const EXAMPLE_CODE = capability("example", {
  apiKeySupported: true,
  quickApiKeySetup: true,
  loginOptions: [
    loginOption("example-code", "example", "Example code sign-in", "device-code", {
      featured: true,
    }),
  ],
});
const MUSE_CODE = capability("meta", {
  apiKeySupported: true,
  quickApiKeySetup: true,
  loginOptions: [
    loginOption("meta/muse-code", "meta", "Muse Code", "device-code", {
      featured: true,
      requiresSetup: true,
    }),
  ],
});

const provider = (id: string, displayName: string, ...profiles: object[]) => ({
  provider: id,
  displayName,
  status: "ok",
  profiles,
});

@Component({
  selector: "app-no-setup",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class NoSetup {
  readonly firstRun = input<unknown>();
  readonly agentLabel = input<unknown>();
  readonly credentialChoices = input<unknown>();
  readonly discoveryOpen = input<unknown>();
  readonly resultsBelow = input<unknown>();
  readonly closed = output<void>();
  readonly firstRunState = output<unknown>();
}

/** The page with a gateway that asks for one key and then waits for `answer`. */
async function signInPage(
  options: {
    capabilities?: object[];
    providers?: () => object[];
    handlers?: Handlers;
    config?: Record<string, unknown>;
    firstRun?: boolean;
  } = {},
) {
  const answer = Promise.withResolvers<{
    done: boolean;
    status: string;
    modelActivation?: { modelRef: string; modelName?: string };
  }>();
  onTestFinished(() => answer.resolve({ done: true, status: "cancelled" }));
  let shown = false;
  let saved = false;
  const savedProviders = () =>
    saved
      ? [
          provider("example", "Example provider", {
            profileId: "example:new",
            type: "api_key",
            status: "ok",
          }),
        ]
      : [];
  const page = await openBody({
    ...(options.config ? { config: options.config } : {}),
    ...(options.firstRun
      ? {
          firstRun: true,
          search: "?firstRun=1",
          setupPanel: lazyComponent<unknown>(async () => NoSetup),
        }
      : {}),
    handlers: {
      "models.authStatus": () => ({
        ts: 1,
        providers: (options.providers ?? savedProviders)(),
        providerCapabilities: options.capabilities ?? [EXAMPLE],
      }),
      "models.list": () => ({ models: [] }),
      "models.authLogin": () => RUNNING,
      "wizard.next": async () => {
        if (!shown) {
          shown = true;
          return KEY_STEP;
        }
        const result = await answer.promise;
        saved = result.done && result.status === "done";
        return result;
      },
      "wizard.cancel": () => ({ status: "cancelled" }),
      "wizard.status": () => ({ status: "cancelled" }),
      ...options.handlers,
    },
  });
  // A sign-in that lost its connection is only taken up again by the same person.
  const { hello } = page.gateway.gateway.snapshot;
  if (!hello?.auth) throw new Error("The gateway of the test signs nobody in");
  page.gateway.publish({
    hello: { ...hello, auth: { ...hello.auth, recoveryScope: "provider-sign-in-recovery" } },
  });

  const opened = () => page.query("app-login-dialogs dialog");
  const dialog = () => viewQueries(page.get("app-login-dialogs dialog"));
  const field = () =>
    (opened() ? dialog() : page).query("app-text-step input, app-text-step cds-text-input");
  const choices = () => dialog().all("[data-models-login-choice] button");
  const nameOf = (choice: Element) => choice.querySelector("strong")?.textContent;
  const connect = async (id: string) => {
    // The config is read again for a new hello, and nothing starts before it is there.
    await eventually(() => {
      expect(page.page.view().canMutate).toBe(true);
      expect(page.page.view().loginBusy).toBe(false);
    });
    page.page.connectCatalogProvider(id);
    await eventually(() => expect(opened()).not.toBeNull());
    await settle();
  };
  const choose = async (label: string) => {
    choices()
      .find((choice) => nameOf(choice) === label)!
      .click();
    await settle();
  };
  return {
    ...page,
    answer,
    dialog,
    opened,
    field,
    connect,
    choose,
    methods: () => choices().map(nameOf),
    count: (method: string) => page.gateway.calls(method).length,
    startChat: () => page.query<HTMLButtonElement>("[data-login-start-chat]"),
    async signIn(label = "Example API key", id = "example"): Promise<void> {
      await connect(id);
      if (opened() && choices().length > 0) await choose(label);
      await eventually(() => expect(field()).not.toBeNull());
    },
    async submit(value = "made-up-secret-0815"): Promise<void> {
      await eventually(() => expect(field()).toMatchObject({ disabled: false }));
      typeInto(field()!, value);
      await settle();
      dialog().all("app-step-actions cds-button, app-step-actions button").at(-1)!.click();
      await settle();
    },
    async reconnect(): Promise<void> {
      page.gateway.publish({ phase: "reconnecting" });
      await settle();
      page.gateway.publish({ phase: "connected" });
      await settle();
    },
  };
}

type Page = Awaited<ReturnType<typeof signInPage>>;

const shown = (page: Page, text: string) =>
  eventually(() => expect(page.text(page.opened())).toContain(text));

describe("a card of the catalog", () => {
  const card = (page: Page, id: string) =>
    viewQueries(page.get(`[data-models-catalog-provider="${id}"]`));

  it("keeps the cloud of Ollama apart from a connected server", async () => {
    const page = await signInPage({
      providers: () => [{ ...provider("ollama", "Ollama"), apiKey: { source: "config" } }],
      capabilities: [
        capability("ollama-cloud", {
          groupId: "ollama",
          apiKeySupported: true,
          quickApiKeySetup: true,
          quickApiKeyGroupLabel: "Ollama",
        }),
      ],
    });
    expect(card(page, "ollama").texts("h3")).toEqual(["Ollama Cloud"]);
    expect(card(page, "ollama").texts("p")).toEqual(["API key"]);
  });

  it("calls a setup key an API key", async () => {
    const page = await signInPage({
      capabilities: [
        capability("example", {
          apiKeySupported: true,
          loginOptions: [
            loginOption("regional", "example", "Standard", "secret", { requiresSetup: true }),
          ],
        }),
      ],
    });
    expect(card(page, "example").texts("p")).toEqual(["API key"]);
  });

  it("signs in to either provider that shares it", async () => {
    const page = await signInPage({
      capabilities: [
        capability("gemini", {
          groupId: "google",
          loginOptions: [
            loginOption("gemini-oauth", "gemini", "Sign in with Google (AI Ultra)", "oauth", {
              groupLabel: "Google AI Ultra plan",
              featured: true,
            }),
          ],
        }),
        capability("google", {
          apiKeySupported: true,
          quickApiKeySetup: true,
          quickApiKeyGroupLabel: "Gemini API key",
          groupId: "google",
        }),
      ],
    });
    expect(card(page, "google").texts("h3")).toEqual(["Google"]);
    expect(card(page, "google").texts("p")).toEqual(["Sign in with browser · API key"]);
    expect(page.query('[data-models-catalog-provider="gemini"]')).toBeNull();

    await page.connect("google");
    expect(page.methods()).toEqual(["Sign in with Google (AI Ultra)"]);
    expect(page.dialog().texts("[data-models-login-api-key] strong")).toEqual(["API key"]);
    page.dialog().get("[data-models-login-api-key]").click();
    await settle();
    expect(page.page.view().addProviderId).toBe("google");
    page.page.view().onAddProviderToggle();
    await page.connect("google");
    await page.choose("Sign in with Google (AI Ultra)");
    await eventually(() =>
      expect(page.gateway.calls("models.authLogin")).toEqual([
        expect.objectContaining({ authChoice: "gemini-oauth" }),
      ]),
    );
  });

  it("gets the focus back when the sign-in ends, although it is off meanwhile", async () => {
    const page = await signInPage();
    await eventually(() => expect(page.page.view().canMutate).toBe(true));
    await settle();
    const connect = card(page, "example").get<HTMLButtonElement>("button");
    // A browser takes the focus from a button that goes off, jsdom does not.
    const off = new MutationObserver(() => connect.disabled && connect.blur());
    off.observe(connect, { attributes: true, attributeFilter: ["disabled"] });
    onTestFinished(() => off.disconnect());
    const start = async () => {
      await eventually(() => expect(connect.disabled).toBe(false));
      connect.focus();
      connect.click();
      await eventually(() => expect(page.opened()).not.toBeNull());
      await settle();
    };
    const leave = async () => {
      page.get("app-login-dialogs dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
      await eventually(() => expect(page.opened()).toBeNull());
      await eventually(() => expect(document.activeElement).toBe(connect));
    };
    await start();
    await leave();

    await start();
    await page.choose("Example API key");
    await eventually(() => expect(page.field()).not.toBeNull());
    expect(page.opened()?.contains(document.activeElement)).toBe(true);
    await leave();
  });

  it("names each key, and gives it to the provider it belongs to", async () => {
    const openCode = (id: string) =>
      capability(id, {
        apiKeySupported: true,
        quickApiKeySetup: true,
        quickApiKeyGroupLabel: "OpenCode",
        groupId: "opencode",
        featured: true,
      });
    const page = await signInPage({
      capabilities: [openCode("opencode"), openCode("opencode-go")],
    });
    typeInto(page.get("[data-models-catalog-search] cds-search"), "OpenCode Go");
    await settle();
    expect(
      page
        .all("[data-models-catalog-provider]")
        .map((entry) => entry.getAttribute("data-models-catalog-provider")),
    ).toEqual(["opencode"]);
    await page.connect("opencode");
    expect(page.dialog().texts("[data-models-login-api-key] strong")).toEqual([
      "OpenCode Zen API key",
      "OpenCode Go API key",
    ]);
    page.dialog().all("[data-models-login-api-key]")[1]!.click();
    await settle();
    expect(page.page.view().addProviderId).toBe("opencode-go");
  });
});

describe("a key beside other accounts", () => {
  it("signs in to one account again without offering a key, and replaces a key apart", async () => {
    const page = await signInPage({
      providers: () => [
        provider(
          "example",
          "Example provider",
          {
            profileId: "example:key",
            type: "api_key",
            status: "static",
            source: "config",
            configuredForProvider: true,
            displayName: "Studio",
          },
          {
            profileId: "example:work",
            type: "oauth",
            status: "expired",
            reasonCode: "refresh_failed",
            displayName: "Work",
          },
        ),
      ],
    });
    if (page.summary("example").getAttribute("aria-expanded") !== "true") {
      page.summary("example").click();
      await settle();
    }
    viewQueries(page.provider("example")).get("[data-models-sign-in-again]").click();
    await eventually(() => expect(page.opened()).not.toBeNull());
    await settle();
    expect(page.methods()).toEqual(["Example browser sign-in"]);
    expect(page.dialog().query("[data-models-login-api-key]")).toBeNull();
    expect(page.dialog().text()).toContain("Sign in again as Work");
    page.get("app-login-dialogs dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    await eventually(() => expect(page.opened()).toBeNull());

    viewQueries(page.provider("example")).get("[data-models-connect-provider]").click();
    await eventually(() => expect(page.opened()).not.toBeNull());
    await settle();
    page.dialog().get("[data-models-login-api-key]").click();
    await eventually(() =>
      expect(page.text(page.query("[data-models-key-dialog]"))).toContain(
        "Replace the API key for Studio · Shared with all agents",
      ),
    );
    page.page.view().onAddProviderKeyChange("synthetic-replacement");
    await settle();
    viewQueries(page.get("[data-models-key-dialog]")).button("Replace API key").click();
    await eventually(() =>
      expect(page.gateway.calls("models.authSetApiKey")).toEqual([
        { provider: "example", agentId: "main", apiKey: "synthetic-replacement" },
      ]),
    );
  });

  it("says that a key from the settings is replaced", async () => {
    const page = await signInPage({
      providers: () => [
        { ...provider("example", "Example provider"), apiKey: { source: "config" } },
      ],
    });
    await page.connect("example");
    page.dialog().get("[data-models-login-api-key]").click();
    await eventually(() => expect(page.query("[data-models-key-dialog]")).not.toBeNull());
    await settle();
    expect(
      viewQueries(page.get("[data-models-key-dialog]")).findButton("Replace API key"),
    ).not.toBeNull();
  });
});

describe("a sign-in that loses its connection", () => {
  it("goes on once for each connection", async () => {
    const page = await signInPage();
    await page.signIn("Example browser sign-in");
    const admission = Promise.withResolvers<void>();
    const { runtimeConfig } = page.gateway;
    const run = runtimeConfig.runExternalMutation.bind(runtimeConfig);
    let admissions = 0;
    const held = vi
      .spyOn(runtimeConfig, "runExternalMutation")
      .mockImplementation(async (task, options) => {
        admissions += 1;
        if (admissions === 1) await admission.promise;
        return run(task, options);
      });
    onTestFinished(() => held.mockRestore());
    await page.reconnect();
    await eventually(() => expect(admissions).toBe(1));
    page.gateway.publish({});
    page.gateway.publish({});
    await settle();
    expect(admissions).toBe(1);
    admission.resolve();
    await eventually(() => expect(page.count("wizard.next")).toBe(2));

    await page.reconnect();
    await eventually(() => expect(page.count("wizard.next")).toBe(3));
    expect(admissions).toBe(2);
    page.answer.resolve({ done: true, status: "done" });
    await eventually(() => expect(page.page.login.wizardViewProps.state.phase).toBe("done"));
  });

  it("says that it ended, not that it worked, when the gateway forgot it", async () => {
    let lost = false;
    let shownStep = false;
    const page = await signInPage({
      providers: () =>
        lost
          ? [
              provider("example", "Example provider", {
                profileId: "example:default",
                type: "oauth",
                status: "ok",
              }),
            ]
          : [],
      handlers: {
        "wizard.next": () => {
          if (lost) {
            throw new GatewayRequestError({
              code: "INVALID_REQUEST",
              message: "wizard not found",
              details: { code: "WIZARD_NOT_FOUND" },
            });
          }
          if (shownStep) return new Promise(() => {});
          shownStep = true;
          return KEY_STEP;
        },
      },
    });
    await page.signIn("Example browser sign-in");
    lost = true;
    await page.reconnect();
    await shown(page, "This sign-in session ended.");
    expect(page.query(".wizard--done")).toBeNull();
  });

  it.each([
    {
      name: "a failure after the account was saved",
      capabilities: undefined,
      id: "example",
      label: "Example browser sign-in",
      reply: {
        done: true,
        status: "error",
        error: "Your sign-in was saved, but the connection update could not be confirmed.",
      },
      text: "Your sign-in was saved, but the connection update could not be confirmed.",
    },
    {
      name: "a sign-in that chose a model for an agent without one",
      capabilities: [MUSE_CODE],
      id: "meta",
      label: "Muse Code",
      reply: {
        done: true,
        status: "done",
        modelActivation: { modelRef: "meta/muse-spark-1.3", modelName: "Muse Spark 1.3" },
      },
      text: "Start a new chat with Muse Spark 1.3",
    },
  ])("shows the result that the gateway kept: $name", async (row) => {
    let kept = false;
    const page = await signInPage({
      ...(row.capabilities ? { capabilities: row.capabilities } : {}),
      handlers: { "wizard.next": () => (kept ? row.reply : KEY_STEP) },
    });
    await page.signIn(row.label, row.id);
    kept = true;
    await page.reconnect();
    await shown(page, row.text);
    expect(page.query(".wizard--done") !== null).toBe(row.reply.status === "done");
  });
});

describe("a sign-in in the browser", () => {
  it("keeps the link while it waits for the answer of the browser", async () => {
    let noted = false;
    const page = await signInPage({
      handlers: {
        "wizard.next": () => {
          if (noted) return new Promise(() => {});
          noted = true;
          return {
            ...RUNNING,
            step: {
              id: "browser-note",
              type: "note",
              executor: "client",
              message: "Finish signing in in your browser.",
              externalUrl: SIGN_IN_PAGE,
            },
          };
        },
      },
    });
    await page.connect("example");
    await page.choose("Example browser sign-in");
    await eventually(() => {
      expect(page.count("wizard.next")).toBe(2);
      expect(
        page
          .dialog()
          .query<HTMLAnchorElement>("a[data-link-reader-external]")
          ?.getAttribute("href"),
      ).toBe(SIGN_IN_PAGE);
    });
    expect(page.dialog().button("Cancel sign-in").disabled).toBe(false);
    expect(page.dialog().button("Copy sign-in link").disabled).toBe(false);
    expect(page.count("models.authLogin")).toBe(1);
  });

  it("listens for the browser beside the field for its address", async () => {
    let asked = false;
    const page = await signInPage({
      capabilities: [EXAMPLE_CODE],
      handlers: {
        "wizard.next": () => {
          if (asked) return new Promise(() => {});
          asked = true;
          return PASTE_STEP;
        },
      },
    });
    await page.connect("example");
    if (page.dialog().query("[data-models-login-choice]")) {
      await page.choose("Example code sign-in");
    }
    await vi.waitFor(
      () => {
        TestBed.tick();
        expect(page.dialog().query("app-paste-sign-in")).not.toBeNull();
        expect(page.count("wizard.next")).toBe(2);
      },
      { timeout: 3000 },
    );
  });

  it("keeps the reason for a refused address while it goes on listening", async () => {
    const reason = "This address belongs to a different sign-in attempt.";
    const page = await signInPage({
      handlers: {
        "wizard.next": (params) => ({
          ...PASTE_STEP,
          ...(Object(params).answer ? { error: reason } : {}),
        }),
      },
    });
    await page.signIn("Example browser sign-in");
    await page.submit("http://localhost:1455/auth/callback?code=c&state=other");
    const alerts = () => page.dialog().texts("[role=alert]");
    await eventually(() => expect(alerts()).toEqual([reason]));
    const reads = page.count("wizard.next");
    await vi.waitFor(
      () => {
        TestBed.tick();
        expect(page.count("wizard.next")).toBeGreaterThan(reads);
      },
      { timeout: 3000 },
    );
    await settle();
    expect(alerts()).toEqual([reason]);
  });

  it("starts anew after a code that nobody approved in time", async () => {
    const page = await signInPage({
      capabilities: [EXAMPLE_CODE],
      handlers: {
        "wizard.next": () => ({
          done: true,
          status: "error",
          error: "The sign-in code expired before it was approved.",
          reason: "device_code_expired",
        }),
      },
    });
    await page.connect("example");
    if (page.dialog().query("[data-models-login-choice]")) {
      await page.choose("Example code sign-in");
    }
    await eventually(() => expect(page.dialog().findButton("Start sign-in again")).not.toBeNull());
    expect(page.count("models.authLogin")).toBe(1);
    page.dialog().button("Start sign-in again").click();
    await eventually(() => expect(page.count("models.authLogin")).toBe(2));
  });
});

describe("the page behind a sign-in", () => {
  it("adds the provider without reading the usage again or touching the others", async () => {
    let connected = false;
    const openai = provider("openai", "OpenAI", {
      profileId: "openai:existing",
      type: "token",
      status: "ok",
    });
    const page = await signInPage({
      providers: () =>
        connected
          ? [
              openai,
              provider("example", "Example provider", {
                profileId: "example:new",
                type: "api_key",
                status: "ok",
              }),
            ]
          : [openai],
      handlers: {
        "models.list": () => ({
          models: connected
            ? [{ id: "new-model", name: "New account model", provider: "example" }]
            : [],
        }),
      },
    });
    await page.signIn();
    const row = page.provider("openai");
    const usage = page.count("usage.status");
    const catalogs = page.count("models.list");
    page.gateway.publishEvent("chat.metadata.changed", { authChanged: true });
    page.gateway.publishEvent("chat.metadata.changed", { authChanged: true });
    await page.submit();
    connected = true;
    page.answer.resolve({ done: true, status: "done" });
    await eventually(() => expect(page.query('[data-provider-id="example"]')).not.toBeNull());
    await eventually(() =>
      expect(page.page.view().configuredModels.map(({ name }) => name)).toContain(
        "New account model",
      ),
    );
    expect(page.count("usage.status")).toBe(usage);
    expect(page.count("models.list")).toBe(catalogs + 1);
    expect(page.provider("openai")).toBe(row);
    expect(page.query("app-settings-skeleton")).toBeNull();
  });

  it("keeps the rows and offers another try when the status does not arrive", async () => {
    const warning = "Couldn’t refresh provider status. Select Retry to check again.";
    let failing = false;
    let saved = false;
    const page = await signInPage({
      providers: () => {
        if (failing) throw new Error("Status unavailable");
        return saved
          ? [
              provider("example", "Example provider", {
                profileId: "example:new",
                type: "api_key",
                status: "ok",
              }),
            ]
          : [];
      },
    });
    await page.signIn();
    await page.submit();
    failing = true;
    page.answer.resolve({ done: true, status: "done" });
    await eventually(() => expect(page.element.textContent).toContain(warning));
    expect(page.all("[data-provider-id]")).toEqual([]);
    expect(page.query("app-settings-skeleton")).toBeNull();
    failing = false;
    saved = true;
    const usage = page.count("usage.status");
    page.button("Retry: Providers").click();
    await eventually(() => expect(page.query('[data-provider-id="example"]')).not.toBeNull());
    expect(page.element.textContent).not.toContain(warning);
    expect(page.count("usage.status")).toBe(usage);
  });

  it.each(["close", "cancel", "complete"] as const)(
    "shows the account that another client added, after it is over with %s",
    async (action) => {
      let external = false;
      const page = await signInPage({
        providers: () =>
          external
            ? [
                provider("openai", "OpenAI", {
                  profileId: "openai:new",
                  type: "token",
                  status: "ok",
                }),
              ]
            : [],
      });
      if (action === "close") {
        await page.connect("example");
      } else {
        await page.signIn();
      }
      const usage = page.count("usage.status");
      external = true;
      page.gateway.publishEvent("chat.metadata.changed", { authChanged: true });
      await settle();
      expect(page.query('[data-provider-id="openai"]')).toBeNull();
      if (action === "complete") {
        page.answer.resolve({ done: true, status: "done" });
        await page.submit();
      } else if (action === "close") {
        page
          .get("app-login-dialogs dialog")
          .dispatchEvent(new Event("cancel", { cancelable: true }));
      } else {
        page.dialog().button("Cancel").click();
      }
      await eventually(() => expect(page.query('[data-provider-id="openai"]')).not.toBeNull());
      expect(page.count("usage.status")).toBe(usage);
    },
  );
});

describe("the end of a sign-in", () => {
  const model = (id: string, overrides: object = {}) => ({
    provider: "example",
    id,
    name: `Example ${id}`,
    available: true,
    ...overrides,
  });
  const LOCAL = { provider: "llama-cpp", id: "local", name: "Local model", available: true };

  function withSessions(page: Page, sessions: object): void {
    Object.assign(page.gateway.context, {
      sessions: { state: {}, subscribe: () => () => {}, ...sessions },
    });
  }

  it.each([
    { primary: undefined, selects: true },
    { primary: "llama-cpp/local", selects: false },
  ])(
    "chooses the first model only for an agent without one (primary: $primary)",
    async ({ primary, selects }) => {
      const later = Promise.withResolvers<object>();
      onTestFinished(() => later.resolve({ models: [LOCAL] }));
      let reads = 0;
      const page = await signInPage({
        config: { agents: { defaults: primary ? { model: { primary } } : {} } },
        handlers: {
          "models.list": () => {
            reads += 1;
            return reads === 1 ? { models: [LOCAL] } : later.promise;
          },
        },
      });
      const create = vi.fn(async () => null);
      withSessions(page, { create });
      await page.signIn("Example browser sign-in");
      expect(Object(page.gateway.calls("models.authLogin")[0])).toMatchObject({
        authChoice: "example-browser",
      });
      expect(Object(page.gateway.calls("models.authLogin")[0]).selectModel).toBe(
        selects ? true : undefined,
      );
      await page.submit();
      page.answer.resolve({
        done: true,
        status: "done",
        ...(selects
          ? { modelActivation: { modelRef: "example/best", modelName: "Example best" } }
          : {}),
      });
      if (!selects) {
        await shown(page, "Example browser sign-in connected");
        expect(page.startChat()).toBeNull();
        return;
      }
      await eventually(() =>
        expect(page.text(page.startChat())).toBe("Start a new chat with Example best"),
      );
      expect(page.dialog().texts(".done p")).toEqual(["Example best is ready for your agent."]);
      const starter = page.startChat()!;
      starter.focus();
      later.resolve({ models: [LOCAL, model("other"), model("best")] });
      await eventually(() => expect(page.dialog().query("app-completion-model")).not.toBeNull());
      expect(page.startChat()).toBe(starter);
      expect(document.activeElement).toBe(starter);
      expect(page.text(starter)).toBe("Start a new chat with Example best");
      starter.click();
      await eventually(() =>
        expect(create).toHaveBeenCalledWith(
          { agentId: "main", model: "example/best" },
          { signal: expect.any(AbortSignal) },
        ),
      );
    },
  );

  const account = (id: string, status: "ok" | "expired", at: number) => ({
    profileId: `example:${id}`,
    type: "oauth",
    status,
    email: `${id}@example.com`,
    expiry: { at, remainingMs: 0, label: "" },
  });

  it.each([
    {
      name: "the new account beside an expired one",
      before: [account("healthy", "ok", 2_000), account("stale", "expired", 1_000)],
      after: [
        account("healthy", "ok", 2_000),
        account("stale", "expired", 1_000),
        account("third", "ok", 3_000),
      ],
      expected: "third@example.com",
    },
    {
      name: "the renewed account, not the one that did not change",
      before: [account("healthy", "ok", 2_000), account("stale", "expired", 1_000)],
      after: [account("healthy", "ok", 2_000), account("stale", "ok", 3_000)],
      expected: "stale@example.com",
    },
  ])("names $name", async ({ before, after, expected }) => {
    let signedIn = false;
    const page = await signInPage({
      providers: () => {
        const profiles = signedIn ? after : before;
        return [
          {
            ...provider("example", "Example provider", ...profiles),
            status: profiles.some(({ status }) => status === "expired") ? "expired" : "ok",
          },
        ];
      },
    });
    await page.signIn("Example browser sign-in");
    await page.submit();
    signedIn = true;
    page.answer.resolve({ done: true, status: "done" });
    await eventually(() =>
      expect(page.dialog().texts(".done h2")).toEqual(["Example browser sign-in connected"]),
    );
    await eventually(() => expect(page.dialog().texts(".done p")).toEqual([expected]));
  });

  it("offers a model that arrives later, and starts one chat with it", async () => {
    let available = false;
    const page = await signInPage({
      handlers: {
        "models.list": () => ({
          models: [
            model("best", { provider: "other", recommended: true }),
            model("old", { recommended: true, available: false }),
            model("best", {
              recommended: true,
              available,
              agentRuntime: { id: "openclaw", source: "model" },
            }),
            model("second", { available }),
          ],
        }),
      },
    });
    const creation = Promise.withResolvers<null>();
    const create = vi.fn(() => creation.promise);
    withSessions(page, { create });
    await page.signIn();
    await page.submit();
    page.answer.resolve({ done: true, status: "done" });
    await shown(page, "Example API key connected");
    await settle();
    expect(page.startChat()).toBeNull();
    available = true;
    // The gateway of the app forgets the catalog before it passes such an event on.
    invalidateChatMetadataStore(page.gateway.gateway.snapshot.client!);
    page.gateway.publishEvent("chat.metadata.changed");
    await eventually(() => expect(page.text(page.startChat())).toBe("Choose a model"));
    page.startChat()!.click();
    await eventually(() =>
      expect(page.text(page.startChat())).toBe("Start a new chat with Example best"),
    );
    expect(create).not.toHaveBeenCalled();
    const starter = page.startChat()!;
    starter.click();
    await eventually(() =>
      expect(create).toHaveBeenCalledWith(
        { agentId: "main", model: "example/best", agentRuntime: "openclaw" },
        { signal: expect.any(AbortSignal) },
      ),
    );
    await eventually(() => expect(starter.getAttribute("aria-busy")).toBe("true"));
    starter.click();
    await settle();
    expect(create).toHaveBeenCalledTimes(1);
    creation.resolve(null);
    await shown(page, "Couldn’t complete the request. Try again.");
    expect(page.startChat()).toBe(starter);
    expect(page.count("config.patch")).toBe(0);
  });

  it.each(["saved", "declined", "refused"] as const)(
    "goes on in the welcome chat of the first run (%s)",
    async (welcome) => {
      const page = await signInPage({
        firstRun: true,
        handlers: {
          "models.list": () => ({ models: [model("best", { recommended: true })] }),
          "openclaw.setup.welcome": () => ({
            sessionKey: welcome === "declined" ? null : "agent:main:dashboard:welcome",
            agentId: "main",
          }),
        },
      });
      const create = vi.fn(async () => null);
      const patch = vi.fn(async () => {
        if (welcome === "refused") throw new Error("Model not allowed");
        return { ok: true };
      });
      withSessions(page, { create, patch });
      await page.signIn();
      await page.submit();
      page.answer.resolve({
        done: true,
        status: "done",
        modelActivation: { modelRef: "example/best", modelName: "Example best" },
      });
      const label = "Start a new chat with Example best";
      await eventually(() => expect(page.text(page.startChat())).toBe(label));
      await eventually(() => expect(page.dialog().query("app-completion-model")).not.toBeNull());
      page.startChat()!.click();
      if (welcome === "declined") {
        await eventually(() =>
          expect(create).toHaveBeenCalledWith(
            { agentId: "main", model: "example/best" },
            { signal: expect.any(AbortSignal) },
          ),
        );
        expect(patch).not.toHaveBeenCalled();
      } else {
        await eventually(() =>
          expect(patch).toHaveBeenCalledExactlyOnceWith(
            "agent:main:dashboard:welcome",
            { model: "example/best" },
            expect.objectContaining({ agentId: "main" }),
          ),
        );
        expect(create).not.toHaveBeenCalled();
      }
      expect(page.count("openclaw.setup.welcome")).toBe(1);
      if (welcome === "saved") {
        await eventually(() =>
          expect(page.gateway.navigate).toHaveBeenCalledWith("chat", {
            pathname: "/chat/main/dashboard/welcome",
            search: "?__openclawComposerFocus=1",
          }),
        );
        return;
      }
      await eventually(() =>
        expect(page.text(page.opened())).toMatch(
          /Model not allowed|Couldn’t complete the request/u,
        ),
      );
      expect(page.gateway.navigate).not.toHaveBeenCalledWith("chat", expect.anything());
      await eventually(() => expect(page.startChat()?.getAttribute("aria-busy")).not.toBe("true"));
      page.startChat()!.click();
      const again = welcome === "refused" ? patch : create;
      await eventually(() => expect(again).toHaveBeenCalledTimes(2));
    },
  );

  it("stops the new chat when the page is left", async () => {
    const page = await signInPage({
      handlers: { "models.list": () => ({ models: [model("best")] }) },
    });
    let signal: AbortSignal | undefined;
    withSessions(page, {
      create: vi.fn((_params: unknown, options?: { signal?: AbortSignal }) => {
        signal = options?.signal;
        return new Promise<null>((resolve) => {
          signal?.addEventListener("abort", () => resolve(null), { once: true });
        });
      }),
    });
    await page.signIn();
    await page.submit();
    page.answer.resolve({ done: true, status: "done" });
    await eventually(() => expect(page.text(page.startChat())).toBe("Choose a model"));
    page.startChat()!.click();
    await eventually(() =>
      expect(page.text(page.startChat())).toBe("Start a new chat with Example best"),
    );
    page.startChat()!.click();
    await eventually(() => expect(signal).toBeDefined());
    expect(signal!.aborted).toBe(false);
    page.close();
    expect(signal!.aborted).toBe(true);
  });
});
