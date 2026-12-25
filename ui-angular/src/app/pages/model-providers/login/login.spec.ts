import { i18n } from "@ui/i18n/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, viewQueries } from "../../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { delegateCarbonFocus, typeInto } from "../../../shared/model/testing/carbon-fields";
import type { Handlers } from "../../agents/state/testing/page-fixture";
import { accountSummary } from "../state/provider-profiles";
import { capability, loginOption, providerCard } from "../state/testing/provider-fixtures";
import { eventually, HANDLERS, openBody, settle } from "../testing/open-body";
import { AccountSummary } from "./account-summary";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(delegateCarbonFocus);
beforeAll(installDialogPolyfill);
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
});

const PROVIDERS = [
  capability("openai", {
    apiKeySupported: true,
    quickApiKeySetup: true,
    loginOptions: [
      loginOption("openai", "openai", "ChatGPT sign-in", "oauth", { hint: "Uses your plan." }),
      loginOption("openai-device", "openai", "Device code", "device-code"),
    ],
  }),
  capability("example", {
    loginOptions: [loginOption("example-secret", "example", "Example API key", "secret")],
  }),
];

async function openLogin(handlers: Handlers = {}, search = "") {
  const page = await openBody({
    search,
    handlers: {
      "models.authStatus": () => ({
        ...Object(HANDLERS["models.authStatus"]!({})),
        providerCapabilities: PROVIDERS,
      }),
      ...handlers,
    },
  });
  const dialog = () => viewQueries(page.get("app-login-dialogs dialog"));
  const open = async (id: string) => {
    page.page.connectCatalogProvider(id);
    await eventually(() => expect(page.query("app-login-dialogs dialog")).not.toBeNull());
    await settle();
  };
  return { ...page, dialog, open };
}

const step = (step: object) => ({ done: false, status: "running", step });

describe("the choice of an account", () => {
  it("lists the providers, searches them, and comes back to the search", async () => {
    const page = await openLogin();
    page.page.login.open();
    await eventually(() => expect(page.query("[data-models-login-search]")).not.toBeNull());
    await settle();
    const search = () =>
      page
        .dialog()
        .get<HTMLElementTagNameMap["cds-search"]>("[data-models-login-search] cds-search");
    const listed = () =>
      page
        .dialog()
        .all("[data-models-login-provider]")
        .map((entry) => entry.getAttribute("data-models-login-provider"));
    expect(document.activeElement).toBe(search());
    expect(listed().toSorted()).toEqual(["example", "openai"]);
    typeInto(search(), "chatgpt nobody");
    await settle();
    expect(listed()).toEqual([]);
    expect(page.dialog().text()).toContain("No providers match your search.");
    typeInto(search(), "openai");
    await settle();
    expect(listed()).toEqual(["openai"]);

    page.dialog().get("[data-models-login-provider=openai]").click();
    await settle();
    const choices = page.dialog().all("[data-models-login-choice] button");
    expect(choices.map((choice) => choice.textContent?.replace(/\s+/gu, " ").trim())).toEqual([
      expect.stringContaining("ChatGPT sign-in"),
      expect.stringContaining("Device code"),
    ]);
    expect(page.dialog().get("[data-models-login-choice]").contains(document.activeElement)).toBe(
      true,
    );
    page.dialog().get("[data-models-login-back]").click();
    await settle();
    expect(document.activeElement).toBe(search());
    expect(listed()).toEqual(["openai"]);
  });

  it("starts nothing before a choice, and asks for a key in its own dialog", async () => {
    const page = await openLogin();
    await page.open("openai");
    expect(page.gateway.calls("models.authLogin")).toEqual([]);
    page.dialog().get("[data-models-login-api-key]").click();
    await eventually(() => expect(page.query("[data-models-key-dialog]")).not.toBeNull());
    expect(page.query("app-login-picker")).toBeNull();
    expect(page.page.view().addProviderId).toBe("openai");
  });

  it("closes with Escape", async () => {
    const page = await openLogin();
    await page.open("openai");
    page.get("app-login-dialogs dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    await eventually(() => expect(page.query("app-login-picker")).toBeNull());
    expect(page.page.login.busy).toBe(false);
  });

  it("keeps the focus on an account while its data is read again", async () => {
    const profileId = "account:shared";
    const cards = ["one", "two"].map((name) =>
      providerCard({
        id: `route-${name}`,
        profiles: [
          {
            profileId,
            type: "oauth",
            status: "ok",
            source: "saved",
            email: `${name}@example.invalid`,
          },
        ],
        profileProviderIds: { [profileId]: `owner-${name}` },
      }),
    );
    cards[0]!.apiKey = { source: "env", envVar: "EXAMPLE_API_KEY" };
    const page = mount(AccountSummary, {
      summary: accountSummary(cards, "owner-one"),
      disabled: false,
    });
    const chosen = vi.fn();
    page.fixture.componentInstance.use.subscribe(chosen);
    const rows = page.all("[role=listitem]");
    expect(rows).toHaveLength(2);
    const use = page.get("[data-models-use-account]");
    expect(rows[1]!.querySelector("[data-models-use-account]")).toBeNull();
    use.focus();

    const refreshed = structuredClone(cards);
    refreshed[0]!.profiles[0]!.email = "updated-one@example.invalid";
    refreshed[0]!.catalogStatus = "auth-rejected";
    refreshed[0]!.apiKey = { source: "config" };
    refreshed[1]!.profiles[0]!.email = "updated-two@example.invalid";
    page.set("summary", accountSummary(refreshed, "owner-one"));
    expect(page.all("[role=listitem]")).toEqual(rows);
    expect(page.text(rows[0])).toContain("updated-one@example.invalid");
    expect(page.text(rows[0])).toContain("Account added");
    expect(page.text(rows[1])).toContain("updated-two@example.invalid");
    expect(page.texts("p")).toEqual(["API key set in config"]);
    expect(page.text()).not.toContain("EXAMPLE_API_KEY");
    expect(document.activeElement).toBe(use);
    use.click();
    expect(chosen).toHaveBeenCalledExactlyOnceWith(profileId);
  });
});

describe("signing in", () => {
  it("takes a secret without showing it, and forgets it with the step", async () => {
    const secret = "made-up-secret-0815";
    const answers: unknown[] = [];
    const page = await openLogin({
      "models.authLogin": () => ({ done: false, status: "running" }),
      "wizard.next": (params) => {
        const { answer } = Object(params);
        if (answer) {
          answers.push(answer);
          return { done: true, status: "done" };
        }
        return step({ id: "key", type: "text", sensitive: true, message: "Enter your key" });
      },
    });
    await page.open("example");
    await eventually(() => expect(page.dialog().text()).toContain("Enter your key"));
    await eventually(() => expect(page.dialog().query("input, cds-text-input")).not.toBeNull());
    const field = page.dialog().get("input, cds-text-input");
    typeInto(field, secret);
    await settle();
    expect(document.body.textContent).not.toContain(secret);
    expect(page.get("app-login-dialogs dialog").querySelector("[type=text]")).toBeNull();
    const submit = page
      .dialog()
      .all<HTMLElement & { disabled: boolean }>(
        "app-step-actions cds-button, app-step-actions button",
      );
    submit.at(-1)!.click();
    await eventually(() => expect(answers).toEqual([{ stepId: "key", value: secret }]));
    await eventually(() => expect(page.page.login.wizardViewProps.state.phase).toBe("done"));
    await settle();
    expect(page.page.login.wizardViewProps.value).toBe("");
    expect(document.body.innerHTML).not.toContain(secret);
    await eventually(() => expect(page.page.login.saving()).toBe(false));
    expect(page.get("app-provider-message").textContent).toContain("Example API key: ");
    page.page.login.wizardViewProps.onClose();
    await eventually(() => expect(page.query("app-login-dialogs dialog")).toBeNull());
    expect(page.page.login.busy).toBe(false);
  });

  it("offers a new start after a failure", async () => {
    let starts = 0;
    const page = await openLogin({
      "models.authLogin": () => {
        starts += 1;
        return { done: false, status: "running" };
      },
      "wizard.next": () => ({ done: true, status: "error", error: "The provider refused." }),
    });
    await page.open("example");
    await eventually(() => expect(page.dialog().text()).toContain("The provider refused."));
    page.dialog().button("Close").click();
    await eventually(() => expect(page.page.login.busy).toBe(false));
    await page.open("example");
    await eventually(() => expect(starts).toBe(2));
  });
});
